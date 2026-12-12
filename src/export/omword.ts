import type { Lang, Project } from '../types'
import { buildModel } from './om'
import { colors, download } from './report'

export async function exportModelWord(p: Project, lang: Lang) {
  const D = await import('docx')
  const r = buildModel(p, lang)
  const rtl = r.rtl
  const t = r.t
  const font = 'Arial'

  type RunOpts = { bold?: boolean; size?: number; color?: string; italics?: boolean }
  const run = (text: string, o: RunOpts = {}, brk = false) => new D.TextRun({ text, font, rightToLeft: rtl, bold: o.bold, italics: o.italics, size: (o.size ?? 10) * 2, color: o.color, break: brk ? 1 : undefined })
  const para = (text: string, o: RunOpts & { center?: boolean; after?: number; before?: number; keepNext?: boolean } = {}) =>
    new D.Paragraph({
      bidirectional: rtl,
      keepNext: o.keepNext,
      alignment: o.center ? D.AlignmentType.CENTER : D.AlignmentType.START,
      spacing: { after: o.after ?? 80, before: o.before ?? 0 },
      // Line breaks inside a cell become separate runs.
      children: text.split('\n').map((line, i) => run(line, o, i > 0)),
    })
  const heading = (text: string) => para(text, { bold: true, size: 15, color: colors.blue, before: 320, after: 120, keepNext: true })

  const edge = { style: D.BorderStyle.SINGLE, size: 4, color: colors.line }
  const borders = { top: edge, bottom: edge, left: edge, right: edge }
  const cell = (text: string, o: RunOpts & { fill?: string; center?: boolean; width?: number } = {}) =>
    new D.TableCell({
      borders,
      width: o.width ? { size: o.width, type: D.WidthType.PERCENTAGE } : undefined,
      verticalAlign: D.VerticalAlign.CENTER,
      shading: o.fill ? { type: D.ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
      margins: { top: 60, bottom: 60, left: 90, right: 90 },
      children: [para(text, { ...o, after: 0 })],
    })
  const row = (cells: InstanceType<typeof D.TableCell>[]) => new D.TableRow({ cantSplit: true, children: cells })
  const table = (rows: InstanceType<typeof D.TableRow>[]) => new D.Table({ visuallyRightToLeft: rtl, width: { size: 100, type: D.WidthType.PERCENTAGE }, rows })
  const headRow = (labels: string[], widths: number[]) =>
    new D.TableRow({ tableHeader: true, children: labels.map((l, i) => cell(l, { bold: true, color: colors.white, fill: colors.dark, width: widths[i] })) })
  const dash = (s: string) => s || '-'

  const children: (InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>)[] = []

  // Title block
  children.push(para(r.title, { bold: true, size: 26, color: colors.blue, after: 60 }))
  children.push(para(t('m_title'), { size: 14, color: colors.muted, after: 160 }))
  if (r.client) children.push(para(`${t('x_client')}: ${r.client}`))
  children.push(para(`${t('x_date')}: ${r.date}`))
  if (r.draft) children.push(para(t('mx_draft'), { bold: true, color: colors.bad, before: 120 }))

  // Summary
  children.push(heading(t('x_summary')))
  children.push(table([
    headRow([t('m_entities'), t('mt_decisions'), t('m_forums'), t('mc_escalation'), t('mc_open')], [20, 20, 20, 20, 20]),
    row([r.entities.length, r.decisions.length, r.forums.length, r.escalation.length, r.checks.length].map((n) => cell(String(n), { bold: true, size: 14, center: true }))),
  ]))

  // Structure
  children.push(heading(t('mt_structure')))
  children.push(table([
    headRow([t('x_entity'), t('mx_units'), t('mx_lines'), t('m_sitsOn'), 'A', 'R'], [22, 28, 22, 18, 5, 5]),
    ...r.entities.map((e) =>
      row([
        cell(e.name, { bold: true }),
        cell(dash(e.units.map((u) => (u.roles.length ? `${u.name} (${u.roles.join(r.sep)})` : u.name)).join('\n'))),
        cell(dash(e.lines.join('\n'))),
        cell(dash(e.seats.join('\n'))),
        cell(String(e.nA), { bold: true, center: true }),
        cell(String(e.nR), { bold: true, center: true }),
      ]),
    ),
  ]))

  // Decision rights
  children.push(heading(t('mt_rights')))
  children.push(para(t('m_rightsHelp'), { color: colors.muted, size: 9, keepNext: true }))
  children.push(table([
    headRow([t('mx_decision'), t('m_decides'), t('m_where'), t('m_performs'), t('legend_C'), t('legend_I'), t('m_ifStuck')], [22, 14, 15, 13, 12, 11, 13]),
    ...r.decisions.map((d) =>
      row([
        cell(d.title, { bold: true }),
        d.decides ? cell(d.heldBy ? `${d.decides}\n${d.heldBy}` : d.decides, { bold: true, fill: 'E4EAFF', color: colors.blue }) : cell(t('m_noAccountable'), { bold: true, fill: colors.warnBg, color: colors.warn }),
        d.where ? cell(d.where) : cell(t('m_notPlaced'), { bold: true, fill: colors.badBg, color: colors.bad }),
        cell(dash(d.performs)), cell(dash(d.consulted)), cell(dash(d.informed)), cell(dash(d.stuck)),
      ]),
    ),
  ]))

  // Forums
  children.push(heading(t('mc_forums')))
  if (!r.forums.length) children.push(para(t('mf_noForums'), { color: colors.bad }))
  else {
    children.push(table([
      headRow([t('mx_forum'), t('m_purpose'), t('m_cadence'), t('m_chair'), t('m_members'), t('mt_decisions'), t('m_escalatesTo')], [16, 22, 10, 10, 15, 17, 10]),
      ...r.forums.map((f) => row([cell(f.name, { bold: true }), cell(dash(f.purpose)), cell(f.cadence), cell(dash(f.chair), { bold: true }), cell(dash(f.members)), cell(dash(f.decisions.join('\n'))), cell(dash(f.escalatesTo))])),
    ]))
  }

  // Escalation
  children.push(heading(t('mc_escalation')))
  children.push(para(t('m_escHelp'), { color: colors.muted, size: 9, keepNext: true }))
  if (!r.escalation.length) children.push(para(t('mf_e_none'), { color: colors.bad }))
  else {
    children.push(table([
      headRow(['#', t('m_levelName'), t('m_owner'), t('m_days')], [6, 38, 36, 20]),
      ...r.escalation.map((l) => row([cell(String(l.n), { bold: true, center: true }), cell(l.name, { bold: true }), cell(dash(l.owner)), cell(l.days)])),
    ]))
  }
  if (r.routes.length) {
    children.push(para(t('m_forumRoutes'), { bold: true, before: 160, color: colors.cobalt }))
    for (const x of r.routes) children.push(para(`${x.from} ${rtl ? '←' : '→'} ${x.to}`))
  }

  // Interactions
  children.push(heading(t('mt_interactions')))
  if (!r.pairs.length) children.push(para(t('m_noInteractions'), { color: colors.muted }))
  else {
    children.push(table([
      headRow([t('x_entity'), t('x_entity'), '#', t('x_activities'), t('co_how'), t('co_meet')], [13, 13, 5, 33, 18, 18]),
      ...r.pairs.map((x) => row([cell(x.a, { bold: true }), cell(x.b, { bold: true }), cell(String(x.n), { bold: true, center: true }), cell(x.acts, { size: 9 }), cell(x.how, { size: 9 }), cell(x.meet, { size: 9 })])),
    ]))
  }

  // Open points
  children.push(heading(t('mc_open')))
  if (!r.checks.length) children.push(para(t('m_checksOk'), { bold: true, color: colors.ok }))
  else {
    children.push(table([
      headRow([t('mx_subject'), t('mx_finding')], [34, 66]),
      ...r.checks.map((x) => row([cell(x.subject, { bold: true }), cell(x.text, { fill: x.hard ? colors.badBg : colors.warnBg, color: x.hard ? colors.bad : colors.warn })])),
    ]))
  }

  const doc = new D.Document({
    creator: 'Nasaq',
    title: `${r.title} - ${t('m_title')}`,
    styles: { default: { document: { run: { font, size: 20 } } } },
    sections: [{
      properties: { page: { size: { orientation: D.PageOrientation.LANDSCAPE }, margin: { top: 900, bottom: 900, left: 900, right: 900 } } },
      children,
    }],
  })
  download(await D.Packer.toBlob(doc), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', `${r.fileBase} - ${t('m_title')}.docx`)
}
