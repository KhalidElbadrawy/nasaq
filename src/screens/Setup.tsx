import { importRaci, sheetRows } from '../importRaci'
import { useMemo, useState } from 'react'
import { useShared } from '../room'
import { Ink } from '../ui'
import { useI18n, useProject } from '../App'
import { bi, extentOf, palette, uid, type Activity, type Bi, type Entity, type Line, type Phase, type Process, type Project, type Unit } from '../types'
import type { Key } from '../i18n'

type Tab = 'details' | 'structure' | 'phases' | 'activities'
const tabs: Tab[] = ['details', 'structure', 'phases', 'activities']

/**
 * The name of one thing, entered in the interface language: English in the English version, Arabic in the Arabic version.
 * Both are stored. Where one is missing, the other is shown in its place.
 */
export function BiInput({ label, value, onChange, hint }: { label: string; value: Bi; onChange: (v: Bi) => void; hint?: string }) {
  const { lang } = useI18n()
  return (
    <div className="bi" role="group" aria-label={label}>
      <span className="bi-label">{label}{hint && <small> {hint}</small>}</span>
      <input dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} value={value[lang]} aria-label={label} onChange={(e) => onChange({ ...value, [lang]: e.target.value })} />
    </div>
  )
}

function Del({ onClick, label, disabled, title }: { onClick: () => void; label: string; disabled?: boolean; title?: string }) {
  return <button className="icon-btn" onClick={onClick} aria-label={label} title={title ?? label} disabled={disabled}>×</button>
}

const hasArabic = (s: string) => /[؀-ۿ]/.test(s)
const yesNo = (s: string) => /^(y|yes|n|no|true|false|1|0|x|نعم|لا|قرار)$/i.test(s.trim())
const truthy = (s: string) => /^(y|yes|true|1|x|نعم|قرار)$/i.test(s.trim())

/** Reads an activity list from a text file or from the first sheet of an Excel workbook, as tab separated rows. */
async function readSheet(f: File): Promise<string> {
  if (!/\.xlsx$/i.test(f.name)) return f.text()
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await f.arrayBuffer())
  const ws = wb.worksheets[0]
  const rows: string[] = []
  ws?.eachRow((row) => {
    const cells: string[] = []
    for (let i = 1; i <= Math.min(5, Math.max(1, ws.actualColumnCount)); i++) cells.push(String(row.getCell(i).text ?? '').replace(/[\t\r\n]+/g, ' ').trim())
    rows.push(cells.join('\t'))
  })
  return rows.join('\n')
}

type Col = 'phase' | 'process' | 'title' | 'decision'
const headers: [Col, RegExp][] = [
  ['phase', /^(phase|المرحلة)/i],
  ['process', /^(process|العملية|الإجراء)/i],
  ['title', /^(activity|title|english|arabic|النشاط|العنوان)/i],
  ['decision', /^(decision|قرار|القرار)/i],
]

/**
 * Turns pasted Excel rows (tab separated) or CSV text into activities.
 * Columns are phase, process, activity, decision. A header row, when there is one, decides the order instead.
 * Without a header, fewer columns are read as phase, activity, decision, then phase, activity, then activity alone.
 * New phase and process names create new phases and processes.
 */
