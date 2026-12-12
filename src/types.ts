export type Lang = 'en' | 'ar'
export type Bi = { en: string; ar: string }
export type Claim = 'A' | 'R' | 'N'
export type Role = 'R' | 'A' | 'C' | 'I'
/** A role set on the shared screen, or '-' to remove a claimed role. */
export type Mark = Role | '-'

export type RoleDef = { id: string; name: Bi }
export type Unit = { id: string; name: Bi; roles: RoleDef[] }
export type Entity = { id: string; name: Bi; short: Bi; color: string; units: Unit[] }
export type Line = { id: string; from: string; to: string; type: 'reporting' | 'governance' }
export type Phase = { id: string; name: Bi }
export type Activity = { id: string; phase: string; title: Bi; decision: boolean }
export type Cadence = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'adhoc'
/** A governance forum: a committee, board or council where decisions are taken. */
export type Forum = { id: string; name: Bi; purpose: Bi; cadence: Cadence; chair: string; members: string[]; escalatesTo: string }
/** One step of the general escalation path. The owner is an entity or a forum. */
export type EscLevel = { id: string; name: Bi; owner: string; days: number }

export type Project = {
  id: string
  name: Bi
  client: Bi
  sample?: boolean
  /** Set on a participant copy opened from an invitation. It holds the facilitator's project id. */
  guest?: { projectId: string }
  createdAt: number
  updatedAt: number
  entities: Entity[]
  lines: Line[]
  phases: Phase[]
  activities: Activity[]
  /** claims[entityId][activityId]: what the entity said in the private round. */
  claims: Record<string, Record<string, Claim>>
  /** claimMeta[entityId][activityId]: when the claim was placed (ms since epoch). */
  claimMeta: Record<string, Record<string, number>>
  /** resolved[activityId][entityId]: roles set on the shared screen. They override the claims. */
  resolved: Record<string, Record<string, Mark>>
  /** notes[activityId]: the reasoning recorded during resolution. */
  notes: Record<string, string>
  /** done[activityId]: when the room marked the activity as resolved. */
  done: Record<string, number>
  /** Discussion order for the items that need attention (activity ids). */
  order: string[]
  /** When the facilitator revealed the claims to the room. */
  revealedAt?: number
  /** signoff[entityId]: the entity's confirmation of its own slice of the RACI. */
  signoff: Record<string, Signoff>
  forums: Forum[]
  /** placement[activityId]: the forum that takes the decision, or 'own' when the Accountable entity decides alone. */
  placement: Record<string, string>
  escalation: EscLevel[]
  /** holders['activityId|entityId']: the unit or role inside that Accountable entity that holds the decision. Older files use the activity id alone. */
  holders: Record<string, string>
  /** joint[activityId]: the room decided on purpose that more than one entity is Accountable. */
  joint: Record<string, true>
}

export type Signoff = {
  status: 'confirmed' | 'changes'
  by: string
  comment: string
  at: number
  /** The entity's roles at the time of sign-off. If they change later, the sign-off is out of date. */
  slice: string
}

export type Status = 'agreed' | 'contested' | 'noA' | 'unclaimed'

export const palette = ['#00338D', '#1E49E2', '#7213EA', '#0A7CB5', '#C4157A', '#0B7A4B', '#8A5A00', '#4A5568']

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const bi = (en = '', ar = ''): Bi => ({ en, ar })

export function statusOf(p: Project, activityId: string): Status {
  let a = 0
  let r = 0
  for (const e of p.entities) {
    const c = p.claims[e.id]?.[activityId]
    if (c === 'A') a++
    if (c === 'R') r++
  }
  if (a > 1) return 'contested'
  if (a === 1) return 'agreed'
  return r > 0 ? 'noA' : 'unclaimed'
}

/** The roles as they stand now: claims, overridden by anything set during resolution. */
export function finalRoles(p: Project, activityId: string): Record<string, Role> {
  const out: Record<string, Role> = {}
  for (const e of p.entities) {
    const c = p.claims[e.id]?.[activityId]
    const r = p.resolved[activityId]?.[e.id] ?? (c === 'A' || c === 'R' ? c : '-')
    if (r !== '-') out[e.id] = r
  }
  return out
}

