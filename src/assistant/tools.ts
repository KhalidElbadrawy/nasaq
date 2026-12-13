// The assistant's tools, run in the browser against the open project.
// Read tools return project data. Propose tools return a card for the facilitator; they never change the project.
import { modelFindings } from '../model'
import { bi, finalRoles, finalStatus, isResolved, statusOf, uid, type Bi, type Cadence, type Forum, type Lang, type Project, type Role } from '../types'

/** The activity on screen, set by the live board and the Decisions screen. */
export const focus: { activityId?: string } = {}

export type ScopeIn = { phases: { name: string; activities: { title: string; decision: boolean; process?: string }[] }[] }
export type ChangeIn = { activity_id: string; action: 'rename' | 'delete' | 'set_decision'; title?: string; decision?: boolean; reason: string }
export type OptionIn = { label: string; roles: { entity_id: string; role: Role }[]; joint?: boolean; trade_off: string; note: string }
export type ModelIn = {
  forums: { key: string; name: string; purpose: string; cadence: Cadence; chair_entity_id: string; member_entity_ids: string[]; escalates_to?: string }[]
  placements: { activity_id: string; where: string }[]
  escalation: { name: string; owner: string; days: number }[]
}
export type TransIn = { target: Lang; items: { ref: string; text: string }[] }

export type Proposal =
  | { kind: 'scope'; data: ScopeIn }
  | { kind: 'changes'; data: ChangeIn[] }
  | { kind: 'resolution'; activityId: string; options: OptionIn[] }
  | { kind: 'note'; activityId: string; note: string }
  | { kind: 'model'; data: ModelIn }
  | { kind: 'summary'; text: string }
  | { kind: 'translations'; data: TransIn }

export type ToolOut = { result: string; proposal?: Proposal; error?: boolean }

const SHOWN = 'Shown to the facilitator as a card. Nothing is applied until they choose to apply it.'
const err = (m: string): ToolOut => ({ result: `Error: ${m}`, error: true })
const isStr = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0
const ROLES = ['R', 'A', 'C', 'I']
const CADENCES = ['weekly', 'biweekly', 'monthly', 'quarterly', 'adhoc']
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Every name that can be translated, with a stable ref, a reader and a writer. */
function names(p: Project): { ref: string; kind: string; get: Bi; set: (x: Project, v: Bi) => Project }[] {
  const out: ReturnType<typeof names> = [{ ref: 'project', kind: 'programme name', get: p.name, set: (x, v) => ({ ...x, name: v }) }]
  for (const e of p.entities) {
    out.push({ ref: `entity:${e.id}`, kind: 'entity name', get: e.name, set: (x, v) => ({ ...x, entities: x.entities.map((y) => (y.id === e.id ? { ...y, name: v } : y)) }) })
    out.push({ ref: `short:${e.id}`, kind: 'entity short name', get: e.short, set: (x, v) => ({ ...x, entities: x.entities.map((y) => (y.id === e.id ? { ...y, short: v } : y)) }) })
  }
  for (const ph of p.phases) out.push({ ref: `phase:${ph.id}`, kind: 'phase', get: ph.name, set: (x, v) => ({ ...x, phases: x.phases.map((y) => (y.id === ph.id ? { ...y, name: v } : y)) }) })
  for (const pr of p.processes ?? []) out.push({ ref: `process:${pr.id}`, kind: 'process', get: pr.name, set: (x, v) => ({ ...x, processes: (x.processes ?? []).map((y) => (y.id === pr.id ? { ...y, name: v } : y)) }) })
  for (const a of p.activities) out.push({ ref: `activity:${a.id}`, kind: 'activity', get: a.title, set: (x, v) => ({ ...x, activities: x.activities.map((y) => (y.id === a.id ? { ...y, title: v } : y)) }) })
  for (const f of p.forums) {
    out.push({ ref: `forum:${f.id}`, kind: 'forum name', get: f.name, set: (x, v) => ({ ...x, forums: x.forums.map((y) => (y.id === f.id ? { ...y, name: v } : y)) }) })
    out.push({ ref: `purpose:${f.id}`, kind: 'forum purpose', get: f.purpose, set: (x, v) => ({ ...x, forums: x.forums.map((y) => (y.id === f.id ? { ...y, purpose: v } : y)) }) })
  }
  for (const l of p.escalation) out.push({ ref: `level:${l.id}`, kind: 'escalation level', get: l.name, set: (x, v) => ({ ...x, escalation: x.escalation.map((y) => (y.id === l.id ? { ...y, name: v } : y)) }) })
  if (p.summary) out.push({ ref: 'summary', kind: 'executive summary', get: p.summary, set: (x, v) => ({ ...x, summary: v }) })
  return out
}

