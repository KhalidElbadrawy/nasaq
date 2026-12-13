import type { Lang, Project } from '../types'
import { buildReport, colors, roleStyle, type ReportRow } from './report'

const ROWS_PER_SLIDE = 10
const LOG_PER_SLIDE = 5

export async function exportPptx(p: Project, lang: Lang) {
  const Pptx = (await import('pptxgenjs')).default
  const r = buildReport(p, lang)
  const rtl = r.rtl
  const pptx = new Pptx()
  pptx.layout = 'LAYOUT_WIDE' // 13.33 x 7.5 in
  pptx.rtlMode = rtl
  pptx.title = r.title
  const font = 'Arial'
  const W = 13.33
  const M = 0.5
  const start = rtl ? 'right' : 'left'

  type Cell = { text: string; options: Record<string, unknown> }
  const c = (text: string, o: Record<string, unknown> = {}): Cell => ({ text, options: { fontFace: font, fontSize: 11, valign: 'middle', align: start, color: colors.dark, rtlMode: rtl, ...o } })
  const head = (text: string, o: Record<string, unknown> = {}) => c(text, { bold: true, color: colors.white, fill: { color: colors.dark }, ...o })
  // PowerPoint tables do not mirror for right-to-left, so the column order is reversed for Arabic.
  const dir = <T,>(cells: T[]) => (rtl ? [...cells].reverse() : cells)
  const border = { type: 'solid', pt: 0.5, color: colors.line }

  const slide = (title: string, sub?: string) => {
    const s = pptx.addSlide()
    s.background = { color: colors.white }
    s.addShape('rect', { x: 0, y: 0, w: W, h: 0.12, fill: { color: colors.blue } })
    s.addText(title, { x: M, y: 0.35, w: W - 2 * M, h: 0.6, fontFace: font, fontSize: 24, bold: true, color: colors.blue, align: start, rtlMode: rtl })
    if (sub) s.addText(sub, { x: M, y: 0.9, w: W - 2 * M, h: 0.35, fontFace: font, fontSize: 12, color: colors.muted, align: start, rtlMode: rtl })
    s.addText(`${r.title}  |  ${r.date}${r.draft ? `  |  ${r.t('x_draft')}` : ''}`, { x: M, y: 7.05, w: W - 2 * M, h: 0.3, fontFace: font, fontSize: 9, color: colors.muted, align: start, rtlMode: rtl })
    return s
  }

  // Title slide
  const ts = pptx.addSlide()
  ts.background = { color: colors.blue }
  ts.addText(r.title, { x: M + 0.3, y: 2.3, w: W - 2 * M - 0.6, h: 1.2, fontFace: font, fontSize: 40, bold: true, color: colors.white, align: start, rtlMode: rtl })
  ts.addText(r.t('x_title'), { x: M + 0.3, y: 3.5, w: W - 2 * M - 0.6, h: 0.6, fontFace: font, fontSize: 20, color: colors.lightBlue, align: start, rtlMode: rtl })
  ts.addText([r.client, r.date].filter(Boolean).join('  |  '), { x: M + 0.3, y: 4.3, w: W - 2 * M - 0.6, h: 0.4, fontFace: font, fontSize: 14, color: colors.white, align: start, rtlMode: rtl })

  if (r.summary) {
    const es = slide(r.t('x_execSummary'))
    es.addText(r.summary, { x: M, y: 1.4, w: W - 2 * M, h: 5.4, fontFace: font, fontSize: r.summary.length > 1100 ? 13 : 16, color: colors.dark, align: start, valign: 'top', rtlMode: rtl, paraSpaceAfter: 10, fit: 'shrink' })
  }

  // Summary slide: five figures
  const sm = slide(r.t('x_summary'), r.draft ? r.t('x_draft') : undefined)
  const figs = dir([
    { n: String(r.counts.total), label: r.t('x_activities'), color: colors.blue },
    { n: String(r.counts.complete), label: r.t('ok'), color: colors.ok },
    { n: String(r.counts.resolved), label: r.t('x_resolvedItems'), color: colors.cobalt },
    { n: String(r.counts.open), label: r.t('x_openItems'), color: r.counts.open ? colors.bad : colors.ok },
    { n: `${r.counts.signed}/${r.entities.length}`, label: r.t('tab_signoff'), color: colors.purple },
  ])
  const fw = (W - 2 * M - 4 * 0.25) / 5
  figs.forEach((f, i) => {
    const x = M + i * (fw + 0.25)
    sm.addShape('rect', { x, y: 1.7, w: fw, h: 2.2, fill: { color: 'F4F6FA' }, line: { color: colors.line, width: 0.75 } })
    sm.addShape('rect', { x, y: 1.7, w: fw, h: 0.08, fill: { color: f.color } })
    sm.addText(f.n, { x, y: 1.95, w: fw, h: 1.1, fontFace: font, fontSize: 44, bold: true, color: f.color, align: 'center' })
    sm.addText(f.label, { x, y: 3.05, w: fw, h: 0.6, fontFace: font, fontSize: 13, color: colors.dark, align: 'center', rtlMode: rtl })
  })
  sm.addText(r.t('x_legend'), { x: M, y: 4.3, w: W - 2 * M, h: 0.4, fontFace: font, fontSize: 12, color: colors.muted, align: start, rtlMode: rtl })

  // RACI slides: one phase at a time, split when a phase has many activities
  const nE = r.entities.length
  const actW = Math.max(3.2, Math.min(5, (W - 2 * M) * 0.36))
  const stW = 1.5
  const entW = (W - 2 * M - actW - stW) / Math.max(1, nE)
  const colW = dir([actW, ...r.entities.map(() => entW), stW])
  const raciRow = (a: ReportRow): Cell[] =>
    dir([
      c(a.decision ? `${a.title} (${r.t('decision')})` : a.title, { bold: true }),
      ...r.entities.map((e) => {
        const role = a.roles[e.id]
        return role ? c(role, { bold: true, fontSize: 14, align: 'center', fill: { color: roleStyle[role].fill }, color: roleStyle[role].color }) : c('')
      }),
      c(a.statusLabel, {
        bold: true, fontSize: 9, align: 'center',
        fill: { color: a.status === 'agreed' ? colors.okBg : a.status === 'noR' ? colors.warnBg : colors.badBg },
        color: a.status === 'agreed' ? colors.ok : a.status === 'noR' ? colors.warn : colors.bad,
      }),
    ])
  for (const ph of r.phases) {
    // A process heading takes a line of its own, so it counts towards the rows on a slide.
    const lines = ph.rows.flatMap((a, n) => (a.process && a.process !== ph.rows[n - 1]?.process ? [a.process, a] : [a]))
    for (let i = 0; i < lines.length; i += ROWS_PER_SLIDE) {
      const chunk = lines.slice(i, i + ROWS_PER_SLIDE)
      const s = slide(`${r.t('step_raci')}: ${ph.name}${i ? ` (${r.t('x_cont')})` : ''}`, r.t('x_legend'))
      s.addTable(
        [dir([head(r.t('activity')), ...r.entities.map((e) => head(e.short, { align: 'center', fontSize: nE > 6 ? 9 : 10 })), head(r.t('check'), { align: 'center' })]), ...chunk.map((x) => (typeof x === 'string' ? [c(x, { bold: true, italic: true, color: colors.muted, colspan: nE + 2 })] : raciRow(x)))] as never,
        { x: M, y: 1.4, w: W - 2 * M, colW, rowH: 0.46, border } as never,
      )
    }
  }

  // Resolution record
  const logW = dir([2.6, 3.1, 3.1, 2.53, 1.0])
  for (let i = 0; i < r.log.length; i += LOG_PER_SLIDE) {
    const s = slide(`${r.t('x_log')}${i ? ` (${r.t('x_cont')})` : ''}`, r.t('x_logHelp'))
    s.addTable(
      [
        dir([head(r.t('activity')), head(r.t('x_claims')), head(r.t('x_decision')), head(r.t('x_reason')), head(r.t('x_status'), { align: 'center' })]),
        ...r.log.slice(i, i + LOG_PER_SLIDE).map((l) =>
          dir([
            c(l.title, { bold: true, valign: 'top' }),
            c(`${l.claimStatus}. ${l.claims}`, { fontSize: 10, valign: 'top' }),
            c(l.decision, { fontSize: 10, valign: 'top' }),
            c(l.note, { fontSize: 10, valign: 'top' }),
            c(l.statusLabel, { bold: true, fontSize: 9, align: 'center', fill: { color: l.resolved ? colors.okBg : colors.badBg }, color: l.resolved ? colors.ok : colors.bad }),
          ]),
        ),
      ] as never,
      { x: M, y: 1.4, w: W - 2 * M, colW: logW, border } as never,
    )
  }

  // Sign-off
  const so = slide(r.t('tab_signoff'), r.t('signedCount').replace('{n}', String(r.counts.signed)).replace('{m}', String(r.entities.length)))
  so.addTable(
    [
      dir([head(r.t('x_entity')), head(r.t('x_status')), head(r.t('x_by')), head(r.t('when')), head(r.t('comment'))]),
      ...r.signoff.map((x) =>
        dir([
          c(x.entity, { bold: true }),
          c(x.status, { bold: true, fill: { color: x.state === 'confirmed' ? colors.okBg : x.state === 'pending' ? colors.none : colors.warnBg }, color: x.state === 'confirmed' ? colors.ok : x.state === 'pending' ? '4A5568' : colors.warn }),
          c(x.by), c(x.when, { fontSize: 10 }), c(x.comment, { fontSize: 10 }),
        ]),
      ),
    ] as never,
    { x: M, y: 1.4, w: W - 2 * M, colW: dir([3.4, 2.6, 2.4, 1.8, 2.13]), rowH: 0.45, border } as never,
  )

  await pptx.writeFile({ fileName: `${r.fileBase} - RACI.pptx` })
}
