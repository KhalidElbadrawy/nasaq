// @ts-check
// The nasaq assistant service. It relays one step of the assistant's conversation to Claude and returns the reply.
// The browser holds the project and runs every tool; this service adds the skill set and the API key.
// It stores nothing and never logs message content.
import http from 'node:http'
import Anthropic from '@anthropic-ai/sdk'
import { SKILLS, SYSTEM, TOOLS } from './skills.js'

const PORT = Number(process.env.PORT || 8787)
const MODEL = process.env.ASSISTANT_MODEL || 'claude-opus-5-5'
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://nasaq-app.onrender.com,http://localhost:4173,http://localhost:5173,null').split(',').map((s) => s.trim())
const MAX_BODY = 400_000
const MAX_MESSAGES = 80
const PER_MINUTE = Number(process.env.PER_MINUTE || 20)
const PER_DAY = Number(process.env.PER_DAY || 400)
const DAILY_CAP = Number(process.env.DAILY_CAP || 1500)

const client = new Anthropic({ timeout: 150_000, maxRetries: 1 })

/** @type {Map<string, { minute: number, m: number, d: number }>} */
const hits = new Map()
let today = 0
let todayCount = 0

/** Counts a request against the per address and overall limits. Returns false when a limit is reached. */
function allow(/** @type {string} */ ip) {
  const now = Date.now()
  const minute = Math.floor(now / 60_000)
  const day = Math.floor(now / 86_400_000)
  if (day !== today) { today = day; todayCount = 0; hits.clear() }
  const h = hits.get(ip) ?? { minute, m: 0, d: 0 }
  if (h.minute !== minute) { h.minute = minute; h.m = 0 }
  if (h.m >= PER_MINUTE || h.d >= PER_DAY || todayCount >= DAILY_CAP) return false
  h.m++; h.d++; todayCount++
  hits.set(ip, h)
  return true
}

/** The conversation must alternate, start with the user, and hold only text or content blocks. */
function validMessages(/** @type {unknown} */ m) {
  if (!Array.isArray(m) || !m.length || m.length > MAX_MESSAGES) return false
  return m.every((x, i) => {
    if (!x || typeof x !== 'object') return false
    const { role, content } = /** @type {{ role?: unknown, content?: unknown }} */ (x)
    if (role !== (i % 2 ? 'assistant' : 'user')) return false
    return typeof content === 'string' ? content.length > 0 : Array.isArray(content) && content.length > 0 && content.every((b) => b && typeof b === 'object' && typeof b.type === 'string')
  }) && m.length % 2 === 1
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin
  const okOrigin = typeof origin === 'string' && ORIGINS.includes(origin)
  /** @type {Record<string, string>} */
  const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' }
  if (okOrigin) Object.assign(head, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' })
  const send = (/** @type {number} */ code, /** @type {unknown} */ body) => { res.writeHead(code, head); res.end(JSON.stringify(body)) }

  const path = (req.url || '/').split('?')[0]
  if (req.method === 'OPTIONS') return send(okOrigin ? 204 : 403, {})
  if (req.method === 'GET' && (path === '/health' || path === '/')) return send(200, { ok: true, ready: Boolean(process.env.ANTHROPIC_API_KEY), skills: SKILLS.map((s) => s.id) })
  if (req.method !== 'POST' || path !== '/assistant') return send(404, { error: 'not_found' })
  if (!okOrigin) return send(403, { error: 'origin' })
  if (!process.env.ANTHROPIC_API_KEY) return send(503, { error: 'no_key' })

  const fwd = req.headers['x-forwarded-for']
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0].trim() || req.socket.remoteAddress || '?'
  if (!allow(ip)) return send(429, { error: 'limit' })

  let raw = ''
  try {
    for await (const chunk of req) { raw += chunk; if (raw.length > MAX_BODY) return send(413, { error: 'too_long' }) }
    const body = JSON.parse(raw)
    if (!validMessages(body.messages)) return send(400, { error: 'bad_request' })
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 12000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools: /** @type {any} */ (TOOLS),
      messages: body.messages,
    })
    // The content goes back whole: the browser returns it unchanged on the next step, thinking blocks included.
    return send(200, { content: msg.content, stop_reason: msg.stop_reason })
  } catch (e) {
    if (e instanceof SyntaxError) return send(400, { error: 'bad_request' })
    if (e instanceof Anthropic.AuthenticationError) { console.error('assistant: the API key was rejected'); return send(503, { error: 'no_key' }) }
    if (e instanceof Anthropic.RateLimitError) return send(429, { error: 'limit' })
    if (e instanceof Anthropic.BadRequestError) { console.error('assistant: request rejected (400)'); return send(400, { error: 'bad_request' }) }
    if (e instanceof Anthropic.APIError) { console.error(`assistant: API error ${e.status}`); return send(502, { error: 'upstream' }) }
    console.error('assistant: failed')
    return send(502, { error: 'upstream' })
  }
})

server.listen(PORT, () => console.log(`nasaq-assistant listening on ${PORT}`))
