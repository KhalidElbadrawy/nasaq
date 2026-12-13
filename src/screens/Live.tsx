import { useEffect, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { NeedsSetup, useI18n, useProject } from '../App'
import { isRoom, useShared } from '../room'
import { AddActivity } from './AddActivity'
import { focus } from '../assistant/tools'
import { ExportPositions } from './ExportPositions'
import { extentOf, finalRoles, finalStatus, isJoint, isResolved, procOf, type Activity, type Entity, type Project, type Role } from '../types'
import type { Key } from '../i18n'

const roles: Role[] = ['R', 'A', 'C', 'I']
type St = 'done' | 'parked' | 'clash' | 'part' | 'todo'

const stateOf = (p: Project, id: string): St => {
  if (isResolved(p, id)) return 'done'
  if (p.parked?.[id]) return 'parked'
  const rs = Object.values(finalRoles(p, id))
  if (rs.filter((r) => r === 'A').length > 1 && !p.joint?.[id]) return 'clash'
  return rs.length ? 'part' : 'todo'
}

function TrayChip({ r }: { r: Role }) {
  const { t } = useI18n()
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `chip-${r}` })
  return (
    <span ref={setNodeRef} className={`tray-chip ${isDragging ? 'ghost' : ''}`} {...listeners} {...attributes}>
      <i className={`rc rc-${r}`}>{r}</i>{t(`legend_${r}` as Key)}
    </span>
  )
}

function Tile({ e, i, role, on, pick, set }: { e: Entity; i: number; role?: Role; on: boolean; pick: () => void; set: (r: Role | '-') => void }) {
  const { t, L } = useI18n()
  const { setNodeRef, isOver } = useDroppable({ id: e.id })
  return (
    <div ref={setNodeRef} className={`live-tile ${on ? 'on' : ''} ${isOver ? 'over' : ''} ${role ? `has has-${role}` : ''}`} style={{ ['--c' as string]: e.color }} onClick={pick}>
      <span className="live-who"><i className="dot" /><b>{L(e.name) || t('entityName')}</b>{i < 9 && <kbd>{i + 1}</kbd>}</span>
      <span key={role ?? 'none'} className={`live-chip ${role ? `rc-${role}` : 'empty'}`} aria-label={role ? t(`legend_${role}` as Key) : t('role_none')}>{role ?? ''}</span>
      <span className="live-role">{role ? t(`legend_${role}` as Key) : t('lv_noRole')}</span>
      <span className="live-set" role="group" aria-label={L(e.name)}>
        {roles.map((r) => (
          <button key={r} className={`seg-btn seg-${r} ${role === r ? 'on' : ''}`} aria-pressed={role === r} title={t(`legend_${r}` as Key)} aria-label={`${L(e.name)}: ${t(`legend_${r}` as Key)}`} onClick={(ev) => { ev.stopPropagation(); pick(); set(role === r ? '-' : r) }}>{r}</button>
        ))}
      </span>
    </div>
  )
}

