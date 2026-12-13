// Automatic translation of short labels. Off unless the project switches it on.
// Only the label being typed is sent, to the nasaq translation service, which holds the key and stores nothing.
import type { Lang } from './types'

export type TKind = 'project' | 'entity' | 'short' | 'unit' | 'role' | 'phase' | 'activity' | 'forum' | 'purpose' | 'level'

const DEFAULT_URL = 'https://nasaq-translate.onrender.com'
const base = () => {
  try { return (localStorage.getItem('nasaq-translate-url') || DEFAULT_URL).replace(/\/+$/, '') } catch { return DEFAULT_URL }
}

export const MAX_LABEL = 300
const memo = new Map<string, string>()

// At most three calls run at once, so opening a long list that needs filling does not flood the service.
let running = 0
const waiting: (() => void)[] = []
const turn = () => new Promise<void>((go) => { if (running < 3) { running++; go() } else waiting.push(go) })
const release = () => { const next = waiting.shift(); if (next) next(); else running-- }

/** Starts the service if it is asleep, so the first label does not wait for it. */
export function wake() {
  fetch(`${base()}/health`).catch(() => {})
}

/** Returns the label in the other language. Throws when the service cannot answer. */
export async function translateText(text: string, to: Lang, kind: TKind): Promise<string> {
  const key = `${to}|${kind}|${text}`
  const hit = memo.get(key)
  if (hit) return hit
  await turn()
  const ctl = new AbortController()
  // The service may need most of a minute to start after a quiet spell.
  const timer = setTimeout(() => ctl.abort(), 70_000)
  try {
    const r = await fetch(`${base()}/translate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, to, kind }), signal: ctl.signal })
    if (!r.ok) throw new Error(String(r.status))
    const out = String((await r.json()).text ?? '').trim()
    if (!out) throw new Error('empty')
    memo.set(key, out)
    return out
  } finally {
    clearTimeout(timer)
    release()
  }
}