export function runTool(p: Project, lang: Lang, name: string, input: unknown): ToolOut {
  const o: Lang = lang === 'ar' ? 'en' : 'ar'
  const L = (b: Bi) => b[lang] || b[o]
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const act = (id: unknown) => p.activities.find((a) => a.id === id)
  const ent = (id: unknown) => p.entities.find((e) => e.id === id)

  switch (name) {
    case 'get_project': {
      const acts = p.activities.map((a) => ({
        id: a.id, title: L(a.title), phase_id: a.phase, process_id: a.process ?? null, decision: a.decision,
        roles: finalRoles(p, a.id), status: finalStatus(p, a.id), agreed_by_room: isResolved(p, a.id), has_note: !!p.notes[a.id]?.trim(),
      }))
      return {
        result: JSON.stringify({
          name: L(p.name), capture: p.mode ?? 'private', extent: p.extent ?? 'model',
          entities: p.entities.map((e) => ({ id: e.id, name: L(e.name), short: L(e.short) })),
          phases: p.phases.map((x) => ({ id: x.id, name: L(x.name) })),
          processes: (p.processes ?? []).map((x) => ({ id: x.id, phase_id: x.phase, name: L(x.name) })),
          activities: acts,
          counts: { activities: acts.length, agreed: acts.filter((a) => a.status === 'agreed').length, contested: acts.filter((a) => a.status === 'contested').length, no_accountable: acts.filter((a) => a.status === 'noA').length, unclaimed: acts.filter((a) => a.status === 'unclaimed').length },
          has_summary: !!p.summary?.[lang]?.trim(),
        }),
      }
    }
    case 'get_activity': {
      const a = act(i.activity_id)
      if (!a) return err('unknown activity_id. Call get_project for the ids.')
      const claims: Record<string, string> = {}
      if (p.mode !== 'live') for (const e of p.entities) claims[e.id] = p.claims[e.id]?.[a.id] ?? 'not answered'
      return {
        result: JSON.stringify({
          id: a.id, title: L(a.title), decision: a.decision,
          phase: L(p.phases.find((x) => x.id === a.phase)?.name ?? bi()),
          entities: p.entities.map((e) => ({ id: e.id, name: L(e.name) })),
          private_claims: p.mode === 'live' ? 'not used: roles are assigned on the live board' : claims,
          status_from_claims: p.mode === 'live' ? null : statusOf(p, a.id),
          roles_now: finalRoles(p, a.id), status_now: finalStatus(p, a.id),
          joint_on_purpose: !!p.joint[a.id], agreed_by_room: isResolved(p, a.id), parked: !!p.parked?.[a.id],
          note: p.notes[a.id]?.trim() ?? '',
        }),
      }
    }
    case 'get_operating_model':
      return {
        result: JSON.stringify({
          forums: p.forums.map((f) => ({ id: f.id, name: L(f.name), purpose: L(f.purpose), cadence: f.cadence, chair_entity_id: f.chair, member_entity_ids: f.members, escalates_to: f.escalatesTo || null })),
          placements: p.placement,
          decisions: p.activities.filter((a) => a.decision).map((a) => ({ id: a.id, title: L(a.title), accountable: Object.entries(finalRoles(p, a.id)).filter(([, r]) => r === 'A').map(([e]) => e), placed: p.placement[a.id] ?? null })),
          escalation: p.escalation.map((l) => ({ name: L(l.name), owner: l.owner, days: l.days })),
          open_checks: modelFindings(p).map((f) => f.kind),
        }),
      }
    case 'get_untranslated': {
      if (i.target !== 'en' && i.target !== 'ar') return err('target must be "en" or "ar".')
      const t = i.target as Lang
      const s: Lang = t === 'ar' ? 'en' : 'ar'
      const items = names(p).filter((n) => n.get[s]?.trim() && !n.get[t]?.trim()).slice(0, 250).map((n) => ({ ref: n.ref, kind: n.kind, text: n.get[s] }))
      return { result: JSON.stringify({ target: t, missing: items.length, items }) }
    }
    case 'propose_scope': {
      const phases = i.phases
      if (!Array.isArray(phases) || !phases.length) return err('phases must be a non-empty list.')
      const data: ScopeIn = { phases: [] }
      for (const ph of phases as ScopeIn['phases']) {
        if (!isStr(ph?.name) || !Array.isArray(ph.activities)) return err('each phase needs a name and an activities list.')
        const acts = ph.activities.filter((a) => isStr(a?.title)).map((a) => ({ title: a.title.trim(), decision: !!a.decision, process: isStr(a.process) ? a.process.trim() : undefined }))
        data.phases.push({ name: ph.name.trim(), activities: acts })
      }
      if (!data.phases.some((x) => x.activities.length)) return err('no activities were given.')
      return { result: SHOWN, proposal: { kind: 'scope', data } }
    }
    case 'propose_activity_changes': {
      const ch = i.changes
      if (!Array.isArray(ch) || !ch.length) return err('changes must be a non-empty list.')
      for (const c of ch as ChangeIn[]) {
        if (!act(c?.activity_id)) return err(`unknown activity_id "${String(c?.activity_id)}".`)
        if (c.action === 'rename' ? !isStr(c.title) : c.action === 'set_decision' ? typeof c.decision !== 'boolean' : c.action !== 'delete') return err('a rename needs a title, set_decision needs decision, and the action must be rename, delete or set_decision.')
      }
      return { result: SHOWN, proposal: { kind: 'changes', data: (ch as ChangeIn[]).map((c) => ({ ...c, reason: String(c.reason ?? '') })) } }
    }
    case 'propose_resolution': {
      const a = act(i.activity_id)
      if (!a) return err('unknown activity_id.')
      const opts = i.options
      if (!Array.isArray(opts) || !opts.length) return err('options must be a non-empty list.')
      for (const op of opts as OptionIn[]) {
        if (!isStr(op?.label) || !Array.isArray(op.roles)) return err('each option needs a label and roles.')
        for (const r of op.roles) if (!ent(r?.entity_id) || !ROLES.includes(r.role)) return err('each role needs an entity_id from this project and a role of R, A, C or I.')
        const nA = op.roles.filter((r) => r.role === 'A').length
        if (nA === 0) return err(`option "${op.label}" has no Accountable.`)
        if (nA > 1 && !op.joint) return err(`option "${op.label}" has several Accountables. Set joint to true if that is on purpose, otherwise keep one.`)
      }
      return { result: SHOWN, proposal: { kind: 'resolution', activityId: a.id, options: (opts as OptionIn[]).slice(0, 4) } }
    }
    case 'propose_note': {
      const a = act(i.activity_id)
      if (!a) return err('unknown activity_id.')
      if (!isStr(i.note)) return err('note is empty.')
      return { result: SHOWN, proposal: { kind: 'note', activityId: a.id, note: i.note.trim() } }
    }
    case 'propose_operating_model': {
      const d = i as unknown as ModelIn
      const forums = Array.isArray(d.forums) ? d.forums : []
      const keys = new Set(forums.map((f) => f.key))
      const isForum = (x: string) => keys.has(x) || p.forums.some((f) => f.id === x)
      for (const f of forums) {
        if (!isStr(f?.key) || !isStr(f.name)) return err('each forum needs a key and a name.')
        if (!CADENCES.includes(f.cadence)) return err(`forum "${f.name}": cadence must be one of ${CADENCES.join(', ')}.`)
        if (!ent(f.chair_entity_id)) return err(`forum "${f.name}": chair_entity_id is not an entity of this project.`)
        if (!Array.isArray(f.member_entity_ids) || f.member_entity_ids.some((m) => !ent(m))) return err(`forum "${f.name}": every member must be an entity id of this project.`)
        if (f.escalates_to && (!isForum(f.escalates_to) || f.escalates_to === f.key)) return err(`forum "${f.name}": escalates_to must be the key of another forum.`)
      }
      const placements = Array.isArray(d.placements) ? d.placements : []
      for (const x of placements) if (!act(x?.activity_id) || !(x.where === 'own' || isForum(x.where))) return err('each placement needs a known activity_id and a forum key, forum id or "own".')
      const escalation = Array.isArray(d.escalation) ? d.escalation : []
      for (const l of escalation) if (!isStr(l?.name) || !(ent(l.owner) || isForum(l.owner)) || !(Number(l.days) > 0)) return err('each escalation level needs a name, an owner (entity id or forum key) and days above zero.')
      if (!forums.length && !placements.length && !escalation.length) return err('nothing was proposed.')
      return { result: SHOWN, proposal: { kind: 'model', data: { forums, placements, escalation } } }
    }
    case 'propose_summary':
      if (!isStr(i.summary)) return err('summary is empty.')
      return { result: SHOWN, proposal: { kind: 'summary', text: i.summary.trim() } }
    case 'propose_translations': {
      if (i.target !== 'en' && i.target !== 'ar') return err('target must be "en" or "ar".')
      const refs = new Set(names(p).map((n) => n.ref))
      const items = (Array.isArray(i.items) ? (i.items as TransIn['items']) : []).filter((x) => refs.has(x?.ref) && isStr(x.text))
      if (!items.length) return err('no item has a ref from get_untranslated.')
      return { result: SHOWN, proposal: { kind: 'translations', data: { target: i.target, items } } }
    }
  }
  return err(`unknown tool "${name}".`)
}

