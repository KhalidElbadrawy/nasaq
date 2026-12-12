// The room display: a second window of the tool for the big screen. It follows the lead's window
// and never shows positions before the reveal. The two windows talk directly, with no server.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Lang, Project } from './types'

export const isRoom = typeof location !== 'undefined' && location.hash === '#room'

export type RoomState = { project: Project | null; screen: string; lang: Lang; theme: 'light' | 'dark'; scroll: number }
type Msg = { nasaq: 1 } & ({ t: 'hello' } | { t: 'state'; state: RoomState; vals: Record<string, unknown> } | { t: 'v'; key: string; v: unknown } | { t: 'scroll'; y: number })

const vals = new Map<string, unknown>()
const subs = new Set<() => void>()
let peer: Window | null = isRoom && typeof window !== 'undefined' ? window.opener : null
let onHello: (() => void) | null = null
let onState: ((s: RoomState) => void) | null = null
let onScroll: ((y: number) => void) | null = null
const bump = () => subs.forEach((f) => f())

const post = (m: Msg) => {
  try {
    if (peer && !peer.closed) peer.postMessage(m, '*')
  } catch { /* the other window is gone */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (e) => {
    const m = e.data as Msg
    if (!m || m.nasaq !== 1) return
    if (isRoom) {
      if (m.t === 'state') {
        vals.clear()
        for (const [k, v] of Object.entries(m.vals)) vals.set(k, v)
        onState?.(m.state)
        bump()
      } else if (m.t === 'v') {
        vals.set(m.key, m.v)
        bump()
      } else if (m.t === 'scroll') onScroll?.(m.y)
    } else if (m.t === 'hello') {
      peer = e.source as Window
      onHello?.()
      bump()
    }
  })
}

/** True in the lead's window while a room display is open. */
export const roomOpen = () => !isRoom && !!peer && !peer.closed
export const useRoomOpen = () => useSyncExternalStore((f) => { subs.add(f); const h = setInterval(f, 1500); return () => { subs.delete(f); clearInterval(h) } }, roomOpen)

/** Opens the room display, on the second screen when the browser can tell where it is. */
export async function openRoom() {
  let feat = 'popup,width=1280,height=720'
  try {
    const sd = await (window as unknown as { getScreenDetails?: () => Promise<{ screens: { availLeft: number; availTop: number; availWidth: number; availHeight: number }[]; currentScreen: unknown }> }).getScreenDetails?.()
    const other = sd?.screens.find((s) => s !== sd.currentScreen)
    if (other) feat = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`
  } catch { /* no permission: a plain window the lead can drag across */ }
  const w = window.open(location.href.split('#')[0] + '#room', 'nasaq-room', feat)
  if (w) peer = w
  bump()
}

/** Lead's window: sends the whole picture to the room display. */
export function sendState(state: RoomState) {
  if (!isRoom) post({ nasaq: 1, t: 'state', state, vals: Object.fromEntries(vals) })
}
export const sendScroll = (y: number) => { if (!isRoom) post({ nasaq: 1, t: 'scroll', y }) }
export const setOnHello = (f: (() => void) | null) => { onHello = f }

/** Room display: asks the lead's window for the picture and listens for updates. */
export function listen(state: (s: RoomState) => void, scroll: (y: number) => void) {
  onState = state
  onScroll = scroll
  post({ nasaq: 1, t: 'hello' })
  const h = setInterval(() => post({ nasaq: 1, t: 'hello' }), 4000)
  return () => { clearInterval(h); onState = null; onScroll = null }
}

/**
 * State that the room display follows: which item is selected, which tab is open.
 * In the lead's window it behaves like useState. In the room display it mirrors the lead.
 */
export function useShared<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (!isRoom && vals.has(key) ? (vals.get(key) as T) : init))
  const remote = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => vals.get(key))
  useEffect(() => {
    if (isRoom) return
    vals.set(key, v)
    post({ nasaq: 1, t: 'v', key, v })
  }, [key, v])
  return isRoom ? [(remote === undefined ? init : remote) as T, () => {}] : [v, setV]
}
