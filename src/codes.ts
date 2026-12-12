// Codes that carry a project outline or a person's answers between devices as QR codes.
// Nothing here uses a network: the data travels on screen, from one camera to the next.
import { applyResponses, blankProject, prune, uid, type Claim, type Project, type Resp } from './types'

const b64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const pipe = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer())

/** Compresses a value into text that is safe inside a web address and a QR code. */
export async function pack(value: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(value))
  try {
    if (typeof CompressionStream !== 'undefined') return 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw')))
  } catch { /* fall through to the plain form */ }
  return 'r' + b64(raw)
}

export async function unpack<T = unknown>(text: string): Promise<T> {
  const bytes = unb64(text.slice(1))
  const raw = text[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes
  return JSON.parse(new TextDecoder().decode(raw)) as T
}

const HEAD = 'NQ1'
/** Splits long text over several codes. A scanner collects them in any order. */
export function toParts(text: string, size = 520): string[] {
  const id = uid().slice(0, 4)
  const n = Math.max(1, Math.ceil(text.length / size))
  return Array.from({ length: n }, (_, i) => `${HEAD}|${id}|${i}|${n}|${text.slice(i * size, (i + 1) * size)}`)
}

/** Collects scanned parts until the text is whole. */
export class Parts {
  private id = ''
  private got = new Map<number, string>()
  total = 0
  get have() { return this.got.size }
  /** Returns the whole text once every part was seen, otherwise null. */
  add(scanned: string): string | null {
    const m = /^NQ1\|([^|]+)\|(\d+)\|(\d+)\|([\s\S]*)$/.exec(scanned)
    if (!m) return null
    if (m[1] !== this.id) { this.id = m[1]; this.got.clear() }
    this.total = +m[3]
    this.got.set(+m[2], m[4])
    if (this.got.size < this.total) return null
    return Array.from({ length: this.total }, (_, i) => this.got.get(i) ?? '').join('')
  }
}

type Outline = {
  k: 'i'
  id: string
  n: [string, string]
  e: [string, string, string, string, string, string][]
  ph: [string, string, string][]
  a: [string, number, string, string, 0 | 1][]
}
type Answers = { k: 'a'; id: string; r: string; e: string; c: Record<string, Claim>; t?: Record<string, string> }
type Bundle = { k: 'b'; id: string; rs: Answers[]; h?: string[] }

/** The project outline a participant or the lead's phone needs: names only, never anyone's answers. */
export const outlineOf = (p: Project): Outline => ({
  k: 'i',
  id: p.id,
  n: [p.name.en, p.name.ar],
  e: p.entities.map((e) => [e.id, e.name.en, e.name.ar, e.short.en, e.short.ar, e.color]),
  ph: p.phases.map((x) => [x.id, x.name.en, x.name.ar]),
  a: p.activities.map((a) => [a.id, Math.max(0, p.phases.findIndex((x) => x.id === a.phase)), a.title.en, a.title.ar, a.decision ? 1 : 0]),
})

/** Builds the copy of the project that lives on a participant's phone or on the lead's phone. */
export function fromOutline(o: Outline, collector: boolean): Project {
  if (o?.k !== 'i' || !o.id || !Array.isArray(o.e) || !Array.isArray(o.a)) throw new Error('not an outline')
  return prune({
    ...blankProject(),
    name: { en: o.n?.[0] ?? '', ar: o.n?.[1] ?? '' },
    entities: o.e.map(([id, en, ar, sen, sar, color]) => ({ id, name: { en, ar }, short: { en: sen, ar: sar }, color, units: [] })),
    phases: o.ph.map(([id, en, ar]) => ({ id, name: { en, ar } })),
    activities: o.a.map(([id, ph, en, ar, d]) => ({ id, phase: o.ph[ph]?.[0] ?? '', title: { en, ar }, decision: !!d })),
    guest: { projectId: o.id, rid: uid(), collector: collector || undefined, entityId: !collector && o.e.length === 1 ? o.e[0][0] : undefined },
  })
}

/** The address a phone opens, and the codes to scan when the outline is too long for one address. */
export async function joinCodes(p: Project, base: string, collector: boolean) {
  const packed = await pack(outlineOf(p))
  const key = collector ? 'c' : 'j'
  const url = `${base}#${key}=${packed}`
  if (url.length <= 1100) return { url, parts: null as string[] | null }
  return { url: `${base}#${key}`, parts: toParts(packed) }
}

/** One person's answers, as text for a code. */
export async function answersCode(p: Project): Promise<string[]> {
  const g = p.guest
  const e = g?.entityId ?? (p.entities.length === 1 ? p.entities[0].id : undefined)
  if (!g || !e) return []
  const notes = Object.fromEntries(Object.entries(p.notes).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim().slice(0, 160)]))
  const a: Answers = { k: 'a', id: g.projectId, r: g.rid ?? uid(), e, c: p.claims[e] ?? {}, t: Object.keys(notes).length ? notes : undefined }
  return toParts(await pack(a))
}