function parseActivities(text: string, p: Project): { activities: Activity[]; phases: Phase[]; processes: Process[] } {
  const phases = [...p.phases]
  const processes = [...(p.processes ?? [])]
  const out: Activity[] = []
  let rows = text.split(/\r?\n/).map((l) => l.split(l.includes('\t') ? '\t' : ',').map((c) => c.trim().replace(/^"|"$/g, ''))).filter((r) => r.some(Boolean))
  if (!rows.length) return { activities: out, phases, processes }
  let cols: Col[]
  const named = rows[0].map((c) => headers.find(([, re]) => re.test(c))?.[0])
  if (named[0]) {
    cols = named.map((c) => c ?? 'decision')
    rows = rows.slice(1)
  } else {
    const n = Math.max(...rows.map((r) => r.reduce((last, c, i) => (c ? i + 1 : last), 0)))
    const third = rows.map((r) => r[2] ?? '').filter(Boolean)
    // An older sheet: the title in both languages, then phase and decision.
    const twoTitles = n >= 4 && rows.every((r) => !r[0] || !r[1] || hasArabic(r[0]) !== hasArabic(r[1])) && rows.some((r) => r[0] && r[1])
    cols = twoTitles ? ['title', 'title', 'phase', 'decision']
      : n >= 4 ? ['phase', 'process', 'title', 'decision']
      : n === 3 ? (third.length && !third.some(yesNo) ? ['phase', 'process', 'title'] : ['phase', 'title', 'decision'])
      : n === 2 ? ['phase', 'title'] : ['title']
  }
  const named2 = (list: { name: Bi }[], c: string) => list.find((x) => x.name.en.toLowerCase() === c.toLowerCase() || x.name.ar === c)
  for (const r of rows) {
    const get = (k: Col) => cols.map((c, i) => (c === k ? r[i] ?? '' : '')).filter(Boolean)
    const titles = get('title')
    if (!titles.length) continue
    const title = bi()
    for (const c of titles) title[hasArabic(c) ? 'ar' : 'en'] ||= c
    const c3 = get('phase')[0] ?? ''
    let phase = c3 ? (named2(phases, c3) as Phase | undefined) : undefined
    if (!phase && c3) {
      phase = { id: uid(), name: hasArabic(c3) ? bi('', c3) : bi(c3, '') }
      phases.push(phase)
    }
    if (!phase) {
      if (!phases.length) phases.push({ id: uid(), name: bi('Phase 1', 'المرحلة الأولى') })
      phase = phases[0]
    }
    const cp = get('process')[0] ?? ''
    let proc = cp ? (named2(processes.filter((x) => x.phase === phase.id), cp) as Process | undefined) : undefined
    if (!proc && cp) {
      proc = { id: uid(), phase: phase.id, name: hasArabic(cp) ? bi('', cp) : bi(cp, '') }
      processes.push(proc)
    }
    out.push({ id: uid(), phase: phase.id, process: proc?.id, title, decision: truthy(get('decision')[0] ?? '') })
  }
  return { activities: out, phases, processes }
}