// Applying a proposal. Each function returns the changed project; the caller passes it to update().

export function applyScope(p: Project, lang: Lang, d: ScopeIn): Project {
  const name = (t: string) => (lang === 'ar' ? bi('', t) : bi(t, ''))
  const phases = [...p.phases]
  const processes = [...(p.processes ?? [])]
  const activities = [...p.activities]
  for (const ph of d.phases) {
    let phase = phases.find((x) => same(x.name.en, ph.name) || same(x.name.ar, ph.name))
    if (!phase) { phase = { id: uid(), name: name(ph.name) }; phases.push(phase) }
    for (const a of ph.activities) {
      if (activities.some((x) => x.phase === phase!.id && (same(x.title.en, a.title) || same(x.title.ar, a.title)))) continue
      let proc = a.process ? processes.find((x) => x.phase === phase!.id && (same(x.name.en, a.process!) || same(x.name.ar, a.process!))) : undefined
      if (a.process && !proc) { proc = { id: uid(), phase: phase.id, name: name(a.process) }; processes.push(proc) }
      activities.push({ id: uid(), phase: phase.id, process: proc?.id, title: name(a.title), decision: a.decision })
    }
  }
  return { ...p, phases, processes, activities }
}

export function applyChanges(p: Project, lang: Lang, list: ChangeIn[]): Project {
  let activities = p.activities
  for (const c of list) {
    if (c.action === 'delete') activities = activities.filter((a) => a.id !== c.activity_id)
    else activities = activities.map((a) => (a.id !== c.activity_id ? a : c.action === 'rename' ? { ...a, title: { ...a.title, [lang]: c.title!.trim() } } : { ...a, decision: !!c.decision }))
  }
  return { ...p, activities }
}