export default function Live({ next, toSetup }: { next: () => void; toSetup: () => void }) {
  const { t, L, other, lang, date } = useI18n()
  const { project: p, update } = useProject()
  const firstOpen = p.activities.find((a) => !isResolved(p, a.id)) ?? p.activities[0]
  const [selId, setSelId] = useShared('live.sel', firstOpen?.id ?? '')
  const [tile, setTile] = useShared('live.tile', 0)
  const [drag, setDrag] = useState<Role | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const a = p.activities.find((x) => x.id === selId) ?? p.activities[0]
  focus.activityId = a?.id
  const idx = a ? p.activities.indexOf(a) : 0
  const rs = a ? finalRoles(p, a.id) : {}
  const nA = Object.values(rs).filter((r) => r === 'A').length
  const joint = a ? isJoint(p, a.id) : false
  const canAgree = nA === 1 || (nA > 1 && joint)
  const noR = !Object.values(rs).includes('R')

  const setRole = (act: Activity, entityId: string, r: Role | '-') =>
    update((x) => {
      const forAct = { ...(x.resolved[act.id] ?? {}) }
      if (r === '-') delete forAct[entityId]
      else forAct[entityId] = r
      return { ...x, resolved: { ...x.resolved, [act.id]: forAct } }
    })
  const go = (d: number) => {
    const n = p.activities[idx + d]
    if (n) setSelId(n.id)
  }
  const nextOpen = () => {
    const rest = [...p.activities.slice(idx + 1), ...p.activities.slice(0, idx)]
    const n = rest.find((x) => !isResolved(p, x.id) && !p.parked?.[x.id]) ?? rest.find((x) => !isResolved(p, x.id))
    if (n) setSelId(n.id)
  }
  const agree = () => {
    if (!a || !canAgree) return
    update((x) => {
      const parked = { ...(x.parked ?? {}) }
      delete parked[a.id]
      return { ...x, done: { ...x.done, [a.id]: Date.now() }, parked }
    })
    nextOpen()
  }
  const park = () => {
    if (!a) return
    update((x) => {
      const done = { ...x.done }
      delete done[a.id]
      return { ...x, done, parked: { ...(x.parked ?? {}), [a.id]: true } }
    })
    nextOpen()
  }
  const reopen = () => a && update((x) => {
    const done = { ...x.done }
    delete done[a.id]
    return { ...x, done }
  })
  const setJoint = (on: boolean) => a && update((x) => {
    const j = { ...(x.joint ?? {}) }
    if (on) j[a.id] = true
    else delete j[a.id]
    return { ...x, joint: j }
  })

  // The lead drives the board from the keyboard while facing the room.
  useEffect(() => {
    if (isRoom || !a) return
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return
      const n = p.entities.length
      const fwd = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight'
      const back = lang === 'ar' ? 'ArrowRight' : 'ArrowLeft'
      const ent = p.entities[Math.min(tile, n - 1)]
      const role = ({ KeyR: 'R', KeyA: 'A', KeyC: 'C', KeyI: 'I' } as Record<string, Role>)[e.code]
      if (e.key === 'ArrowDown' || e.key === 'PageDown') go(1)
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') go(-1)
      else if (e.key === fwd) setTile((tile + 1) % n)
      else if (e.key === back) setTile((tile - 1 + n) % n)
      else if (/^Digit[1-9]$/.test(e.code) && +e.code.slice(5) <= n) setTile(+e.code.slice(5) - 1)
      else if (role && ent) setRole(a, ent.id, rs[ent.id] === role ? '-' : role)
      else if ((e.key === 'Backspace' || e.key === 'Delete') && ent) setRole(a, ent.id, '-')
      else if (e.key === 'Enter' && el.tagName !== 'BUTTON') agree()
      else if (e.code === 'KeyP') park()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })

  if (!p.entities.length || !a) return <NeedsSetup toSetup={toSetup} />

  const st = stateOf(p, a.id)
  const nDone = p.activities.filter((x) => isResolved(p, x.id)).length
  const nParked = p.activities.filter((x) => p.parked?.[x.id] && !isResolved(p, x.id)).length
  const phase = p.phases.find((x) => x.id === a.phase)
  const fs = finalStatus(p, a.id)

  return (
    <div className="page wide live">
      <div className="page-head">
        <div>
          <h1>{t('lv_title')}</h1>
          <p className="muted">{t('lv_help')}</p>
        </div>
        <div className="row">
          <span className={`status ${nDone === p.activities.length ? 'status-agreed' : 'status-noA'}`}>{t('lv_count').replace('{n}', String(nDone)).replace('{m}', String(p.activities.length))}</span>
          {nParked > 0 && <span className="status status-parked">{t('lv_parkedN').replace('{n}', String(nParked))}</span>}
          {extentOf(p) === 'positions' ? <ExportPositions /> : <button className="btn btn-primary" onClick={next}>{t('toRaci')}</button>}
        </div>
      </div>

      <div className="live-layout">
        <nav className="live-strip" aria-label={t('ov_activities')}>
          <span className="live-bar" aria-hidden="true"><i style={{ blockSize: `${(nDone / p.activities.length) * 100}%` }} /></span>
          {p.phases.map((ph) => {
            const items = p.activities.filter((x) => x.phase === ph.id)
            if (!items.length) return null
            return (
              <div key={ph.id}>
                <h3>{L(ph.name)}</h3>
                <ul>
                  {items.map((x, n) => {
                    const s = stateOf(p, x.id)
                    const pr = procOf(p, x)
                    return (
                      <li key={x.id}>
                        {pr && pr.id !== items[n - 1]?.process && <h4>{L(pr.name)}</h4>}
                        <button className={`live-item li-${s} ${x.id === a.id ? 'on' : ''}`} onClick={() => setSelId(x.id)} aria-current={x.id === a.id}>
                          <i className="li-dot" aria-hidden="true">{s === 'done' ? '✓' : s === 'parked' ? '‖' : s === 'clash' ? '!' : ''}</i>
                          <span>{L(x.title)}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
          <AddActivity after={a} onAdded={setSelId} className="btn btn-quiet live-add" />
        </nav>

        <DndContext
          sensors={sensors}
          onDragStart={(e) => setDrag(String(e.active.id).slice(5) as Role)}
          onDragCancel={() => setDrag(null)}
          onDragEnd={(e) => {
            setDrag(null)
            if (!e.over) return
            const i = p.entities.findIndex((x) => x.id === e.over!.id)
            if (i < 0) return
            setTile(i)
            setRole(a, p.entities[i].id, String(e.active.id).slice(5) as Role)
          }}
        >
          <section className={`live-stage ls-${st}`} key={a.id}>
            <header>
              <span className="tag">{phase ? L(phase.name) : ''}{procOf(p, a) ? ` › ${L(procOf(p, a)!.name)}` : ''}{a.decision && <i className="decision">{t('decision')}</i>}</span>
              <span className="live-pos">{idx + 1} / {p.activities.length}</span>
              <h2>{L(a.title)}</h2>
              {other(a.title) && <p className="muted">{other(a.title)}</p>}
            </header>

            <div className="live-tray" aria-label={t('lv_tray')}>
              {roles.map((r) => <TrayChip key={r} r={r} />)}
              <span className="muted small">{t('lv_trayHint')}</span>
            </div>

            <div className="live-tiles" style={{ ['--n' as string]: Math.min(p.entities.length, 4) }}>
              {p.entities.map((e, i) => (
                <Tile key={e.id} e={e} i={i} role={rs[e.id]} on={i === Math.min(tile, p.entities.length - 1)} pick={() => setTile(i)} set={(r) => setRole(a, e.id, r)} />
              ))}
            </div>

            <div className="checks" aria-live="polite">
              <p className={st === 'done' ? 'check-ok' : canAgree ? 'check-ok' : nA > 1 ? 'check-bad' : 'check-warn'}>
                {st === 'done' ? `${t('lv_agreedOn')} ${date(p.done[a.id], true)}` : nA === 1 ? t('checkOk') : nA === 0 ? t('lv_noA') : joint ? t('checkJoint').replace('{n}', String(nA)) : t('lv_clash').replace('{n}', String(nA))}
              </p>
              {nA > 1 && (
                <label className="joint-opt">
                  <input type="checkbox" checked={joint} onChange={(e) => setJoint(e.target.checked)} />
                  <span><b>{t('jointOpt')}</b><small>{t('jointHelp')}</small></span>
                </label>
              )}
              {canAgree && noR && <p className="check-warn">{t('checkNoR')}</p>}
              {st === 'parked' && <p className="check-warn">{t('lv_isParked')}</p>}
            </div>

            <label className="note">
              <span>{t('note')}</span>
              <textarea rows={2} dir="auto" value={p.notes[a.id] ?? ''} placeholder={t('lv_notePh')} onChange={(ev) => update((x) => ({ ...x, notes: { ...x.notes, [a.id]: ev.target.value } }))} />
            </label>

            <footer className="row">
              <button className="btn btn-quiet" disabled={idx <= 0} onClick={() => go(-1)}>{t('prev')}</button>
              <button className="btn btn-quiet" disabled={idx >= p.activities.length - 1} onClick={() => go(1)}>{t('nextItem')}</button>
              <span className="live-keys muted small">{t('lv_keys')}</span>
              <div className="spacer" />
              {st === 'done' ? (
                <button className="btn btn-quiet" onClick={reopen}>{t('reopen')}</button>
              ) : (
                <>
                  <button className="btn btn-quiet" onClick={park}>{t('lv_park')}</button>
                  <button className="btn btn-primary big" disabled={!canAgree} onClick={agree} title={fs === 'agreed' ? '' : t('lv_needA')}>{t('lv_agree')}</button>
                </>
              )}
            </footer>
          </section>
          <DragOverlay dropAnimation={null}>{drag ? <span className="tray-chip lifted"><i className={`rc rc-${drag}`}>{drag}</i></span> : null}</DragOverlay>
        </DndContext>
      </div>
    </div>
  )
}