/** Everything the lead's phone collected, as text for codes. */
export async function bundleCode(p: Project): Promise<string[]> {
  const rs: Answers[] = Object.entries(p.responses ?? {}).map(([r, x]) => ({ k: 'a', id: p.guest?.projectId ?? p.id, r, e: x.entityId, c: x.claims, t: Object.keys(x.notes).length ? x.notes : undefined }))
  const b: Bundle = { k: 'b', id: p.guest?.projectId ?? p.id, rs, h: Object.keys(p.hiddenNotes ?? {}) }
  return toParts(await pack(b))
}

export type CodeResult = { ok: true; people: number; entities: string[] } | { ok: false; reason: 'bad' | 'otherProject' | 'noEntity' }

export type Scanned = Answers | Bundle

/** Reads scanned text. Returns null when it is not a Nasaq answers code. */
export async function decode(packed: string): Promise<Scanned | null> {
  try {
    const d = await unpack<Scanned>(packed)
    return d?.k === 'a' || (d?.k === 'b' && Array.isArray(d.rs)) ? d : null
  } catch {
    return null
  }
}

/** Adds scanned answers (one person's, or a bundle from the lead's phone) to the project. */
export function merge(p: Project, d: Scanned | null): { project: Project; result: CodeResult } {
  if (!d) return { project: p, result: { ok: false, reason: 'bad' } }
  const list = d.k === 'a' ? [d] : d.rs
  const mine = p.guest?.projectId ?? p.id
  if (d.id !== mine) return { project: p, result: { ok: false, reason: 'otherProject' } }
  const acts = new Set(p.activities.map((a) => a.id))
  const responses: Record<string, Resp> = { ...(p.responses ?? {}) }
  const entities = new Set<string>()
  let people = 0
  for (const a of list) {
    if (!a?.r || !p.entities.some((e) => e.id === a.e)) continue
    const claims: Record<string, Claim> = {}
    for (const [k, v] of Object.entries(a.c ?? {})) if (acts.has(k) && (v === 'A' || v === 'R' || v === 'N')) claims[k] = v
    const notes: Record<string, string> = {}
    for (const [k, v] of Object.entries(a.t ?? {})) if (acts.has(k) && typeof v === 'string' && v.trim()) notes[k] = v.trim().slice(0, 160)
    responses[a.r] = { entityId: a.e, claims, notes, at: Date.now() }
    entities.add(a.e)
    people++
  }
  if (!people) return { project: p, result: { ok: false, reason: 'noEntity' } }
  const hiddenNotes = { ...(p.hiddenNotes ?? {}) }
  if (d.k === 'b') for (const h of d.h ?? []) hiddenNotes[h] = true
  return { project: applyResponses({ ...p, responses, hiddenNotes }), result: { ok: true, people, entities: [...entities] } }
}

/** The web address phones open. A copy opened from a file has none, so the lead can set it. */
export function appBase(): string {
  if (location.protocol.startsWith('http')) return location.origin + location.pathname
  try {
    return localStorage.getItem('nasaq-url') || 'https://madar-q3i8.onrender.com/'
  } catch {
    return 'https://madar-q3i8.onrender.com/'
  }
}
