import { useShared } from '../room'
import { Comments } from './Collect'
import { NeedsSetup, useI18n, useProject } from '../App'
import { AddActivity } from './AddActivity'
import { focus } from '../assistant/tools'
import { ExportPositions } from './ExportPositions'
import { extentOf, finalRoles, finalStatus, isJoint, isResolved, issues, procOf, statusOf, type Mark } from '../types'
import type { Key } from '../i18n'

const marks: Mark[] = ['R', 'A', 'C', 'I', '-']

export default function Resolve({ next, toSetup }: { next: () => void; toSetup: () => void }) {
  const { t, L, other, date } = useI18n()
  const { project: p, update } = useProject()
  const open = issues(p)
  const agreed = p.activities.filter((a) => statusOf(p, a.id) === 'agreed')
  const firstOpen = open.find((a) => !isResolved(p, a.id)) ?? open[0] ?? agreed[0]
  const [selId, setSelId] = useShared('resolve.sel', firstOpen?.id ?? '')
  if (!p.entities.length || !p.activities.length) return <NeedsSetup toSetup={toSetup} />

  const all = [...open, ...agreed]
  const a = all.find((x) => x.id === selId) ?? all[0]
  focus.activityId = a?.id
  const idx = all.indexOf(a)
  const isIssue = open.includes(a)
  const roles = finalRoles(p, a.id)
  const status = finalStatus(p, a.id)
  const nA = Object.values(roles).filter((r) => r === 'A').length
  const noR = !Object.values(roles).includes('R')
  const joint = isJoint(p, a.id)
  const setJoint = (on: boolean) =>
    update((x) => {
      const j = { ...(x.joint ?? {}) }
      if (on) j[a.id] = true
      else delete j[a.id]
      return { ...x, joint: j }
    })
  const resolved = isResolved(p, a.id)
  const nResolved = open.filter((x) => isResolved(p, x.id)).length
  const phase = p.phases.find((x) => x.id === a.phase)

  const setMark = (entityId: string, m: Mark) =>
    update((x) => {
      const c = x.claims[entityId]?.[a.id]
      const base: Mark = c === 'A' || c === 'R' ? c : '-'
      const forAct = { ...(x.resolved[a.id] ?? {}) }
      // Setting a role back to what the entity claimed removes the override, so the trace still points to the claim.
      if (m === base) delete forAct[entityId]
      else forAct[entityId] = m
      return { ...x, resolved: { ...x.resolved, [a.id]: forAct } }
    })
  const setDone = (on: boolean) =>
    update((x) => {
      const done = { ...x.done }
      if (on) done[a.id] = Date.now()
      else delete done[a.id]
      return { ...x, done }
    })
  const markResolved = () => {
    setDone(true)
    const nextOpen = open.find((x) => x.id !== a.id && !isResolved(p, x.id))
    if (nextOpen) setSelId(nextOpen.id)
  }

  const queueItem = (x: typeof a) => {
    const fs = finalStatus(p, x.id)
    const ok = open.includes(x) ? isResolved(p, x.id) : fs === 'agreed'
    return (
      <li key={x.id}>
        <button className={`queue-item ${x.id === a.id ? 'on' : ''}`} onClick={() => setSelId(x.id)} aria-current={x.id === a.id}>
          <span className={`tick ${ok ? 'ok' : ''}`} aria-hidden="true">{ok ? '✓' : ''}</span>
          <span className="grow">{L(x.title)}</span>
          {!ok && <span className={`status status-${fs === 'agreed' ? 'ready' : fs}`}>{fs === 'agreed' ? t('ready') : t(`st_${fs}` as Key)}</span>}
        </button>
      </li>
    )
  }

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>{t('resolveTitle')}</h1>
          <p className="muted">{t('resolveHelp')}</p>
        </div>
        <div className="row">
          {open.length > 0 && <span className={`status ${nResolved === open.length ? 'status-agreed' : 'status-noA'}`}>{t('resolvedCount').replace('{n}', String(nResolved)).replace('{m}', String(open.length))}</span>}
          {extentOf(p) === 'positions' ? <ExportPositions /> : <button className="btn btn-primary" onClick={next}>{t('toRaci')}</button>}
        </div>
      </div>

      {open.length > 0 && nResolved === open.length && (
        <section className="resolved-card" role="status">
          <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" pathLength={1} /><path d="m20 33 8.5 8.5L45 24" pathLength={1} /></svg>
          <div>
            <h2>{t('resolvedTitle')}</h2>
            <p>{t('resolvedBody')}</p>
          </div>
          {extentOf(p) === 'positions' ? <ExportPositions className="btn btn-white" /> : <button className="btn btn-white" onClick={next}>{t('toRaci')}</button>}
        </section>
      )}

      <div className="resolve-layout">
        <nav className="queue" aria-label={t('queueOpen')}>
          <h3>{t('queueOpen')} <span className="count">{open.length}</span></h3>
          {open.length === 0 ? <p className="muted small">{t('nothingOpen')}</p> : <ul>{open.map(queueItem)}</ul>}
          {agreed.length > 0 && (
            <>
              <h3>{t('queueAgreed')} <span className="count">{agreed.length}</span></h3>
              <ul>{agreed.map(queueItem)}</ul>
            </>
          )}
          <AddActivity after={a} onAdded={setSelId} className="btn btn-quiet live-add" />
        </nav>

        <section className={`focus focus-${resolved ? 'agreed' : status}`}>
          <header>
            <span className="tag">{phase ? L(phase.name) : ''}{procOf(p, a) ? ` › ${L(procOf(p, a)!.name)}` : ''}{a.decision && <i className="decision">{t('decision')}</i>}</span>
            <h2>{L(a.title)}</h2>
            {other(a.title) && <p className="muted">{other(a.title)}</p>}
          </header>

          <div className="role-grid">
            {p.entities.map((e) => {
              const c = p.claims[e.id]?.[a.id]
              const cur: Mark = roles[e.id] ?? '-'
              return (
                <div key={e.id} className="role-row" style={{ ['--c' as string]: e.color }}>
                  <div className="role-who">
                    <b><i className="dot" />{L(e.name)}</b>
                    <span className="muted small">{c === 'A' || c === 'R' ? `${t('claimed')}: ${t(`legend_${c}` as Key)}` : t('claimedNone')}</span>
                  </div>
                  <div className="seg" role="radiogroup" aria-label={L(e.name)}>
                    {marks.map((m) => (
                      <button key={m} role="radio" aria-checked={cur === m} className={`seg-btn seg-${m === '-' ? 'none' : m} ${cur === m ? 'on' : ''}`} onClick={() => setMark(e.id, m)} title={m === '-' ? t('role_none') : t(`legend_${m}` as Key)} aria-label={m === '-' ? t('role_none') : t(`legend_${m}` as Key)}>
                        {m === '-' ? '–' : m}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          <Comments activityId={a.id} />

          <div className="checks" aria-live="polite">
            <p className={nA === 1 || joint ? 'check-ok' : 'check-bad'}>
              {nA === 1 ? t('checkOk') : nA === 0 ? t('checkNoA') : joint ? t('checkJoint').replace('{n}', String(nA)) : t('checkManyA').replace('{n}', String(nA))}
            </p>
            {nA > 1 && (
              <label className="joint-opt">
                <input type="checkbox" checked={joint} onChange={(e) => setJoint(e.target.checked)} />
                <span><b>{t('jointOpt')}</b><small>{t('jointHelp')}</small></span>
              </label>
            )}
            {(nA === 1 || joint) && noR && <p className="check-warn">{t('checkNoR')}</p>}
          </div>

          <label className="note">
            <span>{t('note')}</span>
            <textarea rows={3} dir="auto" value={p.notes[a.id] ?? ''} placeholder={t('notePlaceholder')} onChange={(ev) => update((x) => ({ ...x, notes: { ...x.notes, [a.id]: ev.target.value } }))} />
          </label>

          <footer className="row">
            <button className="btn btn-quiet" disabled={idx <= 0} onClick={() => setSelId(all[idx - 1].id)}>{t('prev')}</button>
            <button className="btn btn-quiet" disabled={idx >= all.length - 1} onClick={() => setSelId(all[idx + 1].id)}>{t('nextItem')}</button>
            <div className="spacer" />
            {isIssue && resolved && <span className="muted small">{t('resolvedOn')}: {date(p.done[a.id], true)}</span>}
            {isIssue && (resolved
              ? <button className="btn btn-quiet" onClick={() => setDone(false)}>{t('reopen')}</button>
              : <button className="btn btn-primary" disabled={nA !== 1 && !joint} onClick={markResolved}>{t('markResolved')}</button>)}
          </footer>
        </section>
      </div>
    </div>
  )
}
