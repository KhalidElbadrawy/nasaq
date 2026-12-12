// Local persistence. Projects live in the browser's IndexedDB on this device only.
// If IndexedDB is unavailable (some embedded previews block it), projects are kept in memory for the session.
import { prune, type Project, uid } from './types'

const DB = 'madar'
const STORE = 'projects'
const memory = new Map<string, Project>()
let dbPromise: Promise<IDBDatabase | null> | null = null

function open(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB, 1)
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(null)
        req.onblocked = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  }
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return open().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null)
        try {
          const req = fn(db.transaction(STORE, mode).objectStore(STORE))
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => resolve(null)
        } catch {
          resolve(null)
        }
      }),
  )
}

/** True when projects survive a page reload on this device. */
export const isPersistent = () => open().then((db) => db !== null)

export async function listProjects(): Promise<Project[]> {
  const fromDb = await run<Project[]>('readonly', (s) => s.getAll())
  const all = (fromDb ?? [...memory.values()]).map(prune)
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveProject(p: Project): Promise<void> {
  memory.set(p.id, p)
  await run('readwrite', (s) => s.put(p))
}

export async function deleteProject(id: string): Promise<void> {
  memory.delete(id)
  await run('readwrite', (s) => s.delete(id))
}

const FORMAT = 'madar-project'

export function downloadProject(p: Project) {
  const blob = new Blob([JSON.stringify({ format: FORMAT, version: 1, project: p }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  const name = (p.name.en || p.name.ar || 'project').replace(/[\\/:*?"<>|]+/g, ' ').trim()
  a.download = `${name}.nasaq.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Reads a project file. The project is imported as a new copy, so it never overwrites an existing one. */
export function parseProjectFile(text: string): Project {
  const data = JSON.parse(text)
  const p = data?.project
  if (data?.format !== FORMAT || !p || !Array.isArray(p.entities) || !Array.isArray(p.activities) || !Array.isArray(p.phases)) {
    throw new Error('not a Nasaq project file')
  }
  return prune({
    ...p,
    id: uid(),
    sample: false,
    updatedAt: Date.now(),
    lines: p.lines ?? [],
    claims: p.claims ?? {},
    claimMeta: p.claimMeta ?? {},
    resolved: p.resolved ?? {},
  })
}
