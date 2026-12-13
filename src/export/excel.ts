import type { Lang, Project } from '../types'
import { buildReport, colors, download, roleStyle } from './report'
import { buildModel } from './om'

const argb = (hex: string) => `FF${hex}`

/** With `positionsOnly` the workbook stops at the positions and the record of open points. */
export async function exportExcel(p: Project, lang: Lang, positionsOnly = false) {
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default
  const r = buildReport(p, lang)
  const wb = new ExcelJS.Workbook()
  wb.created = new Date()
  const font = { name: 'Arial', size: 10 }
  const thin = { style: 'thin' as const, color: { argb: argb(colors.line) } }
  const border = { top: thin, bottom: thin, left: thin, right: thin }
  const sheet = (name: string, widths: number[], freezeCols = 0) => {
    const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ rightToLeft: r.rtl, state: 'frozen', xSplit: freezeCols, ySplit: 1 }] })
    ws.columns = widths.map((width) => ({ width }))
    return ws
  }
  const header = (ws: ReturnType<typeof sheet>, cells: string[]) => {
    const row = ws.addRow(cells)
    row.height = 24
    row.eachCell((c) => {
      c.font = { ...font, bold: true, color: { argb: argb(colors.white) } }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(colors.dark) } }
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
      c.border = border
    })
    row.getCell(1).alignment = { vertical: 'middle', wrapText: true }
  }
  const body = (ws: ReturnType<typeof sheet>, cells: (string | number)[]) => {
    const row = ws.addRow(cells)
    row.eachCell({ includeEmpty: true }, (c) => {
      c.font = font
      c.alignment = { vertical: 'top', wrapText: true }
      c.border = border
    })
    return row
  }

  // RACI
  const nE = r.entities.length
  const raci = sheet(r.t(positionsOnly ? 'ext_sheet' : 'step_raci'), [44, 38, ...r.entities.map(() => 16), 20], 1)
  header(raci, [r.t('activity'), r.t('x_other'), ...r.entities.map((e) => e.short), r.t('check')])
  for (const ph of r.phases) {
    const pr = raci.addRow([ph.name])
    raci.mergeCells(pr.number, 1, pr.number, nE + 3)
    pr.getCell(1).font = { ...font, bold: true, color: { argb: argb(colors.blue) } }
    pr.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(colors.phase) } }
    for (const [n, a] of ph.rows.entries()) {
      if (a.process && a.process !== ph.rows[n - 1]?.process) {
        const sr = raci.addRow([a.process])
        raci.mergeCells(sr.number, 1, sr.number, nE + 3)
        sr.getCell(1).font = { ...font, bold: true, italic: true, color: { argb: argb(colors.muted) } }
      }
      const row = body(raci, [a.decision ? `${a.title} (${r.t('decision')})` : a.title, a.alt, ...r.entities.map((e) => a.roles[e.id] ?? ''), a.statusLabel])
      row.getCell(1).font = { ...font, bold: true }
      r.entities.forEach((e, i) => {
        const role = a.roles[e.id]
        const c = row.getCell(3 + i)
        c.alignment = { vertical: 'middle', horizontal: 'center' }
        if (role) {
          c.font = { ...font, bold: true, size: 11, color: { argb: argb(roleStyle[role].color) } }
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(roleStyle[role].fill) } }
        }
      })
      const st = row.getCell(nE + 3)
      st.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
      st.font = { ...font, bold: true, color: { argb: argb(a.status === 'agreed' ? colors.ok : a.status === 'noR' ? colors.warn : colors.bad) } }
      st.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(a.status === 'agreed' ? colors.okBg : a.status === 'noR' ? colors.warnBg : colors.badBg) } }
    }
  }
  raci.addRow([])
  raci.addRow([r.t('x_legend')]).getCell(1).font = { ...font, italic: true, color: { argb: argb(colors.muted) } }
  if (r.draft) raci.addRow([r.t('x_draft')]).getCell(1).font = { ...font, bold: true, color: { argb: argb(colors.bad) } }

  // Resolution record
  const log = sheet(r.t('x_log'), [40, 18, 40, 40, 50, 16, 22])
  header(log, [r.t('activity'), r.t('check'), r.t('x_claims'), r.t('x_decision'), r.t('x_reason'), r.t('x_status'), r.t('when')])
  for (const l of r.log) body(log, [l.title, l.claimStatus, l.claims, l.decision, l.note, l.statusLabel, l.when])

  if (positionsOnly) {
    download(await wb.xlsx.writeBuffer(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${r.fileBase} - ${r.t('ext_sheet')}.xlsx`)
    return
  }

  // Trace: one row per cell of the matrix
  const tr = sheet(r.t('x_trace'), [40, 34, 20, 18, 22, 50])
  header(tr, [r.t('activity'), r.t('x_entity'), r.t('x_role'), r.t('source'), r.t('when'), r.t('traceNote')])
  for (const x of r.trace) body(tr, [x.activity, x.entity, x.role, x.source, x.when, x.note])
  tr.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 6 } }

  // Checks
  const ck = sheet(r.t('tab_checks'), [44, 80])
  header(ck, [r.t('activity') + ' / ' + r.t('x_entity'), r.t('check')])
  if (!r.checks.length) body(ck, [r.t('checksOk'), ''])
  for (const c of r.checks) body(ck, [c.subject, c.text])

  // Sign-off
  const so = sheet(r.t('tab_signoff'), [40, 30, 30, 22, 50])
  header(so, [r.t('x_entity'), r.t('x_status'), r.t('x_by'), r.t('when'), r.t('comment')])
  for (const s of r.signoff) body(so, [s.entity, s.status, s.by, s.when, s.comment])

  // Operating model: added once forums, placements or an escalation path exist.
  if (p.forums.length || p.escalation.length || Object.keys(p.placement).length) {
    const m = buildModel(p, lang)
    const dash = (x: string) => x || '-'
    const dr = sheet(r.t('mt_rights'), [40, 22, 24, 28, 28, 24, 24, 34], 1)
    header(dr, [r.t('decision'), r.t('m_decides'), r.t('m_heldBy'), r.t('m_where'), r.t('m_performs'), r.t('legend_C'), r.t('legend_I'), r.t('m_ifStuck')])
    for (const d of m.decisions) {
      const row = body(dr, [d.title, d.decides || r.t('m_noAccountable'), dash(d.heldBy), d.where || r.t('m_notPlaced'), dash(d.performs), dash(d.consulted), dash(d.informed), dash(d.stuck)])
      row.getCell(1).font = { ...font, bold: true }
      if (d.flag) for (const i of [2, 4]) {
        const c = row.getCell(i)
        if ((i === 2 && !d.decides) || (i === 4 && !d.where)) {
          c.font = { ...font, bold: true, color: { argb: argb(colors.bad) } }
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(colors.badBg) } }
        }
      }
    }
    const fo = sheet(r.t('mt_forums'), [30, 44, 18, 20, 40, 50, 28], 1)
    header(fo, [r.t('m_forumName'), r.t('m_purpose'), r.t('m_cadence'), r.t('m_chair'), r.t('m_members'), r.t('mt_decisions'), r.t('m_escalatesTo')])
    for (const x of m.forums) body(fo, [x.name, x.purpose, x.cadence, dash(x.chair), dash(x.members), dash(x.decisions.join(m.sep)), dash(x.escalatesTo)]).getCell(1).font = { ...font, bold: true }
    const es = sheet(r.t('mt_escalation'), [8, 34, 36, 26])
    header(es, ['#', r.t('m_levelName'), r.t('m_owner'), r.t('m_days')])
    m.escalation.forEach((x, i) => body(es, [x.n, x.name, dash(x.owner), p.escalation[i].days]))
    if (m.pairs.length) {
      const co = sheet(r.t('co_title'), [24, 24, 8, 60, 34, 34])
      header(co, [r.t('x_entity'), r.t('x_entity'), '#', r.t('x_activities'), r.t('co_how'), r.t('co_meet')])
      for (const x of m.pairs) body(co, [x.a, x.b, x.n, x.acts, x.how, x.meet])
    }
    if (m.checks.length) {
      const mc = sheet(`${r.t('step_model')} - ${r.t('mt_checks')}`, [44, 80])
      header(mc, [r.t('activity') + ' / ' + r.t('x_entity'), r.t('check')])
      for (const c of m.checks) body(mc, [c.subject, c.text])
    }
  }

  const buf = await wb.xlsx.writeBuffer()
  download(buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${r.fileBase} - RACI.xlsx`)
}