export function finalStatus(p: Project, activityId: string): Status {
  const rs = Object.values(finalRoles(p, activityId))
  const a = rs.filter((r) => r === 'A').length
  if (a > 1) return p.joint?.[activityId] ? 'agreed' : 'contested'
  if (a === 1) return 'agreed'
  return rs.length ? 'noA' : 'unclaimed'
}

const rank: Record<Status, number> = { contested: 0, unclaimed: 1, noA: 2, agreed: 3 }

/** Activities the room must discuss (anything the claims did not settle), in discussion order. */
export function issues(p: Project): Activity[] {
  const pos = (id: string) => {
    const i = p.order.indexOf(id)
    return i < 0 ? 1000 + rank[statusOf(p, id)] : i
  }
  return p.activities.filter((a) => statusOf(p, a.id) !== 'agreed').sort((x, y) => pos(x.id) - pos(y.id))
}

/** An issue is resolved once the room marked it done and it has exactly one Accountable. */
export const isResolved = (p: Project, activityId: string) => !!p.done[activityId] && finalStatus(p, activityId) === 'agreed'

export function progressOf(p: Project): number {
  const total = p.entities.length * p.activities.length
  if (!total) return 0
  let placed = 0
  for (const e of p.entities) placed += Object.keys(p.claims[e.id] ?? {}).length
  return Math.round((placed / total) * 100)
}

export function stageOf(p: Project): 'setup' | 'capture' | 'captured' | 'resolved' | 'signed' {
  const pr = progressOf(p)
  if (pr === 0) return 'setup'
  if (pr < 100) return 'capture'
  if (!issues(p).every((a) => isResolved(p, a.id))) return 'captured'
  return p.entities.every((e) => signoffState(p, e.id) === 'confirmed') ? 'signed' : 'resolved'
}

/** One entity's roles across all activities, as a comparable string. */
export const sliceOf = (p: Project, entityId: string) => p.activities.map((a) => `${a.id}:${finalRoles(p, a.id)[entityId] ?? '-'}`).join('|')

export type SignoffState = 'pending' | 'confirmed' | 'changes' | 'outdated'

export function signoffState(p: Project, entityId: string): SignoffState {
  const s = p.signoff[entityId]
  if (!s) return 'pending'
  if (s.status === 'changes') return 'changes'
  return s.slice === sliceOf(p, entityId) ? 'confirmed' : 'outdated'
}

export type Finding =
  | { kind: 'contested' | 'noA' | 'unclaimed' | 'noR' | 'manyC' | 'joint'; activityId: string; n: number }
  | { kind: 'overloaded'; entityId: string; n: number }

/** True when the activity has more than one Accountable entity and the room recorded that as deliberate. */
export const isJoint = (p: Project, activityId: string) => !!p.joint?.[activityId] && Object.values(finalRoles(p, activityId)).filter((r) => r === 'A').length > 1

/** Quality checks on the RACI as it stands. */
export function findings(p: Project): Finding[] {
  const out: Finding[] = []
  const limitC = Math.max(2, Math.floor(p.entities.length / 2))
  const aCount: Record<string, number> = {}
  for (const a of p.activities) {
    const rs = finalRoles(p, a.id)
    const vals = Object.values(rs)
    const s = finalStatus(p, a.id)
    if (s !== 'agreed') out.push({ kind: s, activityId: a.id, n: vals.filter((r) => r === 'A').length })
    else if (!vals.includes('R')) out.push({ kind: 'noR', activityId: a.id, n: 0 })
    if (isJoint(p, a.id)) out.push({ kind: 'joint', activityId: a.id, n: vals.filter((r) => r === 'A').length })
    const c = vals.filter((r) => r === 'C').length
    if (c > limitC) out.push({ kind: 'manyC', activityId: a.id, n: c })
    for (const [e, r] of Object.entries(rs)) if (r === 'A') aCount[e] = (aCount[e] ?? 0) + 1
  }
  // An entity that is Accountable for more than half of the activities is a concentration risk.
  if (p.entities.length > 2 && p.activities.length >= 4) {
    for (const e of p.entities) if ((aCount[e.id] ?? 0) > p.activities.length / 2) out.push({ kind: 'overloaded', entityId: e.id, n: aCount[e.id] })
  }
  return out
}

