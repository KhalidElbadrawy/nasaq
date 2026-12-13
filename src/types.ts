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
export type Extent = 'positions' | 'raci' | 'model'
export const extentOf = (p: { extent?: Extent } | null | undefined): Extent => p?.extent ?? 'model'
export type Phase = { id: string; name: Bi }
/** An optional group of activities inside one phase. */
export type Process = { id: string; phase: string; name: Bi }
export type Activity = { id: string; phase: string; process?: string; title: Bi; decision: boolean }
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
  guest?: { projectId: string; entityId?: string; rid?: string; collector?: boolean }
  /** How positions are captured: privately by each entity, or assigned live on the shared board. Older files have none, which means private. */
  mode?: 'private' | 'live'
  /** The assistant is switched on for this project. Off by default: using it sends project content to an AI service. */
  ai?: boolean
  /** The executive summary that opens the Word and PowerPoint exports. */
  summary?: Bi
  /** How far the project goes. Steps past it are hidden, never deleted. Default: the full operating model. */
  extent?: Extent
  /** responses[rid]: one person's answers, received by code. Several people can answer for one entity. */
  responses?: Record<string, Resp>
  /** hiddenNotes['rid|activityId']: written comments the lead chose not to show. */
  hiddenNotes?: Record<string, true>
  /** Where the lead reads positions before the reveal. On 'phone' this device shows counts only. */
  readOn?: 'laptop' | 'phone'
  /** parked[activityId]: left open on the live board, to be settled later. */
  parked?: Record<string, true>
  createdAt: number
  updatedAt: number
  entities: Entity[]
  lines: Line[]
  phases: Phase[]
  /** Optional level between phase and activity. Older files have none. */
  processes?: Process[]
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

/** One person's answers for one entity. It carries no name. */
export type Resp = { entityId: string; claims: Record<string, Claim>; notes: Record<string, string>; at: number }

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

/** The process an activity belongs to, if any. */
export const procOf = (p: Project, a: Activity): Process | undefined => (a.process ? p.processes?.find((x) => x.id === a.process) : undefined)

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
  if (p.mode === 'live') return p.activities.length ? Math.round((p.activities.filter((a) => isResolved(p, a.id)).length / p.activities.length) * 100) : 0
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
  const processes = (p.processes ?? []).filter((x) => phaseIds.has(x.phase))
  const procPhase = new Map(processes.map((x) => [x.id, x.phase]))
  const phaseAt = new Map(p.phases.map((x, i) => [x.id, i]))
  const procAt = new Map(processes.map((x, i) => [x.id, i]))
  // Activities stay in reading order: by phase, then by process (those without one first), then as entered.
  const activities = p.activities
    .map((a) => (phaseIds.has(a.phase) ? a : { ...a, phase: fallback }))
    .map((a) => (a.process && procPhase.get(a.process) !== a.phase ? { ...a, process: undefined } : a))
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (phaseAt.get(x.a.phase) ?? 0) - (phaseAt.get(y.a.phase) ?? 0) || (x.a.process ? procAt.get(x.a.process)! : -1) - (y.a.process ? procAt.get(y.a.process)! : -1) || x.i - y.i)
    .map((x) => x.a)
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
    processes,
    forums: (p.forums ?? []).map((f) => ({
      ...f,
      chair: entIds.has(f.chair) ? f.chair : '',
      members: f.members.filter((m) => entIds.has(m)),
      escalatesTo: forumIds.has(f.escalatesTo) && f.escalatesTo !== f.id ? f.escalatesTo : '',
    })),
    placement: Object.fromEntries(Object.entries(p.placement ?? {}).filter(([k, v]) => actIds.has(k) && (v === 'own' || forumIds.has(v)))),
    escalation: (p.escalation ?? []).map((l) => ({ ...l, owner: entIds.has(l.owner) || forumIds.has(l.owner) ? l.owner : '' })),
    joint: Object.fromEntries(Object.entries(p.joint ?? {}).filter(([k]) => actIds.has(k))),
    parked: Object.fromEntries(Object.entries(p.parked ?? {}).filter(([k]) => actIds.has(k))),
    responses: Object.fromEntries(Object.entries(p.responses ?? {}).filter(([, r]) => entIds.has(r.entityId))),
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

/** How the people of one entity answered for one activity. */
export function spreadOf(p: Project, entityId: string, activityId: string) {
  const out = { A: 0, R: 0, N: 0, n: 0 }
  for (const r of Object.values(p.responses ?? {})) {
    if (r.entityId !== entityId) continue
    const c = r.claims[activityId]
    if (!c) continue
    out[c]++
    out.n++
  }
  return out
}

/** People who answered for an entity. */
export const respondents = (p: Project, entityId: string) => Object.values(p.responses ?? {}).filter((r) => r.entityId === entityId).length

/**
 * Sets each entity's position from the answers of its people: the most frequent answer wins,
 * and a tie goes to the stronger claim. Entities with no answers by code keep what was entered by hand.
 */
export function applyResponses(p: Project): Project {
  const claims = { ...p.claims }
  const meta = { ...p.claimMeta }
  const now = Date.now()
  for (const e of p.entities) {
    if (!respondents(p, e.id)) continue
    const c: Record<string, Claim> = {}
    const m: Record<string, number> = {}
    for (const a of p.activities) {
      const s = spreadOf(p, e.id, a.id)
      if (!s.n) continue
      const best: Claim = s.A >= s.R && s.A >= s.N ? 'A' : s.R >= s.N ? 'R' : 'N'
      c[a.id] = best
      m[a.id] = p.claims[e.id]?.[a.id] === best ? p.claimMeta[e.id]?.[a.id] ?? now : now
    }
    claims[e.id] = c
    meta[e.id] = m
  }
  return { ...p, claims, claimMeta: meta }
}

/** Written comments for one activity, by entity. */
export function commentsOf(p: Project, activityId: string, withHidden = false) {
  const out: { key: string; entityId: string; text: string; hidden: boolean }[] = []
  for (const [rid, r] of Object.entries(p.responses ?? {})) {
    const text = r.notes?.[activityId]?.trim()
    if (!text) continue
    const key = `${rid}|${activityId}`
    const hidden = !!p.hiddenNotes?.[key]
    if (hidden && !withHidden) continue
    out.push({ key, entityId: r.entityId, text, hidden })
  }
  return out
}
