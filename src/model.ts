// The operating model, derived from the agreed RACI plus the forums and escalation rounds.
import { finalRoles, isJoint, type Activity, type Bi, type Entity, type Project, type Role } from './types'
import type { Key } from './i18n'

export const OWN = 'own'

/** The decisions the model is built around: activities flagged as decisions, or all of them if none is flagged. */
export function decisionsOf(p: Project): Activity[] {
  const d = p.activities.filter((a) => a.decision)
  return d.length ? d : p.activities
}

/** The Accountable entities for an activity: one, or several when the room recorded joint accountability. Empty while it is unsettled. */
export function accountablesOf(p: Project, activityId: string): string[] {
  const roles = finalRoles(p, activityId)
  const a = p.entities.filter((e) => roles[e.id] === 'A').map((e) => e.id)
  return a.length === 1 || (a.length > 1 && isJoint(p, activityId)) ? a : []
}

/** The Accountable entity for an activity (the first one when accountability is joint), or '' while it is unsettled. */
export const accountableOf = (p: Project, activityId: string): string => accountablesOf(p, activityId)[0] ?? ''

export const withRole = (p: Project, activityId: string, role: Role) =>
  p.entities.filter((e) => finalRoles(p, activityId)[e.id] === role).map((e) => e.id)

/** Units and roles inside an entity, flattened for pickers. */
export function nodesOf(e: Entity): { id: string; name: Bi; role: boolean }[] {
  return e.units.flatMap((u) => [{ id: u.id, name: u.name, role: false }, ...u.roles.map((r) => ({ id: r.id, name: r.name, role: true }))])
}

/** The unit or role inside one Accountable entity that holds a decision, or '' for the whole entity. */
export function holderOf(p: Project, activityId: string, entityId: string): string {
  const e = p.entities.find((x) => x.id === entityId)
  const v = p.holders[`${activityId}|${entityId}`] ?? p.holders[activityId]
  return e && v && nodesOf(e).some((n) => n.id === v) ? v : ''
}

/** Sets or clears the holder for one Accountable entity. An older single-entity entry is moved to the new key. */
export function withHolder(p: Project, activityId: string, entityId: string, nodeId: string): Project {
  const holders = { ...p.holders }
  const old = holders[activityId]
  if (old) {
    delete holders[activityId]
    const owner = entityOfNode(p, old)
    if (owner && owner !== entityId) holders[`${activityId}|${owner}`] = old
  }
  if (nodeId) holders[`${activityId}|${entityId}`] = nodeId
  else delete holders[`${activityId}|${entityId}`]
  return { ...p, holders }
}

/** The name of any node: entity, unit, role or forum. */
export function nameOf(p: Project, id: string): Bi | null {
  for (const e of p.entities) {
    if (e.id === id) return e.name
    for (const n of nodesOf(e)) if (n.id === id) return n.name
  }
  return p.forums.find((f) => f.id === id)?.name ?? null
}

/** The entity a unit or role belongs to. */
export function entityOfNode(p: Project, id: string): string {
  return p.entities.find((e) => e.id === id || nodesOf(e).some((n) => n.id === id))?.id ?? ''
}

export type Pair = { a: string; b: string; n: number; acts: { id: string; role: Role }[] }

/** How often two entities must work together: the Accountable entity paired with every other entity that has a role. */
export function interactions(p: Project): Pair[] {
  const idx = new Map(p.entities.map((e, i) => [e.id, i]))
  const map = new Map<string, Pair>()
  for (const act of p.activities) {
    const accs = accountablesOf(p, act.id)
    const seen = new Set<string>()
    for (const acc of accs) for (const [e, role] of Object.entries(finalRoles(p, act.id))) {
      if (e === acc) continue
      const [a, b] = idx.get(acc)! < idx.get(e)! ? [acc, e] : [e, acc]
      const k = `${a}|${b}`
      // Two joint Accountable entities meet once per activity, not twice.
      if (seen.has(k)) continue
      seen.add(k)
      const pair = map.get(k) ?? { a, b, n: 0, acts: [] }
      pair.n++
      pair.acts.push({ id: act.id, role })
      map.set(k, pair)
    }
  }
  return [...map.values()].sort((x, y) => y.n - x.n)
}

export type Collab = Pair & { joint: number; delivers: number; advises: number; informed: number; forums: string[] }

/** The collaboration model: for each pair of entities, how they work together and where they meet. */
export function collaboration(p: Project): Collab[] {
  return interactions(p).map((x) => ({
    ...x,
    joint: x.acts.filter((a) => a.role === 'A').length,
    delivers: x.acts.filter((a) => a.role === 'R').length,
    advises: x.acts.filter((a) => a.role === 'C').length,
    informed: x.acts.filter((a) => a.role === 'I').length,
    forums: p.forums.filter((f) => f.members.includes(x.a) && f.members.includes(x.b)).map((f) => f.id),
  }))
}

