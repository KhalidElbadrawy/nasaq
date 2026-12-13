import { blankProject, prune, uid, type Claim, type Project } from './types'

const INVITE = 'madar-invite'
const CLAIMS = 'madar-claims'

const save = (name: string, data: unknown) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim()
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const label = (b: { en: string; ar: string }, fallback: string) => b.en || b.ar || fallback

/**
 * An invitation holds the activity list and one entity. It never contains another entity's
 * answers, so it is safe to hand to a participant.
 */
export function downloadInvite(p: Project, entityId: string) {
  const e = p.entities.find((x) => x.id === entityId)
  if (!e) return
  save(`${label(p.name, 'project')} - ${label(e.short.en || e.short.ar ? e.short : e.name, 'entity')}.invite.nasaq.json`, {
    format: INVITE,
    version: 1,
    projectId: p.id,
    name: p.name,
    client: p.client,
    entity: { ...e, units: [] },
    phases: p.phases,
    processes: p.processes ?? [],
    activities: p.activities,
  })
}

/** The participant's answers, to be sent back to the facilitator. */
export function downloadAnswers(p: Project) {
  const e = p.entities.find((x) => x.id === p.guest?.entityId) ?? p.entities[0]
  if (!p.guest || !e) return
  save(`${label(p.name, 'project')} - ${label(e.short.en || e.short.ar ? e.short : e.name, 'entity')}.answers.nasaq.json`, {
    format: CLAIMS,
    version: 1,
    projectId: p.guest.projectId,
    entityId: e.id,
    claims: p.claims[e.id] ?? {},
    claimMeta: p.claimMeta[e.id] ?? {},
  })
}

export const fileKind = (text: string): 'project' | 'invite' | 'claims' | 'unknown' => {
  try {
    const f = JSON.parse(text)?.format
    return f === 'madar-project' ? 'project' : f === INVITE ? 'invite' : f === CLAIMS ? 'claims' : 'unknown'
  } catch {
    return 'unknown'
  }
}

/** Turns an invitation into a participant project limited to one entity. */
export function parseInvite(text: string): Project {
  const d = JSON.parse(text)
  if (d?.format !== INVITE || !d.entity?.id || !Array.isArray(d.activities) || !Array.isArray(d.phases) || !d.projectId) throw new Error('not an invitation')
  return prune({
    ...blankProject(),
    name: d.name ?? { en: '', ar: '' },
    client: d.client ?? { en: '', ar: '' },
    entities: [{ ...d.entity, units: [] }],
    phases: d.phases,
    processes: Array.isArray(d.processes) ? d.processes : [],
    activities: d.activities,
    guest: { projectId: String(d.projectId), entityId: String(d.entity.id), rid: uid() },
  })
}

export type MergeResult = { ok: true; entityId: string; count: number } | { ok: false; reason: 'bad' | 'otherProject' | 'noEntity' }

/** Merges one answers file into the facilitator's project. It replaces that entity's claims only. */
export function mergeAnswers(p: Project, text: string): { project: Project; result: MergeResult } {
  let d: { format?: string; projectId?: string; entityId?: string; claims?: Record<string, Claim>; claimMeta?: Record<string, number> }
  try {
    d = JSON.parse(text)
  } catch {
    return { project: p, result: { ok: false, reason: 'bad' } }
  }
  if (d?.format !== CLAIMS || !d.entityId || typeof d.claims !== 'object' || !d.claims) return { project: p, result: { ok: false, reason: 'bad' } }
  if (d.projectId !== p.id) return { project: p, result: { ok: false, reason: 'otherProject' } }
  if (!p.entities.some((e) => e.id === d.entityId)) return { project: p, result: { ok: false, reason: 'noEntity' } }
  const ids = new Set(p.activities.map((a) => a.id))
  const claims: Record<string, Claim> = {}
  const meta: Record<string, number> = {}
  const now = Date.now()
  for (const [k, v] of Object.entries(d.claims)) {
    if (!ids.has(k) || (v !== 'A' && v !== 'R' && v !== 'N')) continue
    claims[k] = v
    const m = d.claimMeta?.[k]
    meta[k] = typeof m === 'number' ? m : now
  }
  return {
    project: { ...p, claims: { ...p.claims, [d.entityId]: claims }, claimMeta: { ...p.claimMeta, [d.entityId]: meta } },
    result: { ok: true, entityId: d.entityId, count: Object.keys(claims).length },
  }
}
