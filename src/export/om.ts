// A language-specific view of the operating model, shared by the PowerPoint and Word exports.
import type { Key } from '../i18n'
import { finalRoles, type Bi, type Lang, type Project } from '../types'
import { OWN, accountableOf, accountablesOf, collaboration, holderOf, decisionsOf, findingText, modelFindings, nameOf, nextStep, nodesOf, withRole } from '../model'
import { buildReport } from './report'

export type ModelReport = ReturnType<typeof buildModel>

export function buildModel(p: Project, lang: Lang) {
  const base = buildReport(p, lang)
  const t = base.t
  const o: Lang = lang === 'ar' ? 'en' : 'ar'
  const L = (b: Bi) => b[lang] || b[o]
  const n = (id: string) => L(nameOf(p, id) ?? { en: '', ar: '' })
  const short = (id: string) => {
    const e = p.entities.find((x) => x.id === id)
    return e ? L(e.short) || L(e.name) : n(id)
  }
  const sep = lang === 'ar' ? '، ' : ', '
  const names = (ids: string[]) => ids.map(short).join(sep)

  const entities = p.entities.map((e) => {
    const ids = new Set([e.id, ...nodesOf(e).map((x) => x.id)])
    return {
      id: e.id,
      name: L(e.name),
      short: short(e.id),
      color: e.color.replace('#', ''),
      accountable: p.activities.filter((a) => accountablesOf(p, a.id).includes(e.id)).map((a) => L(a.title)),
      nA: p.activities.filter((a) => finalRoles(p, a.id)[e.id] === 'A').length,
      nR: p.activities.filter((a) => finalRoles(p, a.id)[e.id] === 'R').length,
      units: e.units.map((u) => ({ name: L(u.name), roles: u.roles.map((r) => L(r.name)) })),
      lines: p.lines.filter((l) => ids.has(l.from)).map((l) => `${n(l.from)} ${t(`line_${l.type}` as Key)} ${n(l.to)}`),
      seats: p.forums.filter((f) => f.members.includes(e.id)).map((f) => (L(f.name) || t('m_newForum')) + (f.chair === e.id ? ` (${t('m_chairs')})` : '')),
    }
  })

  const decisions = decisionsOf(p).map((a) => {
    const acc = accountableOf(p, a.id)
    const place = p.placement[a.id]
    const accs = accountablesOf(p, a.id)
    // With joint accountability each holder is listed under its entity.
    const held = accs.map((e) => [e, holderOf(p, a.id, e)] as const).filter(([, h]) => h).map(([e, h]) => (accs.length > 1 ? `${short(e)}: ${n(h)}` : n(h))).join(sep)
    const step = nextStep(p, a.id)
    let stuck = ''
    if (step?.kind === 'final') stuck = t('m_final')
    else if (step?.kind === 'forum') stuck = n(step.id)
    else if (step) {
      const l = p.escalation.find((x) => x.id === step.id)!
      stuck = [L(l.name), l.owner ? n(l.owner) : ''].filter(Boolean).join(': ')
    }
    return {
      title: L(a.title),
      decides: accountablesOf(p, a.id).map(short).join(' + '),
      heldBy: held,
      where: !place ? '' : place === OWN ? t('m_own') : n(place) || t('m_newForum'),
      performs: names(withRole(p, a.id, 'R')),
      consulted: names(withRole(p, a.id, 'C')),
      informed: names(withRole(p, a.id, 'I')),
      stuck,
      flag: !acc || !place,
    }
  })

  const forums = p.forums.map((f) => ({
    name: L(f.name) || t('m_newForum'),
    purpose: L(f.purpose),
    cadence: t(`cad_${f.cadence}` as Key),
    chair: f.chair ? short(f.chair) : '',
    members: names(f.members),
    decisions: p.activities.filter((a) => p.placement[a.id] === f.id).map((a) => L(a.title)),
    escalatesTo: f.escalatesTo ? n(f.escalatesTo) : '',
  }))

  const escalation = p.escalation.map((l, i) => ({
    n: i + 1,
    name: L(l.name) || `${t('m_levelName')} ${i + 1}`,
    owner: l.owner ? n(l.owner) : '',
    days: t('m_daysShort').replace('{n}', String(l.days)),
  }))
  const routes = p.forums.filter((f) => f.escalatesTo).map((f) => ({ from: L(f.name), to: n(f.escalatesTo) }))

  const raw = collaboration(p)
  const pairs = raw.map((x) => ({
    how: (['joint', 'delivers', 'advises', 'informed'] as const).filter((k) => x[k] > 0).map((k) => `${t(`co_${k}` as Key)} ${x[k]}`).join(sep),
    meet: x.forums.map((f) => n(f) || t('m_newForum')).join(sep) || t('co_noForum'),
    a: short(x.a), b: short(x.b), n: x.n, acts: x.acts.map((y) => L(p.activities.find((a) => a.id === y.id)!.title)).join(sep) }))
  const grid = p.entities.map((r) => p.entities.map((c) => (r.id === c.id ? -1 : raw.find((x) => (x.a === r.id && x.b === c.id) || (x.a === c.id && x.b === r.id))?.n ?? 0)))
  const maxPair = Math.max(1, ...raw.map((x) => x.n))

  const checks = modelFindings(p).map((f) => findingText(p, f, t, L))

  return {
    lang, rtl: base.rtl, t, sep,
    title: base.title, client: base.client, date: base.date,
    entities, decisions, forums, escalation, routes, pairs, grid, maxPair, checks,
    draft: checks.length > 0,
    fileBase: base.fileBase,
  }
}
