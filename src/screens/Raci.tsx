import { Fragment, useState } from 'react'
import { useShared } from '../room'
import { Ink } from '../ui'
import { NeedsSetup, useI18n, useProject } from '../App'
import { finalRoles, finalStatus, findings, isJoint, procOf, signoffState, sliceOf, type Entity, type Role } from '../types'
import type { Key } from '../i18n'

const roles: Role[] = ['R', 'A', 'C', 'I']
type Tab = 'matrix' | 'checks' | 'signoff'
type Format = 'excel' | 'word' | 'ppt'

export default function Raci({ toSetup }: { toSetup: () => void }) {
  const { t, L, other, date, lang } = useI18n()
  const { project: p, update } = useProject()
  const [tab, setTab] = useShared<Tab>('raci.tab', 'matrix')
  const [slice, setSlice] = useShared('raci.slice', 'all')
  const [sel, setSel] = useShared<{ a: string; e: string } | null>('raci.sel', null)
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!p.entities.length || !p.activities.length) return <NeedsSetup toSetup={toSetup} />

  const cell = (a: string, e: string): { role: Role; from: 'claim' | 'resolved' } | null => {
    const role = finalRoles(p, a)[e]
    return role ? { role, from: p.resolved[a]?.[e] ? 'resolved' : 'claim' } : null
  }
  const noR = (a: string) => !Object.values(finalRoles(p, a)).includes('R')

  const found = findings(p)
  const flagged = p.activities.filter((a) => finalStatus(p, a.id) !== 'agreed').length
  const signed = p.entities.filter((e) => signoffState(p, e.id) === 'confirmed').length
  const selAct = sel && p.activities.find((a) => a.id === sel.a)
  const selEnt = sel && p.entities.find((e) => e.id === sel.e)
  const selCell = sel && cell(sel.a, sel.e)
  const selContested = !!sel && selCell?.role === 'A' && finalStatus(p, sel.a) === 'contested'
  const selWhen = sel && (selCell?.from === 'claim' ? p.claimMeta[sel.e]?.[sel.a] : p.done[sel.a])
  const selNote = sel && p.notes[sel.a]?.trim()
  const [procSel, setProcSel] = useShared('raci.proc', 'all')
  const procs = p.processes ?? []
  const procOn = procs.some((x) => x.id === procSel) ? procSel : 'all'
  const inSlice = (a: string) => (slice === 'all' || !!finalRoles(p, a)[slice]) && (procOn === 'all' || p.activities.find((x) => x.id === a)?.process === procOn)

  const runExport = async (f: Format) => {
    setMenu(false)
    setBusy(true)
    setError('')
    try {
      if (f === 'excel') await (await import('../export/excel')).exportExcel(p, lang)
      if (f === 'word') await (await import('../export/word')).exportWord(p, lang)
      if (f === 'ppt') await (await import('../export/pptx')).exportPptx(p, lang)
    } catch (e) {
      console.error(e)
      setError(t('exportFailed'))
    }
    setBusy(false)
  }

  const counts: Record<Tab, string | null> = { matrix: null, checks: String(found.length), signoff: `${signed}/${p.entities.length}` }

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>{t('raciTitle')}</h1>
          <p className="muted">{t('raciHelp')}</p>
        </div>
        <div className="export">
          <button className="btn btn-primary" onClick={() => setMenu(!menu)} disabled={busy} aria-haspopup="menu" aria-expanded={menu}>{busy ? t('exporting') : t('export')} ▾</button>
          {menu && (
            <div className="menu" role="menu">
              <button role="menuitem" onClick={() => runExport('excel')}>{t('exportExcel')}</button>
              <button role="menuitem" onClick={() => runExport('word')}>{t('exportWord')}</button>
              <button role="menuitem" onClick={() => runExport('ppt')}>{t('exportPpt')}</button>
              <p className="muted small">{t('exportLang')}</p>
            </div>
          )}
          {error && <p className="warn" role="alert">{error}</p>}
        </div>
      </div>

      <div className="tabs" role="tablist">
        {(['matrix', 'checks', 'signoff'] as Tab[]).map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} className={`tab ${tab === x ? 'on' : ''}`} onClick={() => setTab(x)}>
            {t(`tab_${x}` as Key)}
            {counts[x] !== null && <span className={`count ${x === 'checks' && found.length ? 'bad' : ''}`}>{counts[x]}</span>}
            {tab === x && <Ink id="ink-raci" />}
          </button>
        ))}
      </div>

      {tab === 'matrix' && (
        <>
          <div className="raci-meta">
            <div className="legend">
              {roles.map((r) => (
                <span key={r}><i className={`rc rc-${r}`}>{r}</i>{t(`legend_${r}` as Key)}</span>
              ))}
            </div>
            <div className="row">
              {flagged > 0 && <span className="status status-contested">{flagged} {t('rowsFlagged')}</span>}
              <label className="row small">{t('sliceOf')}
                <select value={slice} onChange={(e) => setSlice(e.target.value)}>
                  <option value="all">{t('showAll')}</option>
                  {p.entities.map((e) => <option key={e.id} value={e.id}>{L(e.name)}</option>)}
                </select>
              </label>
              {procs.length > 0 && (
                <label className="row small">{t('process')}
                  <select value={procOn} onChange={(e) => setProcSel(e.target.value)}>
                    <option value="all">{t('showAll')}</option>
                    {p.phases.flatMap((ph) => procs.filter((x) => x.phase === ph.id).map((x) => <option key={x.id} value={x.id}>{L(ph.name)} › {L(x.name)}</option>))}
                  </select>
                </label>
              )}
            </div>
          </div>

          <div className="raci-layout">
            <div className="table-wrap">
              <table className="raci">
                <thead>
                  <tr>
                    <th className="col-act">{t('activity')}</th>
                    {p.entities.map((e) => (
                      <th key={e.id} className={slice === e.id ? 'col-on' : ''} style={{ ['--c' as string]: e.color }}><i className="dot" />{L(e.short) || L(e.name)}</th>
                    ))}
                    <th>{t('check')}</th>
                  </tr>
                </thead>
                <tbody>
                  {p.phases.map((ph) => {
                    const acts = p.activities.filter((a) => a.phase === ph.id && inSlice(a.id))
                    if (!acts.length) return null
                    return (
                      <Fragment key={ph.id}>
                        <tr className="phase-row"><th colSpan={p.entities.length + 2}>{L(ph.name)}</th></tr>
                        {acts.map((a, n) => {
                          const s = finalStatus(p, a.id)
                          const pr = procOf(p, a)
                          return (
                            <Fragment key={a.id}>
                            {pr && pr.id !== acts[n - 1]?.process && <tr className="proc-row"><th colSpan={p.entities.length + 2}>{L(pr.name)}</th></tr>}
                            <tr className={s !== 'agreed' ? 'flag' : ''}>
                              <th className="col-act" scope="row">
                                <b>{L(a.title)}</b>{a.decision && <i className="decision">{t('decision')}</i>}{isJoint(p, a.id) && <i className="decision joint-tag">{t('jointTag')}</i>}
                                {other(a.title) && <small>{other(a.title)}</small>}
                              </th>
                              {p.entities.map((e) => {
                                const c = cell(a.id, e.id)
                                const on = sel?.a === a.id && sel?.e === e.id
                                return (
                                  <td key={e.id} className={slice === e.id ? 'col-on' : ''}>
                                    {c && (
                                      <button className={`rc rc-${c.role} ${on ? 'on' : ''} ${c.role === 'A' && s === 'contested' ? 'clash' : ''}`} onClick={() => setSel(on ? null : { a: a.id, e: e.id })} aria-label={`${L(a.title)}, ${L(e.name)}, ${t(`legend_${c.role}` as Key)}`}>
                                        {c.role}
                                      </button>
                                    )}
                                  </td>
                                )
                              })}
                              <td><span className={`status status-${s === 'agreed' && noR(a.id) ? 'noA' : s}`}>{s === 'agreed' ? (noR(a.id) ? t('st_noR') : isJoint(p, a.id) ? t('st_joint') : t('ok')) : t(`st_${s}` as Key)}</span></td>
                            </tr>
                            </Fragment>
                          )
                        })}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <aside className="trace" aria-live="polite">
              <h3>{t('trace')}</h3>
              {!sel || !selCell || !selAct || !selEnt ? (
                <p className="muted">{t('traceEmpty')}</p>
              ) : (
                <>
                  <p className="trace-head">
                    <i className={`rc rc-${selCell.role}`}>{selCell.role}</i>
                    <span><b>{L(selEnt.name)}</b><br />{L(selAct.title)}</span>
                  </p>
                  <p>{t(selCell.from === 'claim' ? 'traceClaim' : p.mode === 'live' ? 'traceLive' : 'traceResolved')}</p>
                  {selContested && <p className="warn">{t('traceContested')}</p>}
                  <dl>
                    <dt>{t('source')}</dt><dd>{t(selCell.from === 'claim' ? 'step_claim' : p.mode === 'live' ? 'step_live' : 'step_resolve')}</dd>
                    {selWhen && (<><dt>{t('when')}</dt><dd>{date(selWhen, true)}</dd></>)}
                    {selNote && (<><dt>{t('traceNote')}</dt><dd className="note-text">{selNote}</dd></>)}
                  </dl>
                </>
              )}
            </aside>
          </div>
        </>
      )}

      {tab === 'checks' && (
        <section className="panel">
          {found.length === 0 && <p className="check-ok solo">{t('checksOk')}</p>}
          <ul className="findings">
            {found.map((f, i) => {
              const subject = f.kind === 'overloaded' ? L(p.entities.find((e) => e.id === f.entityId)!.name) : L(p.activities.find((a) => a.id === f.activityId)!.title)
              const soft = f.kind === 'joint' || f.kind === 'noR' || f.kind === 'manyC' || f.kind === 'overloaded'
              return (
                <li key={i} className={soft ? 'soft' : 'hard'}>
                  <b>{subject}</b>
                  <span>{t(`f_${f.kind}` as Key).replace('{n}', String(f.n)).replace('{m}', String(p.activities.length))}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {tab === 'signoff' && (
        <>
          <p className="muted signoff-help">{t('signoffHelp')}</p>
          <div className="signoff-grid">
            {p.entities.map((e) => <SignoffCard key={e.id} e={e} onView={() => { setSlice(e.id); setTab('matrix') }} />)}
          </div>
        </>
      )}
    </div>
  )

}

function SignoffCard({ e, onView }: { e: Entity; onView: () => void }) {
  const { t, L, date } = useI18n()
  const { project: p, update } = useProject()
  const st = signoffState(p, e.id)
  const s = p.signoff[e.id]
  const [by, setBy] = useState(s?.by ?? '')
  const [comment, setComment] = useState(s?.comment ?? '')
  const tally = roles.map((r) => ({ r, n: p.activities.filter((a) => finalRoles(p, a.id)[e.id] === r).length }))
  const save = (status: 'confirmed' | 'changes') =>
    update((x) => ({ ...x, signoff: { ...x.signoff, [e.id]: { status, by: by.trim(), comment: comment.trim(), at: Date.now(), slice: sliceOf(x, e.id) } } }))
  const reset = () => update((x) => { const so = { ...x.signoff }; delete so[e.id]; return { ...x, signoff: so } })
  return (
    <article className={`signoff so-${st}`} style={{ ['--c' as string]: e.color }}>
      <header>
        <b><i className="dot" />{L(e.name)}</b>
        <span className={`status so-badge-${st}`}>{t(`so_${st}` as Key)}</span>
      </header>
      <div className="tally">
        {tally.map(({ r, n }) => <span key={r}><i className={`rc rc-${r}`}>{r}</i>{n}</span>)}
        <div className="spacer" />
        <button className="btn btn-quiet" onClick={onView}>{t('viewSlice')}</button>
      </div>
      {s && st !== 'pending' && (
        <p className="small muted">{t(s.status === 'confirmed' ? 'confirmedBy' : 'requestedBy')}: <b>{s.by || '—'}</b>, {date(s.at, true)}{s.comment && <><br />{s.comment}</>}</p>
      )}
      {st !== 'confirmed' && (
        <>
          <input value={by} placeholder={t('byPlaceholder')} aria-label={t('byPlaceholder')} dir="auto" onChange={(ev) => setBy(ev.target.value)} />
          <input value={comment} placeholder={`${t('comment')} (${t('commentPlaceholder')})`} aria-label={t('comment')} dir="auto" onChange={(ev) => setComment(ev.target.value)} />
        </>
      )}
      <footer className="row">
        {st !== 'confirmed' && <button className="btn btn-primary" disabled={!by.trim()} onClick={() => save('confirmed')}>{t('confirm')}</button>}
        {st !== 'confirmed' && st !== 'changes' && <button className="btn btn-quiet" disabled={!by.trim()} onClick={() => save('changes')}>{t('requestChanges')}</button>}
        {st !== 'pending' && <button className="btn btn-quiet" onClick={reset}>{t('reset')}</button>}
      </footer>
    </article>
  )
}
