// Reads an existing RACI matrix from an Excel sheet: activities down the side, entities across the top, R/A/C/I in the cells.
import { bi, palette, uid, type Claim, type Entity, type Mark, type Phase, type Project } from './types'

const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s)
const cellRole = /^[RACI](\s*[\/,&+ ]\s*[RACI])*$/i
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const toBi = (s: string) => (hasArabic(s) ? bi('', s) : bi(s, ''))
const decisionMark = /\s*[(\[]\s*(decision|قرار)\s*[)\]]\s*$/i

/** The first sheet of a workbook as rows of trimmed text. */
export async function sheetRows(f: File): Promise<string[][]> {
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await f.arrayBuffer())
  const ws = wb.worksheets[0]
  const rows: string[][] = []
  ws?.eachRow((row) => {
    const cells: string[] = []
    for (let i = 1; i <= ws.columnCount; i++) cells.push(String(row.getCell(i).text ?? '').replace(/\s+/g, ' ').trim())
    rows.push(cells)
  })
  return rows
}

export type RaciImport = { project: Project; entities: number; activities: number; roles: number }

/**
 * Merges a RACI matrix into a project. Entities and activities are matched by name and created when missing.
 * A and R go in as claims, so contested rows still show in the reveal; C and I go in as agreed roles.
 */
export function importRaci(rows: string[][], base: Project): RaciImport {
  const h = rows.findIndex((r) => r.filter(Boolean).length >= 2)
  if (h < 0) throw new Error('no header')
  const head = rows[h]
  const data = rows.slice(h + 1)
  const cols: number[] = []
  for (let j = 1; j < head.length; j++) {
    if (!head[j]) continue
    const vals = data.map((r) => r[j] ?? '').filter(Boolean)
    // A merged phase row repeats its text in every column, so it is left out of the test.
    const real = data.filter((r) => r[j] && r[j] !== r[0]).map((r) => r[j])
    if (vals.length && real.length && real.filter((v) => cellRole.test(v)).length / real.length >= 0.8) cols.push(j)
  }
  if (!cols.length) throw new Error('no role columns')
  const first = cols[0]
  let altCol = -1
  let phaseCol = -1
  let decCol = -1
  for (let j = 1; j < first; j++) {
    if (/phase|stage|المرحلة/i.test(head[j])) phaseCol = j
    else if (/decision|قرار/i.test(head[j])) decCol = j
    else if (altCol < 0) altCol = j
  }

  const entities = [...base.entities]
  const colEntity = new Map<number, string>()
  let nE = 0
  for (const j of cols) {
    const name = head[j]
    let e = entities.find((x) => [x.name.en, x.name.ar, x.short.en, x.short.ar].some((v) => v && norm(v) === norm(name)))
    if (!e) {
      e = { id: uid(), name: toBi(name), short: toBi(name), color: palette[entities.length % palette.length], units: [] } as Entity
      entities.push(e)
      nE++
    }
    colEntity.set(j, e.id)
  }

  const phases: Phase[] = [...base.phases]
  const phaseFor = (name: string) => {
    let ph = phases.find((x) => norm(x.name.en) === norm(name) || x.name.ar === name)
    if (!ph) {
      ph = { id: uid(), name: toBi(name) }
      phases.push(ph)
    }
    return ph
  }
  const activities = [...base.activities]
  const claims: Project['claims'] = { ...base.claims }
  const claimMeta: Project['claimMeta'] = { ...base.claimMeta }
  const resolved: Project['resolved'] = { ...base.resolved }
  const now = Date.now()
  let current: Phase | undefined
  let nA = 0
  let nR = 0
  for (const r of data) {
    const title0 = r[0] ?? ''
    if (!title0) continue
    const marks = cols.map((j) => [j, r[j] ?? ''] as const).filter(([, v]) => cellRole.test(v))
    const others = r.slice(1).filter(Boolean)
    if (!marks.length && others.every((v) => v === title0)) {
      if (phaseCol < 0) current = phaseFor(title0)
      continue
    }
    const decision = decisionMark.test(title0) || (decCol >= 0 && /^(y|yes|true|1|x|نعم|قرار)$/i.test(r[decCol] ?? ''))
    const title = title0.replace(decisionMark, '')
    const alt = altCol >= 0 ? (r[altCol] ?? '').replace(decisionMark, '') : ''
    const t = bi()
    for (const c of [title, alt]) if (c) t[hasArabic(c) ? 'ar' : 'en'] ||= c
    const ph = phaseCol >= 0 && r[phaseCol] ? phaseFor(r[phaseCol]) : current ?? phases[0] ?? phaseFor('Phase 1')
    let act = activities.find((x) => (t.en && norm(x.title.en) === norm(t.en)) || (t.ar && x.title.ar === t.ar))
    if (!act) {
      act = { id: uid(), phase: ph.id, title: t, decision }
      activities.push(act)
      nA++
    }
    const forAct: Record<string, Mark> = { ...(resolved[act.id] ?? {}) }
    for (const j of cols) {
      const eid = colEntity.get(j)!
      const v = (r[j] ?? '').toUpperCase()
      const role = cellRole.test(v) ? (['A', 'R', 'C', 'I'] as const).find((x) => v.includes(x)) : undefined
      const claim: Claim = role === 'A' || role === 'R' ? role : 'N'
      claims[eid] = { ...(claims[eid] ?? {}), [act.id]: claim }
      claimMeta[eid] = { ...(claimMeta[eid] ?? {}), [act.id]: now }
      if (role === 'C' || role === 'I') forAct[eid] = role
      else delete forAct[eid]
      if (role) nR++
    }
    resolved[act.id] = forAct
  }
  if (!nR) throw new Error('no roles')
  return { project: { ...base, entities, phases, activities, claims, claimMeta, resolved }, entities: nE, activities: nA, roles: nR }
}
