import type { Lang, Project } from '../types'
import { buildReport, colors, download, roleStyle } from './report'

export async function exportWord(p: Project, lang: Lang) {
  const D = await import('docx')
  const r = buildReport(p, lang)
  const rtl = r.rtl
  const font = 'Arial'

  type RunOpts = { bold?: boolean; size?: number; color?: string; italics?: boolean }
  const run = (text: string, o: RunOpts = {}) => new D.TextRun({ text, font, rightToLeft: rtl, bold: o.bold, italics: o.italics, size: (o.size ?? 10) * 2, color: o.color })
  const para = (text: string, o: RunOpts & { center?: boolean; after?: number; before?: number; keepNext?: boolean } = {}) =>
    new D.Paragraph({
      bidirectional: rtl,
      keepNext: o.keepNext,
      alignment: o.center ? D.AlignmentType.CENTER : D.AlignmentType.START,
      spacing: { after: o.after ?? 80, before: o.before ?? 0 },
      children: [run(text, o)],
    })
  const heading = (text: string) => para(text, { bold: true, size: 15, color: colors.blue, before: 320, after: 120, keepNext: true })

  const edge = { style: D.BorderStyle.SINGLE, size: 4, color: colors.line }
  const borders = { top: edge, bottom: edge, left: edge, right: edge }
  const cell = (text: string, o: RunOpts & { fill?: string; center?: boolean; span?: number; width?: number } = {}) =>
    new D.TableCell({
      borders,
      columnSpan: o.span,
      width: o.width ? { size: o.width, type: D.WidthType.PERCENTAGE } : undefined,
      verticalAlign: D.VerticalAlign.CENTER,
      shading: o.fill ? { type: D.ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
      margins: { top: 60, bottom: 60, left: 90, right: 90 },
      children: [para(text, { ...o, after: 0 })],
    })
  const table = (rows: InstanceType<typeof D.TableRow>[]) => new D.Table({ visuallyRightToLeft: rtl, width: { size: 100, type: D.WidthType.PERCENTAGE }, rows })
  const headRow = (labels: string[], widths?: number[]) =>
    new D.TableRow({ tableHeader: true, children: labels.map((l, i) => cell(l, { bold: true, color: colors.white, fill: colors.dark, center: i > 0 && !widths, width: widths?.[i] })) })

  const children: (InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>)[] = []

  // Title block
  children.push(para(r.title, { bold: true, size: 26, color: colors.blue, after: 60 }))
  children.push(para(r.t('x_title'), { size: 14, color: colors.muted, after: 160 }))
  if (r.client) children.push(para(`${r.t('x_client')}: ${r.client}`))
  children.push(para(`${r.t('x_date')}: ${r.date}`))
  if (r.draft) children.push(para(r.t('x_draft'), { bold: true, color: colors.bad, before: 120 }))

  if (r.summary) {
    children.push(heading(r.t('x_execSummary')))
    for (const x of r.summary.split(/\n{2,}/)) children.push(para(x.replace(/\n/g, ' '), { size: 11, after: 140 }))
  }

  // Summary
  children.push(heading(r.t('x_summary')))
  children.push(table([
    headRow([r.t('x_activities'), r.t('ok'), r.t('x_resolvedItems'), r.t('x_openItems'), r.t('tab_signoff')]),
    new D.TableRow({
      children: [
        String(r.counts.total), String(r.counts.complete), String(r.counts.resolved), String(r.counts.open),
        r.t('signedCount').replace('{n}', String(r.counts.signed)).replace('{m}', String(r.entities.length)),
      ].map((v) => cell(v, { bold: true, size: 13, center: true })),
    }),
  ]))

  // RACI matrix
  children.push(heading(r.t('step_raci')))
  const actW = 30
  const stW = 12
  const entW = (100 - actW - stW) / Math.max(1, r.entities.length)
  const raciRows = [
    new D.TableRow({
      tableHeader: true,
      children: [
        cell(r.t('activity'), { bold: true, color: colors.white, fill: colors.dark, width: actW }),
        ...r.entities.map((e) => cell(e.short, { bold: true, color: colors.white, fill: colors.dark, center: true, width: entW, size: 9 })),
        cell(r.t('check'), { bold: true, color: colors.white, fill: colors.dark, center: true, width: stW }),
      ],
    }),
  ]
  for (const ph of r.phases) {
    raciRows.push(new D.TableRow({ children: [cell(ph.name, { bold: true, color: colors.blue, fill: colors.phase, span: r.entities.length + 2 })] }))
    for (const [n, a] of ph.rows.entries()) {
      if (a.process && a.process !== ph.rows[n - 1]?.process) raciRows.push(new D.TableRow({ children: [cell(a.process, { bold: true, color: colors.muted, span: r.entities.length + 2 })] }))
      raciRows.push(new D.TableRow({
        cantSplit: true,
        children: [
          cell(a.decision ? `${a.title} (${r.t('decision')})` : a.title, { bold: true }),
          ...r.entities.map((e) => {
            const role = a.roles[e.id]
            return role ? cell(role, { bold: true, size: 11, center: true, fill: roleStyle[role].fill, color: roleStyle[role].color }) : cell('')
          }),
          cell(a.statusLabel, {
            bold: true, size: 9, center: true,
            fill: a.status === 'agreed' ? colors.okBg : a.status === 'noR' ? colors.warnBg : colors.badBg,
            color: a.status === 'agreed' ? colors.ok : a.status === 'noR' ? colors.warn : colors.bad,
          }),
        ],
      }))
    }
  }
  children.push(table(raciRows))
  children.push(para(r.t('x_legend'), { italics: true, color: colors.muted, size: 9, before: 100 }))

  // Resolution record
  children.push(heading(r.t('x_log')))
  children.push(para(r.t('x_logHelp'), { color: colors.muted, after: 120 }))
  if (!r.log.length) children.push(para(r.t('nothingOpen')))
  else {
    children.push(table([
      headRow([r.t('activity'), r.t('x_claims'), r.t('x_decision'), r.t('x_reason'), r.t('x_status')], [20, 24, 24, 22, 10]),
      ...r.log.map((l) => new D.TableRow({
        cantSplit: true,
        children: [
          cell(l.title, { bold: true }),
          cell(`${l.claimStatus}. ${l.claims}`),
          cell(l.decision),
          cell(l.note),
          cell(l.statusLabel, { bold: true, size: 9, fill: l.resolved ? colors.okBg : colors.badBg, color: l.resolved ? colors.ok : colors.bad }),
        ],
      })),
    ]))
  }

  // Checks
  children.push(heading(r.t('tab_checks')))
  if (!r.checks.length) children.push(para(r.t('checksOk')))
  else {
    children.push(table([
      headRow([`${r.t('activity')} / ${r.t('x_entity')}`, r.t('check')], [35, 65]),
      ...r.checks.map((c) => new D.TableRow({ children: [cell(c.subject, { bold: true }), cell(c.text)] })),
    ]))
  }

  // Sign-off
  children.push(heading(r.t('tab_signoff')))
  children.push(table([
    headRow([r.t('x_entity'), r.t('x_status'), r.t('x_by'), r.t('when'), r.t('comment')], [26, 20, 20, 14, 20]),
    ...r.signoff.map((s) => new D.TableRow({
      children: [
        cell(s.entity, { bold: true }),
        cell(s.status, { bold: true, fill: s.state === 'confirmed' ? colors.okBg : s.state === 'pending' ? colors.none : colors.warnBg, color: s.state === 'confirmed' ? colors.ok : s.state === 'pending' ? '4A5568' : colors.warn }),
        cell(s.by), cell(s.when), cell(s.comment),
      ],
    })),
  ]))

  const doc = new D.Document({
    creator: 'Nasaq',
    title: r.title,
    styles: { default: { document: { run: { font, size: 20 } } } },
    sections: [{
      properties: { page: { size: { orientation: D.PageOrientation.LANDSCAPE }, margin: { top: 900, bottom: 900, left: 900, right: 900 } } },
      children,
    }],
  })
  download(await D.Packer.toBlob(doc), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', `${r.fileBase} - RACI.docx`)
}