/** Keeps the project consistent after any edit: drops dangling lines and claims, reassigns orphaned activities. */
export function prune(p: Project): Project {
  const nodes = new Set<string>()
  for (const e of p.entities) {
    nodes.add(e.id)
    for (const u of e.units) {
      nodes.add(u.id)
      for (const r of u.roles) nodes.add(r.id)
    }
  }
  const phaseIds = new Set(p.phases.map((x) => x.id))
  const fallback = p.phases[0]?.id ?? ''
  const activities = p.activities.map((a) => (phaseIds.has(a.phase) ? a : { ...a, phase: fallback }))
  const actIds = new Set(activities.map((a) => a.id))
  const entIds = new Set(p.entities.map((e) => e.id))
  const filterMap = <T,>(m: Record<string, Record<string, T>>, outer: Set<string>, inner: Set<string>) => {
    const out: Record<string, Record<string, T>> = {}
    for (const k of Object.keys(m)) {
      if (!outer.has(k)) continue
      out[k] = {}
      for (const j of Object.keys(m[k])) if (inner.has(j)) out[k][j] = m[k][j]
    }
    return out
  }
  const forumIds = new Set((p.forums ?? []).map((f) => f.id))
  return {
    ...p,
    activities,
    forums: (p.forums ?? []).map((f) => ({
      ...f,
      chair: entIds.has(f.chair) ? f.chair : '',
      members: f.members.filter((m) => entIds.has(m)),
      escalatesTo: forumIds.has(f.escalatesTo) && f.escalatesTo !== f.id ? f.escalatesTo : '',
    })),
    placement: Object.fromEntries(Object.entries(p.placement ?? {}).filter(([k, v]) => actIds.has(k) && (v === 'own' || forumIds.has(v)))),
    escalation: (p.escalation ?? []).map((l) => ({ ...l, owner: entIds.has(l.owner) || forumIds.has(l.owner) ? l.owner : '' })),
    joint: Object.fromEntries(Object.entries(p.joint ?? {}).filter(([k]) => actIds.has(k))),
    holders: Object.fromEntries(Object.entries(p.holders ?? {}).filter(([k, v]) => actIds.has(k.split('|')[0]) && nodes.has(v))),
    lines: p.lines.filter((l) => nodes.has(l.from) && nodes.has(l.to)),
    claims: filterMap(p.claims, entIds, actIds),
    claimMeta: filterMap(p.claimMeta, entIds, actIds),
    resolved: filterMap(p.resolved ?? {}, actIds, entIds),
    notes: Object.fromEntries(Object.entries(p.notes ?? {}).filter(([k]) => actIds.has(k))),
    done: Object.fromEntries(Object.entries(p.done ?? {}).filter(([k]) => actIds.has(k))),
    order: (p.order ?? []).filter((k) => actIds.has(k)),
    signoff: Object.fromEntries(Object.entries(p.signoff ?? {}).filter(([k]) => entIds.has(k))),
  }
}

export function blankProject(): Project {
  const now = Date.now()
  return {
    id: uid(),
    name: bi(),
    client: bi(),
    createdAt: now,
    updatedAt: now,
    entities: [],
    lines: [],
    phases: [
      { id: uid(), name: bi('Plan', 'التخطيط') },
      { id: uid(), name: bi('Deliver', 'التنفيذ') },
      { id: uid(), name: bi('Operate', 'التشغيل') },
    ],
    activities: [],
    claims: {},
    claimMeta: {},
    resolved: {},
    notes: {},
    done: {},
    order: [],
    signoff: {},
    forums: [],
    placement: {},
    escalation: [],
    holders: {},
    joint: {},
  }
}