/**
 * Where a decision goes when it cannot be settled: the forum's parent forum, otherwise the step after
 * the forum on the general path, otherwise the first step. 'final' means nothing sits above it.
 */
export function nextStep(p: Project, activityId: string): { kind: 'forum' | 'level'; id: string } | { kind: 'final' } | null {
  const f = p.forums.find((x) => x.id === p.placement[activityId])
  if (f?.escalatesTo) return { kind: 'forum', id: f.escalatesTo }
  const at = f ? p.escalation.findIndex((x) => x.owner === f.id) : -1
  const l = p.escalation[at + 1]
  if (l) return { kind: 'level', id: l.id }
  return at >= 0 ? { kind: 'final' } : null
}

/** True when following "escalates to" from this forum comes back to it. */
function loops(p: Project, forumId: string): boolean {
  const seen = new Set<string>()
  let cur = p.forums.find((f) => f.id === forumId)?.escalatesTo
  while (cur) {
    if (cur === forumId) return true
    if (seen.has(cur)) return false
    seen.add(cur)
    cur = p.forums.find((f) => f.id === cur)?.escalatesTo
  }
  return false
}

export type ModelFinding =
  | { kind: 'noForums' | 'e_none' }
  | { kind: 'd_noA' | 'd_noForum'; activityId: string }
  | { kind: 'd_aNotMember'; activityId: string; forumId: string; entityId: string }
  | { kind: 'f_noChair' | 'f_noDecisions' | 'f_fewMembers' | 'f_loop'; forumId: string }
  | { kind: 'e_noOwner'; levelId: string }
  | { kind: 'ent_noForum'; entityId: string }

export const hardKinds = new Set<ModelFinding['kind']>(['noForums', 'e_none', 'd_noA', 'd_noForum', 'd_aNotMember', 'f_loop'])

/** Checks that the forums, decision rights and escalation path agree with the RACI. */
export function modelFindings(p: Project): ModelFinding[] {
  const out: ModelFinding[] = []
  if (!p.forums.length) out.push({ kind: 'noForums' })
  for (const a of decisionsOf(p)) {
    const acc = accountableOf(p, a.id)
    const place = p.placement[a.id]
    if (!acc) out.push({ kind: 'd_noA', activityId: a.id })
    if (!place) out.push({ kind: 'd_noForum', activityId: a.id })
    const f = p.forums.find((x) => x.id === place)
    if (f) for (const x of accountablesOf(p, a.id)) if (!f.members.includes(x)) out.push({ kind: 'd_aNotMember', activityId: a.id, forumId: f.id, entityId: x })
  }
  for (const f of p.forums) {
    if (loops(p, f.id)) out.push({ kind: 'f_loop', forumId: f.id })
    if (!f.chair) out.push({ kind: 'f_noChair', forumId: f.id })
    if (f.members.length < 2) out.push({ kind: 'f_fewMembers', forumId: f.id })
    if (!Object.values(p.placement).includes(f.id)) out.push({ kind: 'f_noDecisions', forumId: f.id })
  }
  if (!p.escalation.length) out.push({ kind: 'e_none' })
  for (const l of p.escalation) if (!l.owner) out.push({ kind: 'e_noOwner', levelId: l.id })
  if (p.forums.length) for (const e of p.entities) if (!p.forums.some((f) => f.members.includes(e.id))) out.push({ kind: 'ent_noForum', entityId: e.id })
  return out
}

/** The subject and wording of a finding, in the given language. */
export function findingText(p: Project, f: ModelFinding, t: (k: Key) => string, L: (b: Bi) => string): { subject: string; text: string; hard: boolean } {
  const n = (id: string) => L(nameOf(p, id) ?? { en: '', ar: '' }) || t('m_newForum')
  let subject = t('m_model')
  let text = t(`mf_${f.kind}` as Key)
  if ('activityId' in f) subject = L(p.activities.find((a) => a.id === f.activityId)!.title)
  else if ('forumId' in f) subject = n(f.forumId)
  else if ('levelId' in f) subject = L(p.escalation.find((l) => l.id === f.levelId)!.name) || t('m_levelName')
  else if ('entityId' in f) subject = n(f.entityId)
  if (f.kind === 'd_aNotMember') text = text.replace('{e}', n(f.entityId)).replace('{f}', n(f.forumId))
  return { subject, text, hard: hardKinds.has(f.kind) }
}
