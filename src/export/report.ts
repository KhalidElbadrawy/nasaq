// A language-specific, presentation-ready view of the project, shared by the Excel, Word and PowerPoint exports.
import { dict, type Key } from '../i18n'
import { finalRoles, finalStatus, findings, isJoint, isResolved, issues, signoffState, statusOf, type Lang, type Project, type Role, type Status, procOf } from '../types'

export type ReportRow = {
  id: string
  title: string
  alt: string
  decision: boolean
  /** The process the activity sits under, or '' when it has none. */
  process: string
  roles: Record<string, Role>
  status: Status | 'noR'
  statusLabel: string
  ok: boolean
}

export type Report = ReturnType<typeof buildReport>

export const colors = {
  blue: '00338D', cobalt: '1E49E2', dark: '0C233C', purple: '7213EA', lightBlue: 'ACEAFF', line: 'D9DFE8', muted: '55657A',
  phase: 'E4EAFF', none: 'E9EDF3', okBg: 'E3F4EC', ok: '0B7A4B', badBg: 'FFE6F2', bad: 'B00F63', warnBg: 'FFF3D6', warn: '8A5A00', white: 'FFFFFF',
}

/** Fill and text colour for a role letter. */
export const roleStyle: Record<Role, { fill: string; color: string }> = {
  A: { fill: colors.blue, color: colors.white },
  R: { fill: colors.lightBlue, color: colors.blue },
  C: { fill: 'EDE3FD', color: colors.purple },
  I: { fill: colors.none, color: '4A5568' },
}

export function buildReport(p: Project, lang: Lang) {
  const o: Lang = lang === 'ar' ? 'en' : 'ar'
  const t = (k: Key) => dict[lang][k]
  const L = (b: { en: string; ar: string }) => b[lang] || b[o]
  const alt = (b: { en: string; ar: string }) => (b[lang] && b[o] && b[o] !== b[lang] ? b[o] : '')
  const fmt = (ms: number, time = false) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(ms)
  const roleName = (r: Role) => t(`legend_${r}` as Key)

  const entities = p.entities.map((e) => ({ id: e.id, name: L(e.name), short: L(e.short) || L(e.name) }))
  const entName = (id: string) => entities.find((e) => e.id === id)?.short ?? ''

  const row = (a: Project['activities'][number]): ReportRow => {
    const roles = finalRoles(p, a.id)
    const fs = finalStatus(p, a.id)
    const noR = fs === 'agreed' && !Object.values(roles).includes('R')
    return {
      id: a.id, title: L(a.title), alt: alt(a.title), decision: a.decision, process: procOf(p, a) ? L(procOf(p, a)!.name) : '', roles,
      status: noR ? 'noR' : fs,
      statusLabel: fs === 'agreed' ? (noR ? t('st_noR') : isJoint(p, a.id) ? t('st_joint') : t('ok')) : t(`st_${fs}` as Key),
      ok: fs === 'agreed',
    }
  }
  const phases = p.phases
    .map((ph) => ({ name: L(ph.name), rows: p.activities.filter((a) => a.phase === ph.id).map(row) }))
    .filter((ph) => ph.rows.length)

  const describe = (roles: Record<string, string>) =>
    Object.entries(roles).map(([e, r]) => `${entName(e)}: ${roleName(r as Role)}`).join(lang === 'ar' ? '، ' : ', ') || t('x_none')

  // Every item the private claims did not settle, and what the room did with it.
  const log = issues(p).map((a) => {
    const claimed: Record<string, string> = {}
    for (const e of p.entities) {
      const c = p.claims[e.id]?.[a.id]
      if (c === 'A' || c === 'R') claimed[e.id] = c
    }
    const resolved = isResolved(p, a.id)
    return {
      title: L(a.title),
      claimStatus: t(`st_${statusOf(p, a.id)}` as Key),
      claims: describe(claimed),
      decision: describe(finalRoles(p, a.id)),
      note: p.notes[a.id]?.trim() ?? '',
      resolved,
      statusLabel: resolved ? t('stage_resolved') : t('x_openItems'),
      when: resolved ? fmt(p.done[a.id], true) : '',
    }
  })

  const trace = p.activities.flatMap((a) =>
    Object.entries(finalRoles(p, a.id)).map(([e, r]) => {
      const fromClaim = !p.resolved[a.id]?.[e]
      const when = fromClaim ? p.claimMeta[e]?.[a.id] : p.done[a.id]
      return {
        activity: L(a.title), entity: entities.find((x) => x.id === e)?.name ?? '', role: `${r} · ${roleName(r)}`,
        source: t(fromClaim ? 'step_claim' : 'step_resolve'), when: when ? fmt(when, true) : '', note: fromClaim ? '' : p.notes[a.id]?.trim() ?? '',
      }
    }),
  )

  const checks = findings(p).map((f) => {
    const subject = f.kind === 'overloaded' ? entities.find((e) => e.id === f.entityId)?.name ?? '' : L(p.activities.find((a) => a.id === f.activityId)!.title)
    const text = t(`f_${f.kind}` as Key).replace('{n}', String(f.n)).replace('{m}', String(p.activities.length))
    return { subject, text }
  })

  const signoff = p.entities.map((e) => {
    const st = signoffState(p, e.id)
    const s = p.signoff[e.id]
    return { entity: L(e.name), state: st, status: t(`so_${st}` as Key), by: s?.by ?? '', when: s ? fmt(s.at, true) : '', comment: s?.comment ?? '' }
  })

  const open = log.filter((l) => !l.resolved).length
  const total = p.activities.length
  const complete = phases.flatMap((ph) => ph.rows).filter((r) => r.ok).length

  return {
    lang, rtl: lang === 'ar', t,
    title: L(p.name) || t('untitled'),
    summary: p.summary?.[lang]?.trim() ?? '',
    client: L(p.client),
    date: fmt(Date.now()),
    entities, phases, log, trace, checks, signoff,
    counts: { total, complete, open, resolved: log.length - open, signed: signoff.filter((s) => s.state === 'confirmed').length },
    draft: complete < total,
    fileBase: (L(p.name) || 'RACI').replace(/[\\/:*?"<>|]+/g, ' ').trim(),
  }
}

export function download(data: BlobPart, type: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