/** Puts an option's roles and note on the board. The room still has to agree it, so `done` is cleared. */
export function applyOption(p: Project, activityId: string, op: OptionIn): Project {
  const roles: Record<string, Role | '-'> = {}
  for (const e of p.entities) roles[e.id] = op.roles.find((r) => r.entity_id === e.id)?.role ?? '-'
  const done = { ...p.done }
  delete done[activityId]
  const joint = { ...p.joint }
  if (op.joint) joint[activityId] = true
  else delete joint[activityId]
  return { ...p, resolved: { ...p.resolved, [activityId]: roles }, notes: { ...p.notes, [activityId]: op.note }, done, joint }
}

export function applyModel(p: Project, lang: Lang, d: ModelIn): Project {
  const name = (t: string) => (lang === 'ar' ? bi('', t) : bi(t, ''))
  const ids = new Map(d.forums.map((f) => [f.key, uid()]))
  const ref = (x: string) => ids.get(x) ?? x
  const forums: Forum[] = [
    ...p.forums,
    ...d.forums.filter((f) => !p.forums.some((x) => same(x.name.en, f.name) || same(x.name.ar, f.name))).map((f) => ({
      id: ids.get(f.key)!, name: name(f.name), purpose: name(f.purpose ?? ''), cadence: f.cadence, chair: f.chair_entity_id,
      members: [...new Set([f.chair_entity_id, ...f.member_entity_ids])], escalatesTo: f.escalates_to ? ref(f.escalates_to) : '',
    })),
  ]
  const known = (x: string) => x === 'own' || forums.some((f) => f.id === x)
  const placement = { ...p.placement }
  for (const x of d.placements) if (known(ref(x.where))) placement[x.activity_id] = ref(x.where)
  const levels = d.escalation.map((l) => ({ id: uid(), name: name(l.name), owner: ref(l.owner), days: Math.round(Number(l.days)) }))
    .filter((l) => p.entities.some((e) => e.id === l.owner) || forums.some((f) => f.id === l.owner))
  return { ...p, forums, placement, escalation: p.escalation.length ? p.escalation : levels }
}

export function applyTranslations(p: Project, d: TransIn): Project {
  let x = p
  for (const it of d.items) {
    const n = names(x).find((y) => y.ref === it.ref)
    if (n && !n.get[d.target]?.trim()) x = n.set(x, { ...n.get, [d.target]: it.text.trim() })
  }
  return x
}
