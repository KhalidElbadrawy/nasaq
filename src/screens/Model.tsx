import { useState } from 'react'
import { useShared } from '../room'
import { Ink, CountUp } from '../ui'
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { NeedsSetup, useI18n, useProject } from '../App'
import { BiInput } from './Setup'
import { bi, finalRoles, uid, type Activity, type Cadence, type Entity, type Forum } from '../types'
import { OWN, accountableOf, accountablesOf, collaboration, decisionsOf, holderOf, withHolder, findingText, interactions, modelFindings, nameOf, nextStep, nodesOf, withRole, type ModelFinding } from '../model'
import type { Key } from '../i18n'

type Tab = 'forums' | 'decisions' | 'escalation' | 'rights' | 'interactions' | 'structure' | 'checks' | 'canvas'
const tabs: Tab[] = ['forums', 'decisions', 'escalation', 'rights', 'interactions', 'structure', 'checks', 'canvas']
const cadences: Cadence[] = ['weekly', 'biweekly', 'monthly', 'quarterly', 'adhoc']

export default function Model({ toSetup }: { toSetup: () => void }) {
  const { t, lang } = useI18n()
  const { project: p } = useProject()
  const [tab, setTab] = useShared<Tab>('model.tab', 'forums')
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!p.entities.length || !p.activities.length) return <NeedsSetup toSetup={toSetup} />

  const found = modelFindings(p)
  const unplaced = decisionsOf(p).filter((a) => !p.placement[a.id]).length
  const counts: Partial<Record<Tab, number>> = { forums: p.forums.length, decisions: unplaced, escalation: p.escalation.length, checks: found.length }

  const runExport = async (f: 'ppt' | 'word') => {
    setMenu(false)
    setBusy(true)
    setError('')
    try {
      if (f === 'ppt') await (await import('../export/ompptx')).exportModelPptx(p, lang)
      if (f === 'word') await (await import('../export/omword')).exportModelWord(p, lang)
    } catch (e) {
      console.error(e)
      setError(t('exportFailed'))
    }
    setBusy(false)
  }

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>{t('m_title')}</h1>
          <p className="muted">{t('m_help')}</p>
        </div>
        <div className="export">
          <button className="btn btn-primary" onClick={() => setMenu(!menu)} disabled={busy} aria-haspopup="menu" aria-expanded={menu}>{busy ? t('exporting') : t('export')} ▾</button>
          {menu && (
            <div className="menu" role="menu">
              <button role="menuitem" onClick={() => runExport('ppt')}>{t('m_exportPpt')}</button>
              <button role="menuitem" onClick={() => runExport('word')}>{t('m_exportWord')}</button>
              <p className="muted small">{t('exportLang')}</p>
            </div>
          )}
          {error && <p className="warn" role="alert">{error}</p>}
        </div>
      </div>

      <div className="tabs tabs-wrap" role="tablist">
        {tabs.map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} className={`tab ${tab === x ? 'on' : ''}`} onClick={() => setTab(x)}>
            {t(`mt_${x}` as Key)}
            {counts[x] !== undefined && <span className={`count ${(x === 'checks' || x === 'decisions') && counts[x] ? 'bad' : ''}`}>{counts[x]}</span>}
            {tab === x && <Ink id="ink-model" />}
          </button>
        ))}
      </div>

      {tab === 'forums' && <ForumsTab />}
      {tab === 'decisions' && <DecisionsTab toForums={() => setTab('forums')} />}
      {tab === 'escalation' && <EscalationTab />}
      {tab === 'rights' && <RightsTab />}
      {tab === 'interactions' && <InteractionsTab />}
      {tab === 'structure' && <StructureTab />}
      {tab === 'checks' && <ChecksTab found={found} />}
      {tab === 'canvas' && <CanvasTab found={found} />}
    </div>
  )
}

function EntityChip({ e, note }: { e: Entity; note?: string }) {
  const { L } = useI18n()
  return <span className="echip" style={{ ['--c' as string]: e.color }}><i className="dot" />{L(e.short) || L(e.name)}{note && <small>{note}</small>}</span>
}