export default function Setup({ next }: { next: () => void }) {
  const { t, L } = useI18n()
  const { project: p, update } = useProject()
  const [tab, setTab] = useShared<Tab>('setup.tab', 'details')
  const [paste, setPaste] = useState('')
  const [raciMsg, setRaciMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const parsed = useMemo(() => parseActivities(paste, p), [paste, p])
  const ready = p.entities.length > 0 && p.activities.length > 0

  const setEntity = (id: string, patch: Partial<Entity>) => update((x) => ({ ...x, entities: x.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)) }))
  const setUnits = (id: string, fn: (u: Unit[]) => Unit[]) => update((x) => ({ ...x, entities: x.entities.map((e) => (e.id === id ? { ...e, units: fn(e.units) } : e)) }))
  const setLine = (id: string, patch: Partial<Line>) => update((x) => ({ ...x, lines: x.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }))
  const setPhases = (fn: (ph: Phase[]) => Phase[]) => update((x) => ({ ...x, phases: fn(x.phases) }))
  const setProcesses = (fn: (list: Process[]) => Process[]) => update((x) => ({ ...x, processes: fn(x.processes ?? []) }))
  const procs = p.processes ?? []
  const setActivity = (id: string, patch: Partial<Activity>) => update((x) => ({ ...x, activities: x.activities.map((a) => (a.id === id ? { ...a, ...patch } : a)) }))

  // Every entity, unit and role, labelled with its path, for the line editor.
  const nodes = p.entities.flatMap((e) => [
    { id: e.id, label: L(e.name) || t('entityName') },
    ...e.units.flatMap((u) => [
      { id: u.id, label: `${L(e.short) || L(e.name)} › ${L(u.name) || t('unitName')}` },
      ...u.roles.map((r) => ({ id: r.id, label: `${L(e.short) || L(e.name)} › ${L(u.name)} › ${L(r.name) || t('roleName')}` })),
    ]),
  ])

  const count: Record<Tab, number | null> = { details: null, structure: p.entities.length, phases: p.phases.length, activities: p.activities.length }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('setupTitle')}</h1>
          <p className="muted">{t('setupHelp')}</p>
        </div>
        <button className="btn btn-primary" onClick={next} disabled={!ready} title={ready ? undefined : t('setupIncomplete')}>{t(p.mode === 'live' ? 'lv_open' : 'toClaim')}</button>
      </div>

      <section className="mode-pick" role="radiogroup" aria-label={t('mode_title')}>
        <div className="mode-head"><h2>{t('mode_title')}</h2><p className="muted">{t('mode_help')}</p></div>
        {(['live', 'private'] as const).map((m) => (
          <button key={m} role="radio" aria-checked={(p.mode ?? 'private') === m} className={`mode-card ${(p.mode ?? 'private') === m ? 'on' : ''}`} onClick={() => update((x) => ({ ...x, mode: m }))}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {m === 'live' ? <><rect x="2.5" y="4" width="19" height="12.5" rx="2" /><path d="M8 20.5h8M12 16.5v4" /><circle cx="8" cy="10.2" r="1.6" /><circle cx="12" cy="10.2" r="1.6" /><circle cx="16" cy="10.2" r="1.6" /></> : <><rect x="7" y="2.5" width="10" height="19" rx="2.2" /><path d="M10.5 18.5h3" /><path d="M10 8.5h4M10 11.5h4" /></>}
            </svg>
            <b>{t(`mode_${m}` as Key)}</b>
            <span>{t(`mode_${m}_d` as Key)}</span>
          </button>
        ))}
      </section>

      <section className="mode-pick ext-pick" role="radiogroup" aria-label={t('ext_title')}>
        <div className="mode-head"><h2>{t('ext_title')}</h2><p className="muted">{t('ext_help')}</p></div>
        {(['positions', 'raci', 'model'] as const).map((x, i) => (
          <button key={x} role="radio" aria-checked={extentOf(p) === x} className={`mode-card ${extentOf(p) === x ? 'on' : ''}`} onClick={() => update((y) => ({ ...y, extent: x }))}>
            <span className="ext-bars" aria-hidden="true">{[0, 1, 2].map((n) => <i key={n} className={n <= i ? 'on' : ''} />)}</span>
            <b>{t(`ext_${x}` as Key)}</b>
            <span>{t(`ext_${x}_d` as Key)}</span>
          </button>
        ))}
      </section>

      <div className="tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} className={`tab ${tab === x ? 'on' : ''}`} onClick={() => setTab(x)}>
            {t(`tab_${x}` as Key)}
            {count[x] !== null && <span className="count">{count[x]}</span>}
            {tab === x && <Ink id="ink-setup" />}
          </button>
        ))}
      </div>

      {tab === 'details' && (
        <section className="panel">
          <BiInput label={t('projectName')} value={p.name} onChange={(name) => update((x) => ({ ...x, name }))} />
          <BiInput label={t('client')} value={p.client} onChange={(client) => update((x) => ({ ...x, client }))} />
        </section>
      )}

      {tab === 'structure' && (
        <>
          <section className="panel">
            <h2>{t('entities')}</h2>
            <p className="muted">{t('entitiesHelp')}</p>
            {p.entities.length === 0 && <p className="empty">{t('noEntities')}</p>}
            {p.entities.map((e) => (
              <div key={e.id} className="entity-card" style={{ ['--c' as string]: e.color }}>
                <div className="entity-head">
                  <button className="swatch" aria-label="Colour" title="Colour" onClick={() => setEntity(e.id, { color: palette[(palette.indexOf(e.color) + 1) % palette.length] })} />
                  <div className="grow">
                    <BiInput label={t('entityName')} value={e.name} onChange={(name) => setEntity(e.id, { name })} />
                    <BiInput label={t('shortName')} hint={`(${t('shortHelp')})`} value={e.short} onChange={(short) => setEntity(e.id, { short })} />
                  </div>
                  <Del label={`${t('delete')}: ${L(e.name)}`} onClick={() => update((x) => ({ ...x, entities: x.entities.filter((y) => y.id !== e.id) }))} />
                </div>
                <div className="units">
                  {e.units.map((u) => (
                    <div key={u.id} className="unit">
                      <div className="row">
                        <div className="grow"><BiInput label={t('unitName')} value={u.name} onChange={(name) => setUnits(e.id, (us) => us.map((y) => (y.id === u.id ? { ...y, name } : y)))} /></div>
                        <Del label={`${t('delete')}: ${L(u.name)}`} onClick={() => setUnits(e.id, (us) => us.filter((y) => y.id !== u.id))} />
                      </div>
                      {u.roles.map((r) => (
                        <div key={r.id} className="row role">
                          <div className="grow"><BiInput label={t('roleName')} value={r.name} onChange={(name) => setUnits(e.id, (us) => us.map((y) => (y.id === u.id ? { ...y, roles: y.roles.map((z) => (z.id === r.id ? { ...z, name } : z)) } : y)))} /></div>
                          <Del label={`${t('delete')}: ${L(r.name)}`} onClick={() => setUnits(e.id, (us) => us.map((y) => (y.id === u.id ? { ...y, roles: y.roles.filter((z) => z.id !== r.id) } : y)))} />
                        </div>
                      ))}
                      <button className="btn btn-quiet" onClick={() => setUnits(e.id, (us) => us.map((y) => (y.id === u.id ? { ...y, roles: [...y.roles, { id: uid(), name: bi() }] } : y)))}>+ {t('addRole')}</button>
                    </div>
                  ))}
                  <button className="btn btn-quiet" onClick={() => setUnits(e.id, (us) => [...us, { id: uid(), name: bi(), roles: [] }])}>+ {t('addUnit')}</button>
                </div>
              </div>
            ))}
            <button className="btn btn-primary" onClick={() => update((x) => ({ ...x, entities: [...x.entities, { id: uid(), name: bi(), short: bi(), color: palette[x.entities.length % palette.length], units: [] }] }))}>+ {t('addEntity')}</button>
          </section>

          <section className="panel">
            <h2>{t('lines')}</h2>
            <p className="muted">{t('linesHelp')}</p>
            {p.lines.map((l) => (
              <div key={l.id} className="row line-row">
                <select aria-label="From" value={l.from} onChange={(e) => setLine(l.id, { from: e.target.value })}>{nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select>
                <select aria-label="Type" value={l.type} onChange={(e) => setLine(l.id, { type: e.target.value as Line['type'] })}>
                  <option value="reporting">{t('line_reporting')}</option>
                  <option value="governance">{t('line_governance')}</option>
                </select>
                <select aria-label="To" value={l.to} onChange={(e) => setLine(l.id, { to: e.target.value })}>{nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select>
                <Del label={t('delete')} onClick={() => update((x) => ({ ...x, lines: x.lines.filter((y) => y.id !== l.id) }))} />
              </div>
            ))}
            {nodes.length < 2 ? <p className="empty">{t('needTwoNodes')}</p> : (
              <button className="btn btn-quiet" onClick={() => update((x) => ({ ...x, lines: [...x.lines, { id: uid(), from: nodes[0].id, to: nodes[1].id, type: 'reporting' }] }))}>+ {t('addLine')}</button>
            )}
          </section>
        </>
      )}

      {tab === 'phases' && (
        <section className="panel">
          <p className="muted">{t('phasesHelp')} {t('processesHelp')}</p>
          {p.phases.map((ph, i) => {
            const used = p.activities.some((a) => a.phase === ph.id)
            const move = (d: number) => setPhases((list) => { const c = [...list]; [c[i], c[i + d]] = [c[i + d], c[i]]; return c })
            return (
              <div key={ph.id} className="phase-block">
              <div className="row">
                <span className="step-n">{i + 1}</span>
                <div className="grow"><BiInput label={t('phaseName')} value={ph.name} onChange={(name) => setPhases((list) => list.map((y) => (y.id === ph.id ? { ...y, name } : y)))} /></div>
                <button className="icon-btn" disabled={i === 0} onClick={() => move(-1)} aria-label={t('moveUp')} title={t('moveUp')}>↑</button>
                <button className="icon-btn" disabled={i === p.phases.length - 1} onClick={() => move(1)} aria-label={t('moveDown')} title={t('moveDown')}>↓</button>
                <Del label={`${t('delete')}: ${L(ph.name)}`} disabled={used} title={used ? t('phaseInUse') : undefined} onClick={() => setPhases((list) => list.filter((y) => y.id !== ph.id))} />
              </div>
              <div className="procs">
                {procs.filter((x) => x.phase === ph.id).map((x) => (
                  <div key={x.id} className="row">
                    <div className="grow"><BiInput label={t('processName')} value={x.name} onChange={(name) => setProcesses((list) => list.map((y) => (y.id === x.id ? { ...y, name } : y)))} /></div>
                    <Del label={`${t('delete')}: ${L(x.name)}`} title={t('processDelHint')} onClick={() => setProcesses((list) => list.filter((y) => y.id !== x.id))} />
                  </div>
                ))}
                <button className="btn btn-quiet" onClick={() => setProcesses((list) => [...list, { id: uid(), phase: ph.id, name: bi() }])}>+ {t('addProcess')}</button>
              </div>
              </div>
            )
          })}
          <button className="btn btn-quiet" onClick={() => setPhases((list) => [...list, { id: uid(), name: bi() }])}>+ {t('addPhase')}</button>
        </section>
      )}

      {tab === 'activities' && (
        <>
          <section className="panel">
            <p className="muted">{t('activitiesHelp')}</p>
            {p.activities.length === 0 && <p className="empty">{t('noActivities')}</p>}
            {p.activities.map((a) => (
              <div key={a.id} className="row act-row">
                <select aria-label={t('phase')} value={a.phase} onChange={(e) => setActivity(a.id, { phase: e.target.value })}>
                  {p.phases.map((ph) => <option key={ph.id} value={ph.id}>{L(ph.name) || t('phaseName')}</option>)}
                </select>
                {procs.length > 0 && (
                  <select aria-label={t('process')} value={a.process ?? ''} onChange={(e) => setActivity(a.id, { process: e.target.value || undefined })}>
                    <option value="">{t('noProcess')}</option>
                    {procs.filter((x) => x.phase === a.phase).map((x) => <option key={x.id} value={x.id}>{L(x.name) || t('processName')}</option>)}
                  </select>
                )}
                <div className="grow"><BiInput label={t('activity')} value={a.title} onChange={(title) => setActivity(a.id, { title })} /></div>
                <label className="check"><input type="checkbox" checked={a.decision} onChange={(e) => setActivity(a.id, { decision: e.target.checked })} />{t('decision')}</label>
                <Del label={`${t('delete')}: ${L(a.title)}`} onClick={() => update((x) => ({ ...x, activities: x.activities.filter((y) => y.id !== a.id) }))} />
              </div>
            ))}
            <button className="btn btn-primary" disabled={!p.phases.length} onClick={() => update((x) => ({ ...x, activities: [...x.activities, { id: uid(), phase: x.phases[0].id, title: bi(), decision: false }] }))}>+ {t('addActivity')}</button>
          </section>

          <section className="panel">
            <h2>{t('raciImport')}</h2>
            <p className="muted">{t('raciImportHelp')}</p>
            <div className="row">
              <label className="btn btn-primary file-btn">
                {t('raciChoose')}
                <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    const r = importRaci(await sheetRows(f), p)
                    update(() => r.project)
                    setRaciMsg({ ok: true, text: t('raciDone').replace('{e}', String(r.entities)).replace('{a}', String(r.activities)).replace('{r}', String(r.roles)) })
                  } catch {
                    setRaciMsg({ ok: false, text: t('raciBad') })
                  }
                }} />
              </label>
            </div>
            {raciMsg && <ul className="merge-msgs" role="status"><li className={raciMsg.ok ? 'ok' : 'bad'}>{raciMsg.text}</li></ul>}
          </section>

          <section className="panel">
            <h2>{t('paste')}</h2>
            <p className="muted">{t('pasteHelp')}</p>
            <textarea rows={6} dir="auto" value={paste} placeholder={t('pastePlaceholder')} aria-label={t('paste')} onChange={(e) => setPaste(e.target.value)} />
            <div className="row">
              <button className="btn btn-primary" disabled={!parsed.activities.length} onClick={() => { update((x) => ({ ...x, phases: parsed.phases, processes: parsed.processes, activities: [...x.activities, ...parsed.activities] })); setPaste('') }}>
                {parsed.activities.length ? t('importN').replace('{n}', String(parsed.activities.length)) : t('nothingToImport')}
              </button>
              <label className="btn btn-quiet file-btn">
                {t('chooseFile')}
                <input type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPaste(await readSheet(f).catch(() => '')) }} />
              </label>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