/* ---------- Forums ---------- */

function ForumsTab() {
  const { t, L } = useI18n()
  const { project: p, update } = useProject()
  const set = (id: string, patch: Partial<Forum>) => update((x) => ({ ...x, forums: x.forums.map((f) => (f.id === id ? { ...f, ...patch } : f)) }))
  const add = () => update((x) => ({ ...x, forums: [...x.forums, { id: uid(), name: bi(), purpose: bi(), cadence: 'monthly', chair: '', members: [], escalatesTo: '' }] }))
  const del = (id: string) => update((x) => ({ ...x, forums: x.forums.filter((f) => f.id !== id) }))
  const toggle = (f: Forum, e: string) => {
    const members = f.members.includes(e) ? f.members.filter((m) => m !== e) : [...f.members, e]
    set(f.id, { members, chair: members.includes(f.chair) ? f.chair : '' })
  }
  return (
    <>
      <p className="muted tab-help">{t('m_forumsHelp')}</p>
      {p.forums.length === 0 && <div className="blank"><p>{t('m_noForums')}</p></div>}
      <div className="forum-grid">
        {p.forums.map((f) => (
          <article key={f.id} className="forum-card">
            <header className="row">
              <h3 className="grow">{L(f.name) || t('m_newForum')}</h3>
              <span className="count">{t('m_nDecisions').replace('{n}', String(Object.values(p.placement).filter((v) => v === f.id).length))}</span>
              <button className="icon-btn" aria-label={`${t('delete')}: ${L(f.name)}`} title={t('delete')} onClick={() => del(f.id)}>×</button>
            </header>
            <BiInput kind="forum" label={t('m_forumName')} value={f.name} onChange={(name) => set(f.id, { name })} />
            <BiInput kind="purpose" label={t('m_purpose')} value={f.purpose} onChange={(purpose) => set(f.id, { purpose })} />
            <div className="field-row">
              <label>{t('m_cadence')}
                <select value={f.cadence} onChange={(e) => set(f.id, { cadence: e.target.value as Cadence })}>
                  {cadences.map((c) => <option key={c} value={c}>{t(`cad_${c}` as Key)}</option>)}
                </select>
              </label>
              <label>{t('m_chair')}
                <select value={f.chair} onChange={(e) => set(f.id, { chair: e.target.value, members: e.target.value && !f.members.includes(e.target.value) ? [...f.members, e.target.value] : f.members })}>
                  <option value="">{t('m_none')}</option>
                  {p.entities.map((e) => <option key={e.id} value={e.id}>{L(e.name)}</option>)}
                </select>
              </label>
              <label>{t('m_escalatesTo')}
                <select value={f.escalatesTo} onChange={(e) => set(f.id, { escalatesTo: e.target.value })}>
                  <option value="">{t('m_none')}</option>
                  {p.forums.filter((o) => o.id !== f.id).map((o) => <option key={o.id} value={o.id}>{L(o.name) || t('m_newForum')}</option>)}
                </select>
              </label>
            </div>
            <div role="group" aria-label={t('m_members')}>
              <span className="bi-label">{t('m_members')}</span>
              <div className="member-row">
                {p.entities.map((e) => (
                  <button key={e.id} className={`member ${f.members.includes(e.id) ? 'on' : ''}`} style={{ ['--c' as string]: e.color }} aria-pressed={f.members.includes(e.id)} onClick={() => toggle(f, e.id)}>
                    <i className="dot" />{L(e.short) || L(e.name)}{f.chair === e.id && <small>{t('m_chairs')}</small>}
                  </button>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
      <button className="btn btn-primary" onClick={add}>{t('m_addForum')}</button>
    </>
  )
}

/* ---------- Decisions round ---------- */

function DecisionFace({ a, forumId, lifted }: { a: Activity; forumId?: string; lifted?: boolean }) {
  const { t, L, other } = useI18n()
  const { project: p } = useProject()
  const acc = p.entities.find((e) => e.id === accountableOf(p, a.id))
  const f = p.forums.find((x) => x.id === forumId)
  const outsider = !!f && !!acc && !f.members.includes(acc.id)
  return (
    <div className={`card ${lifted ? 'lifted' : ''}`}>
      <b>{L(a.title) || ' '}</b>
      {other(a.title) && <small>{other(a.title)}</small>}
      <div className="card-foot">
        {acc ? <EntityChip e={acc} note="A" /> : <span className="status status-noA">{t('m_noAccountable')}</span>}
        {outsider && <span className="status status-contested">{t('m_notMember')}</span>}
      </div>
    </div>
  )
}

function DecisionCard({ a, forumId, onPlace }: { a: Activity; forumId?: string; onPlace?: (to: string) => void }) {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: a.id })
  return (
    <div ref={setNodeRef} className={`card-wrap ${isDragging ? 'ghost' : ''}`} {...listeners} {...attributes}>
      <DecisionFace a={a} forumId={forumId} />
      {onPlace && (
        <select className="place" value="" aria-label={`${t('m_placeIn')}: ${L(a.title)}`} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => e.target.value && onPlace(e.target.value)}>
          <option value="">{t('m_placeIn')}…</option>
          {p.forums.map((f) => <option key={f.id} value={f.id}>{L(f.name) || t('m_newForum')}</option>)}
          <option value={OWN}>{t('m_own')}</option>
        </select>
      )}
    </div>
  )
}

function DropLane({ id, title, hint, items, className }: { id: string; title: string; hint: string; items: Activity[]; className: string }) {
  const { t } = useI18n()
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <section ref={setNodeRef} className={`lane ${className} ${isOver ? 'over' : ''}`}>
      <header>
        <h3>{title} <span className="count">{items.length}</span></h3>
        <p>{hint}</p>
      </header>
      <div className="lane-body">
        {items.map((a) => <DecisionCard key={a.id} a={a} forumId={id} />)}
        {items.length === 0 && <div className="empty">{t('dropHere')}</div>}
      </div>
    </section>
  )
}

function DecisionDeck({ items, onPlace }: { items: Activity[]; onPlace: (id: string, to: string) => void }) {
  const { t } = useI18n()
  const { setNodeRef, isOver } = useDroppable({ id: 'deck' })
  return (
    <section ref={setNodeRef} className={`deck ${isOver ? 'over' : ''}`}>
      <header><h3>{t('m_decDeck')} <span className="count">{items.length}</span></h3></header>
      <div className="deck-body">
        {items.map((a) => <DecisionCard key={a.id} a={a} onPlace={(to) => onPlace(a.id, to)} />)}
        {items.length === 0 && <div className="empty done">{t('m_decDeckEmpty')}</div>}
      </div>
    </section>
  )
}

function DecisionsTab({ toForums }: { toForums: () => void }) {
  const { t, L } = useI18n()
  const { project: p, update } = useProject()
  const [dragId, setDragId] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const decisions = decisionsOf(p)
  const place = (id: string, to: string) =>
    update((x) => {
      const placement = { ...x.placement }
      if (to === 'deck') delete placement[id]
      else placement[id] = to
      return { ...x, placement }
    })
  if (!p.forums.length) {
    return (
      <div className="blank">
        <p>{t('m_needForums')}</p>
        <button className="btn btn-primary" onClick={toForums}>{t('m_goForums')}</button>
      </div>
    )
  }
  const dragged = decisions.find((a) => a.id === dragId)
  return (
    <>
      <p className="muted tab-help">{t('m_decHelp')}</p>
      {!p.activities.some((a) => a.decision) && <p className="notice">{t('m_allActs')}</p>}
      <DndContext
        sensors={sensors}
        onDragStart={(e) => setDragId(String(e.active.id))}
        onDragCancel={() => setDragId(null)}
        onDragEnd={(e) => {
          setDragId(null)
          if (e.over) place(String(e.active.id), String(e.over.id))
        }}
      >
        <div className="board" style={{ ['--c' as string]: 'var(--cobalt)' }}>
          <DecisionDeck items={decisions.filter((a) => !p.placement[a.id])} onPlace={place} />
          <div className="lanes forum-lanes">
            {p.forums.map((f) => (
              <DropLane key={f.id} id={f.id} className="lane-forum" title={L(f.name) || t('m_newForum')} hint={`${t(`cad_${f.cadence}` as Key)} · ${t('m_nMembers').replace('{n}', String(f.members.length))}`} items={decisions.filter((a) => p.placement[a.id] === f.id)} />
            ))}
            <DropLane id={OWN} className="lane-N" title={t('m_own')} hint={t('m_ownHint')} items={decisions.filter((a) => p.placement[a.id] === OWN)} />
          </div>
        </div>
        <DragOverlay dropAnimation={{ duration: 160, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
          {dragged ? <DecisionFace a={dragged} lifted /> : null}
        </DragOverlay>
      </DndContext>
    </>
  )
}

/* ---------- Escalation ---------- */

function EscalationTab() {
  const { t, L } = useI18n()
  const { project: p, update } = useProject()
  const setLevels = (fn: (l: typeof p.escalation) => typeof p.escalation) => update((x) => ({ ...x, escalation: fn(x.escalation) }))
  const move = (i: number, d: number) =>
    setLevels((l) => {
      const out = [...l]
      const [it] = out.splice(i, 1)
      out.splice(i + d, 0, it)
      return out
    })
  const routes = p.forums.filter((f) => f.escalatesTo)
  return (
    <>
      <p className="muted tab-help">{t('m_escHelp')}</p>
      <section className="panel">
        {p.escalation.length === 0 && <p className="muted">{t('m_noLevels')}</p>}
        <ol className="ladder">
          {p.escalation.map((l, i) => (
            <li key={l.id} className="rung">
              <span className="rung-n">{i + 1}</span>
              <BiInput kind="level" label={t('m_levelName')} value={l.name} onChange={(name) => setLevels((ls) => ls.map((x) => (x.id === l.id ? { ...x, name } : x)))} />
              <label>{t('m_owner')}
                <select value={l.owner} onChange={(e) => setLevels((ls) => ls.map((x) => (x.id === l.id ? { ...x, owner: e.target.value } : x)))}>
                  <option value="">{t('m_none')}</option>
                  <optgroup label={t('m_entities')}>{p.entities.map((e) => <option key={e.id} value={e.id}>{L(e.name)}</option>)}</optgroup>
                  {p.forums.length > 0 && <optgroup label={t('m_forums')}>{p.forums.map((f) => <option key={f.id} value={f.id}>{L(f.name) || t('m_newForum')}</option>)}</optgroup>}
                </select>
              </label>
              <label>{t('m_days')}
                <input type="number" min={0} max={365} value={l.days} onChange={(e) => setLevels((ls) => ls.map((x) => (x.id === l.id ? { ...x, days: Math.max(0, Math.min(365, Number(e.target.value) || 0)) } : x)))} />
              </label>
              <div className="rung-actions">
                <button className="icon-btn move" disabled={i === 0} aria-label={t('m_moveUp')} title={t('m_moveUp')} onClick={() => move(i, -1)}>↑</button>
                <button className="icon-btn move" disabled={i === p.escalation.length - 1} aria-label={t('m_moveDown')} title={t('m_moveDown')} onClick={() => move(i, 1)}>↓</button>
                <button className="icon-btn" aria-label={`${t('delete')}: ${L(l.name)}`} title={t('delete')} onClick={() => setLevels((ls) => ls.filter((x) => x.id !== l.id))}>×</button>
              </div>
            </li>
          ))}
        </ol>
        <button className="btn btn-primary" onClick={() => setLevels((l) => [...l, { id: uid(), name: bi(), owner: '', days: 5 }])}>{t('m_addLevel')}</button>
      </section>
      <section className="panel">
        <h2>{t('m_forumRoutes')}</h2>
        <p className="muted">{t('m_forumRoutesHelp')}</p>
        {routes.length === 0 ? <p className="muted">{t('m_noRoutes')}</p> : (
          <ul className="routes">
            {routes.map((f) => <li key={f.id}><b>{L(f.name)}</b><span className="arrow" aria-hidden="true">→</span><b>{L(nameOf(p, f.escalatesTo) ?? bi())}</b></li>)}
          </ul>
        )}
      </section>
    </>
  )
}

/* ---------- Decision rights ---------- */

function useLabels() {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const ent = (id: string) => p.entities.find((e) => e.id === id)
  const where = (a: string) => {
    const v = p.placement[a]
    if (!v) return ''
    return v === OWN ? t('m_own') : L(nameOf(p, v) ?? bi()) || t('m_newForum')
  }
  const stuck = (a: string) => {
    const n = nextStep(p, a)
    if (!n) return ''
    if (n.kind === 'final') return t('m_final')
    if (n.kind === 'forum') return L(nameOf(p, n.id) ?? bi())
    const l = p.escalation.find((x) => x.id === n.id)!
    const owner = l.owner ? L(nameOf(p, l.owner) ?? bi()) : ''
    return [L(l.name), owner].filter(Boolean).join(': ')
  }
  return { ent, where, stuck }
}

function RightsTab() {
  const { t, L, other } = useI18n()
  const { project: p, update } = useProject()
  const { ent, where, stuck } = useLabels()
  const list = (ids: string[]) => ids.length ? <div className="echips">{ids.map((id) => <EntityChip key={id} e={ent(id)!} />)}</div> : <span className="muted">—</span>
  return (
    <>
      <p className="muted tab-help">{t('m_rightsHelp')}</p>
      <div className="table-wrap">
        <table className="raci rights">
          <thead>
            <tr>
              <th className="col-act">{t('decision')}</th>
              <th>{t('m_decides')}</th>
              <th>{t('m_where')}</th>
              <th>{t('m_performs')}</th>
              <th>{t('legend_C')}</th>
              <th>{t('legend_I')}</th>
              <th>{t('m_ifStuck')}</th>
            </tr>
          </thead>
          <tbody>
            {decisionsOf(p).map((a) => {
              const acc = ent(accountableOf(p, a.id))
              const w = where(a.id)
              return (
                <tr key={a.id} className={!acc || !w ? 'flag' : ''}>
                  <th className="col-act" scope="row"><b>{L(a.title)}</b>{other(a.title) && <small>{other(a.title)}</small>}</th>
                  <td>
                    {!acc && <span className="status status-noA">{t('m_noAccountable')}</span>}
                    {accountablesOf(p, a.id).map((id) => {
                      const e = ent(id)!
                      const nodes = nodesOf(e)
                      return (
                        <div key={id} className="decider">
                          <EntityChip e={e} />
                          {nodes.length > 0 && (
                            <select className="holder" aria-label={`${t('m_heldBy')}: ${L(a.title)}, ${L(e.name)}`} value={holderOf(p, a.id, id)} onChange={(ev) => update((x) => withHolder(x, a.id, id, ev.target.value))}>
                              <option value="">{t('m_heldBy')}: {t('m_wholeEntity')}</option>
                              {nodes.map((n) => <option key={n.id} value={n.id}>{n.role ? '— ' : ''}{L(n.name)}</option>)}
                            </select>
                          )}
                        </div>
                      )
                    })}
                  </td>
                  <td>{w || <span className="status status-contested">{t('m_notPlaced')}</span>}</td>
                  <td>{list(withRole(p, a.id, 'R'))}</td>
                  <td>{list(withRole(p, a.id, 'C'))}</td>
                  <td>{list(withRole(p, a.id, 'I'))}</td>
                  <td>{stuck(a.id) || <span className="muted">—</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/* ---------- Interactions ---------- */

function InteractionsTab() {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const [sel, setSel] = useShared('model.pair', '')
  const pairs = interactions(p)
  const W = 780
  const H = 520
  const R = 180
  const pos = (i: number) => {
    const ang = (i / p.entities.length) * Math.PI * 2 - Math.PI / 2
    const cos = Math.cos(ang)
    const sin = Math.sin(ang)
    return { x: W / 2 + R * cos, y: H / 2 + R * sin, lx: W / 2 + (R + 36) * cos, ly: H / 2 + (R + 46) * sin, anchor: (cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle') as 'start' | 'end' | 'middle' }
  }
  const at = new Map(p.entities.map((e, i) => [e.id, pos(i)]))
  const max = Math.max(1, ...pairs.map((x) => x.n))
  const shown = sel ? pairs.filter((x) => x.a === sel || x.b === sel) : pairs.slice(0, 6)
  const ent = (id: string) => p.entities.find((e) => e.id === id)!
  return (
    <>
      <p className="muted tab-help">{t('m_intHelp')}</p>
      {pairs.length === 0 ? <div className="blank"><p>{t('m_noInteractions')}</p></div> : (
        <div className="int-layout">
          <div className="panel orbit">
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('mt_interactions')}>
              <circle cx={W / 2} cy={H / 2} r={R} className="orbit-ring" />
              {pairs.map((x, i) => {
                const a = at.get(x.a)!
                const b = at.get(x.b)!
                const on = !sel || x.a === sel || x.b === sel
                return <line key={`${x.a}|${x.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`link ${on ? 'on' : 'off'}`} pathLength={1} style={{ ['--i' as string]: i }} strokeWidth={1.5 + (x.n / max) * 11} />
              })}
              {p.entities.map((e, i) => {
                const q = at.get(e.id)!
                return (
                  <g key={e.id} style={{ ['--i' as string]: i }} className={`node ${sel && sel !== e.id ? 'dim' : ''}`} tabIndex={0} role="button" aria-pressed={sel === e.id} aria-label={L(e.name)}
                    onClick={() => setSel(sel === e.id ? '' : e.id)} onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && setSel(sel === e.id ? '' : e.id)}>
                    {sel === e.id && <circle cx={q.x} cy={q.y} r={30} className="halo" stroke={e.color} />}
                    <circle cx={q.x} cy={q.y} r={sel === e.id ? 26 : 22} fill={e.color} />
                    <text x={q.lx} y={q.ly} textAnchor={q.anchor} dominantBaseline="middle">{L(e.short) || L(e.name)}</text>
                  </g>
                )
              })}
            </svg>
          </div>
          <aside className="panel" aria-live="polite">
            <h2>{sel ? `${t('m_linksOf')} ${L(ent(sel).name)}` : t('m_strongest')}</h2>
            <ul className="pairs">
              {shown.map((x) => (
                <li key={`${x.a}|${x.b}`}>
                  <div className="row"><EntityChip e={ent(x.a)} /><span aria-hidden="true">↔</span><EntityChip e={ent(x.b)} /><div className="spacer" /><span className="count">{x.n}</span></div>
                  <small className="muted">{x.acts.map((a) => L(p.activities.find((y) => y.id === a.id)!.title)).join(' · ')}</small>
                </li>
              ))}
              {shown.length === 0 && <li className="muted">—</li>}
            </ul>
            {sel && <button className="btn btn-quiet" onClick={() => setSel('')}>{t('showAll')}</button>}
          </aside>
        </div>
      )}
      {pairs.length > 0 && (
        <section className="panel collab">
          <h2>{t('co_title')}</h2>
          <p className="muted">{t('co_help')}</p>
          <div className="table-wrap">
            <table className="raci rights">
              <thead>
                <tr><th>{t('co_parties')}</th><th>{t('co_on')}</th><th>{t('co_how')}</th><th>{t('co_meet')}</th></tr>
              </thead>
              <tbody>
                {collaboration(p).filter((x) => !sel || x.a === sel || x.b === sel).map((x) => (
                  <tr key={`${x.a}|${x.b}`}>
                    <td><div className="row"><EntityChip e={ent(x.a)} /><EntityChip e={ent(x.b)} /></div></td>
                    <td><b>{x.n}</b> <small className="muted">{x.acts.map((a) => L(p.activities.find((y) => y.id === a.id)!.title)).join(' · ')}</small></td>
                    <td>
                      <div className="co-modes">
                        {(['joint', 'delivers', 'advises', 'informed'] as const).filter((k) => x[k] > 0).map((k) => <span key={k} className={`co-mode co-${k}`}>{t(`co_${k}` as Key)} <b>{x[k]}</b></span>)}
                      </div>
                    </td>
                    <td>{x.forums.length ? x.forums.map((f) => L(p.forums.find((y) => y.id === f)!.name) || t('m_newForum')).join(' · ') : <span className="status status-noA">{t('co_noForum')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  )
}

/* ---------- Structure ---------- */

function StructureTab() {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const count = (e: string, role: 'A' | 'R') => p.activities.filter((a) => finalRoles(p, a.id)[e] === role).length
  return (
    <>
      <p className="muted tab-help">{t('m_structHelp')}</p>
      <div className="struct-grid">
        {p.entities.map((e) => {
          const ids = new Set([e.id, ...nodesOf(e).map((n) => n.id)])
          const lines = p.lines.filter((l) => ids.has(l.from))
          const seats = p.forums.filter((f) => f.members.includes(e.id))
          return (
            <article key={e.id} className="struct-card" style={{ ['--c' as string]: e.color }}>
              <header>
                <h3>{L(e.name)}</h3>
                <p className="small muted">{t('m_accFor').replace('{n}', String(count(e.id, 'A')))} · {t('m_respFor').replace('{n}', String(count(e.id, 'R')))}</p>
              </header>
              {e.units.length === 0 ? <p className="muted small">{t('m_noUnits')}</p> : (
                <ul className="tree">
                  {e.units.map((u) => (
                    <li key={u.id}><b>{L(u.name)}</b>
                      {u.roles.length > 0 && <ul>{u.roles.map((r) => <li key={r.id}>{L(r.name)}</li>)}</ul>}
                    </li>
                  ))}
                </ul>
              )}
              {lines.length > 0 && (
                <ul className="struct-lines">
                  {lines.map((l) => <li key={l.id} className={`ln-${l.type}`}><span>{L(nameOf(p, l.from) ?? bi())}</span> <i>{t(`line_${l.type}` as Key)}</i> <span>{L(nameOf(p, l.to) ?? bi())}</span></li>)}
                </ul>
              )}
              <footer>
                <span className="bi-label">{t('m_sitsOn')}</span>
                {seats.length === 0 ? <span className="status status-unclaimed">{t('m_noSeat')}</span> : (
                  <div className="echips">{seats.map((f) => <span key={f.id} className="seat">{L(f.name) || t('m_newForum')}{f.chair === e.id && <small>{t('m_chairs')}</small>}</span>)}</div>
                )}
              </footer>
            </article>
          )
        })}
      </div>
    </>
  )
}

/* ---------- Checks ---------- */

function useFindingText() {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  return (f: ModelFinding) => findingText(p, f, t, L)
}

function ChecksTab({ found }: { found: ModelFinding[] }) {
  const { t } = useI18n()
  const text = useFindingText()
  return (
    <section className="panel">
      {found.length === 0 && <p className="check-ok solo">{t('m_checksOk')}</p>}
      <ul className="findings">
        {found.map((f, i) => {
          const x = text(f)
          return <li key={i} className={x.hard ? 'hard' : 'soft'}><b>{x.subject}</b><span>{x.text}</span></li>
        })}
      </ul>
    </section>
  )
}

/* ---------- Canvas ---------- */

function CanvasTab({ found }: { found: ModelFinding[] }) {
  const { t, L, date } = useI18n()
  const { project: p } = useProject()
  const { ent, where } = useLabels()
  const text = useFindingText()
  const decisions = decisionsOf(p)
  const pairs = interactions(p).slice(0, 5)
  const accFor = (e: string) => p.activities.filter((a) => accountablesOf(p, a.id).includes(e))
  const more = (n: number) => (n > 0 ? <li className="muted">{t('mc_more').replace('{n}', String(n))}</li> : null)
  return (
    <>
      <p className="muted tab-help">{t('m_canvasHelp')}</p>
      <div className="canvas">
        <header className="cv-head">
          <div>
            <h2>{L(p.name) || t('untitled')}</h2>
            <p>{[L(p.client), date(Date.now())].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="cv-figs">
            <span><b><CountUp value={p.entities.length} /></b>{t('m_entities')}</span>
            <span><b><CountUp value={decisions.length} /></b>{t('mt_decisions')}</span>
            <span><b><CountUp value={p.forums.length} /></b>{t('m_forums')}</span>
            <span><b><CountUp value={found.length} /></b>{t('mc_open')}</span>
          </div>
        </header>

        <section className="cv-box cv-entities">
          <h3>{t('mc_entities')}</h3>
          <div className="cv-ents">
            {p.entities.map((e) => {
              const acts = accFor(e.id)
              return (
                <div key={e.id} style={{ ['--c' as string]: e.color }}>
                  <b>{L(e.short) || L(e.name)}</b>
                  <ul>
                    {acts.slice(0, 4).map((a) => <li key={a.id}>{L(a.title)}</li>)}
                    {more(acts.length - 4)}
                    {acts.length === 0 && <li className="muted">—</li>}
                  </ul>
                </div>
              )
            })}
          </div>
        </section>

        <section className="cv-box cv-decisions">
          <h3>{t('mc_decisions')}</h3>
          <ul className="cv-list">
            {decisions.slice(0, 7).map((a) => {
              const acc = ent(accountableOf(p, a.id))
              return <li key={a.id}><b>{L(a.title)}</b><span>{acc ? accountablesOf(p, a.id).map((id) => { const x = ent(id)!; return L(x.short) || L(x.name) }).join(' + ') : t('m_noAccountable')}{where(a.id) ? ` · ${where(a.id)}` : ''}</span></li>
            })}
            {more(decisions.length - 7)}
          </ul>
        </section>

        <section className="cv-box cv-forums">
          <h3>{t('mc_forums')}</h3>
          <ul className="cv-list">
            {p.forums.map((f) => (
              <li key={f.id}>
                <b>{L(f.name) || t('m_newForum')}</b>
                <span>{t(`cad_${f.cadence}` as Key)}{f.chair ? ` · ${t('m_chair')}: ${L(ent(f.chair)!.short) || L(ent(f.chair)!.name)}` : ''} · {t('m_nDecisions').replace('{n}', String(Object.values(p.placement).filter((v) => v === f.id).length))}</span>
              </li>
            ))}
            {p.forums.length === 0 && <li className="muted">{t('m_noForums')}</li>}
          </ul>
        </section>

        <section className="cv-box cv-esc">
          <h3>{t('mc_escalation')}</h3>
          <ol className="cv-steps">
            {p.escalation.map((l, i) => (
              <li key={l.id} style={{ ['--i' as string]: i }}>
                <b>{L(l.name) || t('m_levelName')}</b>
                <span>{l.owner ? L(nameOf(p, l.owner) ?? bi()) : '—'} · {t('m_daysShort').replace('{n}', String(l.days))}</span>
              </li>
            ))}
            {p.escalation.length === 0 && <li className="muted">{t('m_noLevels')}</li>}
          </ol>
        </section>

        <section className="cv-box cv-int">
          <h3>{t('mc_interactions')}</h3>
          <ul className="cv-list">
            {pairs.map((x) => (
              <li key={`${x.a}|${x.b}`}><b>{L(ent(x.a)!.short) || L(ent(x.a)!.name)} ↔ {L(ent(x.b)!.short) || L(ent(x.b)!.name)}</b><span>{t('m_shared').replace('{n}', String(x.n))}</span></li>
            ))}
            {pairs.length === 0 && <li className="muted">—</li>}
          </ul>
        </section>

        <section className={`cv-box cv-open ${found.length ? 'has' : ''}`}>
          <h3>{t('mc_open')}</h3>
          <ul className="cv-list">
            {found.slice(0, 5).map((f, i) => { const x = text(f); return <li key={i}><b>{x.subject}</b><span>{x.text}</span></li> })}
            {more(found.length - 5)}
            {found.length === 0 && <li className="ok">{t('mc_noOpen')}</li>}
          </ul>
        </section>
      </div>
    </>
  )
}
