import { useEffect, useRef, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { NeedsSetup, useI18n, useProject } from '../App'
import { sampleAnswers } from '../sample'
import type { Activity, Claim as ClaimT } from '../types'
import { procOf } from '../types'
import type { Key } from '../i18n'
import { downloadAnswers, downloadInvite, mergeAnswers } from '../share'
import { answersCode, appBase, joinCodes } from '../codes'
import { Qr, Sheet } from '../qr'
import { openRoom, useRoomOpen } from '../room'
import { Holding, Inbox, ScanSheet } from './Collect'

const lanes: ClaimT[] = ['A', 'R', 'N']

function CardFace({ a, lifted }: { a: Activity; lifted?: boolean }) {
  const { t, L, other } = useI18n()
  const { project } = useProject()
  const phase = project.phases.find((p) => p.id === a.phase)
  return (
    <div className={`card ${lifted ? 'lifted' : ''}`}>
      <span className="tag">{phase ? L(phase.name) : ''}{procOf(project, a) ? ` › ${L(procOf(project, a)!.name)}` : ''}{a.decision && <i className="decision">{t('decision')}</i>}</span>
      <b>{L(a.title) || ' '}</b>
      {other(a.title) && <small>{other(a.title)}</small>}
    </div>
  )
}

function DragCard({ a, onQuick, placed }: { a: Activity; onQuick?: (l: ClaimT) => void; placed?: boolean }) {
  const { t } = useI18n()
  const { project, update } = useProject()
  const [noting, setNoting] = useState(false)
  const note = project.notes[a.id] ?? ''
  const canNote = !!project.guest && !!placed
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: a.id })
  return (
    <div ref={setNodeRef} className={`card-wrap ${isDragging ? 'ghost' : ''}`} {...listeners} {...attributes}>
      <CardFace a={a} />
      {canNote && (noting || note ? (
        <textarea className="card-note" rows={2} dir="auto" maxLength={160} autoFocus={noting && !note} value={note} placeholder={t('g_notePh')} aria-label={t('g_note')}
          onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onBlur={() => setNoting(false)}
          onChange={(e) => update((x) => ({ ...x, notes: { ...x.notes, [a.id]: e.target.value } }))} />
      ) : (
        <button className="card-note-btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setNoting(true)}>{t('g_note')}</button>
      ))}
      {onQuick && (
        <div className="quick">
          {lanes.map((l) => (
            <button key={l} className={`q q-${l}`} title={t(`lane_${l}` as Key)} aria-label={t(`lane_${l}` as Key)} onPointerDown={(e) => e.stopPropagation()} onClick={() => onQuick(l)}>
              {l === 'N' ? '×' : l}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Lane({ id, items, landed, onQuick }: { id: ClaimT; items: Activity[]; landed?: string; onQuick?: (id: string, l: ClaimT) => void }) {
  const { t } = useI18n()
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <section ref={setNodeRef} className={`lane lane-${id} ${isOver ? 'over' : ''}`}>
      {landed && <i key={landed} className="lane-pulse" aria-hidden="true" />}
      <header>
        <h3>{t(`lane_${id}` as Key)} <span className="count">{items.length}</span></h3>
        <p>{t(`lane_${id}_hint` as Key)}</p>
      </header>
      <div className="lane-body">
        {items.map((a) => <DragCard key={a.id} a={a} placed onQuick={onQuick ? (l) => onQuick(a.id, l) : undefined} />)}
        {items.length === 0 && <div className="empty">{t('dropHere')}</div>}
      </div>
    </section>
  )
}

function Deck({ items, total, filter, onQuick }: { items: Activity[]; total: number; filter: React.ReactNode; onQuick: (id: string, l: ClaimT) => void }) {
  const { t } = useI18n()
  const { project } = useProject()
  const { setNodeRef, isOver } = useDroppable({ id: 'deck' })
  return (
    <section ref={setNodeRef} className={`deck ${isOver ? 'over' : ''}`}>
      <header>
        <h3>{t('deck')} <span className="count">{total}</span></h3>
        {filter}
      </header>
      <div className="deck-body">
        {items.map((a) => <DragCard key={a.id} a={a} onQuick={(l) => onQuick(a.id, l)} />)}
        {total === 0 && <div className="empty done">{t(project.guest ? 'guestDeckEmpty' : 'deckEmpty')}</div>}
      </div>
    </section>
  )
}

export default function Claim({ next, toSetup }: { next: () => void; toSetup: () => void }) {
  const { t, L } = useI18n()
  const { project: p, update } = useProject()
  const guest = !!p.guest
  const firstOpen = p.entities.find((e) => e.id === p.guest?.entityId) ?? p.entities.find((e) => Object.keys(p.claims[e.id] ?? {}).length < p.activities.length) ?? p.entities[0]
  const [entityId, setEntityId] = useState(firstOpen?.id ?? '')
  const [phase, setPhase] = useState('all')
  const [dragId, setDragId] = useState<string | null>(null)
  const [landed, setLanded] = useState('')
  const [collect, setCollect] = useState(false)
  const [msgs, setMsgs] = useState<{ ok: boolean; text: string }[]>([])
  const [savedFile, setSavedFile] = useState('')
  const [sheet, setSheet] = useState<'' | 'scan' | 'room' | 'phone' | 'send'>('')
  const [inbox, setInbox] = useState(false)
  const [sendParts, setSendParts] = useState<string[]>([])
  const [phoneCodes, setPhoneCodes] = useState<{ url: string; parts: string[] | null } | null>(null)
  const [base, setBase] = useState(appBase)
  const roomOn = useRoomOpen()
  useEffect(() => {
    if (sheet === 'phone') joinCodes(p, base, true).then(setPhoneCodes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, base])
  const filesRef = useRef<HTMLInputElement>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const entity = (guest ? p.entities.find((e) => e.id === p.guest?.entityId) : p.entities.find((e) => e.id === entityId)) ?? p.entities[0]
  if (!entity || !p.activities.length) return <NeedsSetup toSetup={toSetup} />
  // A participant who scanned the room code first says which entity they answer for.
  if (guest && !p.guest?.entityId && p.entities.length > 1) {
    return (
      <div className="page pick-entity">
        <h1>{t('g_pick')}</h1>
        <p className="muted">{t('g_pickHelp')}</p>
        <div className="pick-list">
          {p.entities.map((e) => (
            <button key={e.id} className="pick" style={{ ['--c' as string]: e.color }} onClick={() => update((x) => ({ ...x, guest: { ...x.guest!, entityId: e.id } }))}>
              <i className="dot" />{L(e.name) || L(e.short)}
            </button>
          ))}
        </div>
      </div>
    )
  }
  const phoneMode = !guest && p.readOn === 'phone'
  const nPeople = Object.keys(p.responses ?? {}).length
  const showCode = async () => {
    setSendParts(await answersCode(p))
    setSheet('send')
  }
  const mine = p.claims[entity.id] ?? {}

  const setMine = (claims: Record<string, ClaimT>) =>
    update((x) => {
      const now = Date.now()
      const old = x.claimMeta[entity.id] ?? {}
      const meta = Object.fromEntries(Object.keys(claims).map((k) => [k, x.claims[entity.id]?.[k] === claims[k] ? old[k] ?? now : now]))
      return { ...x, claims: { ...x.claims, [entity.id]: claims }, claimMeta: { ...x.claimMeta, [entity.id]: meta } }
    })
  const place = (activityId: string, lane: ClaimT | 'deck') => {
    const nextClaims = { ...mine }
    if (lane === 'deck') delete nextClaims[activityId]
    else nextClaims[activityId] = lane
    setMine(nextClaims)
  }

  const unplaced = p.activities.filter((a) => !mine[a.id])
  const dragged = p.activities.find((a) => a.id === dragId)
  const sample = p.sample ? sampleAnswers(p, entity.id) : null

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const texts = await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() })))
    const out: { ok: boolean; text: string }[] = []
    update((x) => {
      let cur = x
      out.length = 0
      for (const f of texts) {
        const { project, result } = mergeAnswers(cur, f.text)
        cur = project
        if (result.ok) {
          const e = cur.entities.find((y) => y.id === result.entityId)!
          out.push({ ok: true, text: t('mergedOk').replace('{e}', L(e.name)).replace('{n}', String(result.count)).replace('{t}', String(cur.activities.length)) })
        } else out.push({ ok: false, text: t(`merge_${result.reason}` as Key).replace('{f}', f.name) })
      }
      return cur
    })
    setMsgs(out)
    if (filesRef.current) filesRef.current.value = ''
  }
  const saveAnswers = () => {
    downloadAnswers(p)
    setSavedFile(`${L(p.name) || t('untitled')} - ${L(entity.short) || L(entity.name)}`)
  }

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>{t(guest ? 'guestTitle' : 'claimTitle')}</h1>
          <p className="muted">{guest ? t('guestHelp').replace('{e}', L(entity.name)) : t('claimHelp')}</p>
        </div>
        {guest ? (
          <div className="guest-save">
            {unplaced.length > 0 && <span className="muted small">{t('guestLeft').replace('{n}', String(unplaced.length))}</span>}
            <button className="btn btn-primary" onClick={showCode}>{t('g_showCode')}</button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={next}>{t('toReveal')}</button>
        )}
      </div>
      {guest && savedFile && <p className="guest-done" role="status">{t('guestSaved').replace('{f}', savedFile)}</p>}

      <div className="entity-bar">
        {!guest && <span className="muted small">{t('claimingFor')}</span>}
        {(guest ? [entity] : phoneMode ? [] : p.entities).map((e) => {
          const n = Object.keys(p.claims[e.id] ?? {}).length
          return (
            <button key={e.id} className={`entity-tab ${e.id === entity.id ? 'on' : ''}`} style={{ ['--c' as string]: e.color }} onClick={() => setEntityId(e.id)}>
              <i className="dot" />
              {L(e.name) || t('entityName')}
              <span className={`mini ${n === p.activities.length ? 'full' : ''}`}>{n}/{p.activities.length}</span>
            </button>
          )
        })}
        <div className="spacer" />
        {guest && p.entities.length > 1 && <button className="btn btn-quiet" onClick={() => update((x) => ({ ...x, guest: { ...x.guest!, entityId: undefined } }))}>{t('g_change')}</button>}
        {sample && !phoneMode && <button className="btn btn-quiet" onClick={() => setMine(sample)}>{t('loadSample')}</button>}
        {!phoneMode && <button className="btn btn-quiet" onClick={() => setMine({})}>{t('clear')}</button>}
        {!guest && (
          <button className={`btn btn-quiet ${collect ? 'on' : ''}`} aria-expanded={collect} onClick={() => setCollect(!collect)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="13" height="10" rx="1.5" /><path d="M6 18h5M8.5 14v4" /><rect x="17" y="8" width="5" height="11" rx="1.2" /></svg>
            {t('collect')}
          </button>
        )}
      </div>

      {collect && !guest && (
        <section className="collect">
          <div className="collect-text">
            <h3>{t('cl_title')}</h3>
            <p className="muted">{t('cl_help')}</p>
            <div className="read-on" role="radiogroup" aria-label={t('cl_readOn')}>
              {(['laptop', 'phone'] as const).map((m) => (
                <button key={m} role="radio" aria-checked={(p.readOn ?? 'laptop') === m} className={(p.readOn ?? 'laptop') === m ? 'on' : ''} onClick={() => update((x) => ({ ...x, readOn: m }))}>
                  <b>{t(`cl_read_${m}` as Key)}</b>
                  <small>{t(`cl_read_${m}_d` as Key)}</small>
                </button>
              ))}
            </div>
            {!location.protocol.startsWith('http') && (
              <label className="base-url">
                <span>{t('cl_base')}</span>
                <input dir="ltr" value={base} onChange={(e) => { setBase(e.target.value); try { localStorage.setItem('nasaq-url', e.target.value) } catch { /* storage blocked */ } }} />
              </label>
            )}
          </div>
          <div className="collect-act">
            <div className="collect-btns">
              {phoneMode ? (
                <>
                  <button className="btn btn-primary" onClick={() => setSheet('phone')}>{t('cl_setPhone')}</button>
                  <button className="btn btn-quiet" onClick={() => setSheet('scan')}>{t('cl_fromPhone')}</button>
                </>
              ) : (
                <>
                  <button className="btn btn-primary" onClick={openRoom}>{t(roomOn ? 'cl_roomOn' : 'cl_openRoom')}</button>
                  <button className="btn btn-quiet" onClick={() => setSheet('room')}>{t('cl_showCode')}</button>
                  <button className="btn btn-quiet" onClick={() => setSheet('scan')}>{t('cl_scan')}</button>
                  <button className={`btn btn-quiet ${inbox ? 'on' : ''}`} aria-expanded={inbox} onClick={() => setInbox(!inbox)}>{t('cl_read')}{nPeople > 0 && <span className="mini">{nPeople}</span>}</button>
                </>
              )}
            </div>
            <details className="files-alt">
              <summary>{t('cl_files')}</summary>
              <p className="muted small">{t('collectHelp')}</p>
              <div className="invites">
                {p.entities.map((e) => (
                  <button key={e.id} className="invite" style={{ ['--c' as string]: e.color }} onClick={() => downloadInvite(p, e.id)}>
                    <i className="dot" />
                    <span><small>{t('inviteFor')}</small>{L(e.short) || L(e.name)}</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>
                  </button>
                ))}
              </div>
              <button className="btn btn-quiet" onClick={() => filesRef.current?.click()}>{t('importAnswers')}</button>
              <input ref={filesRef} type="file" accept=".json,application/json" multiple hidden onChange={(e) => importFiles(e.target.files)} />
              {msgs.length > 0 && (
                <ul className="merge-msgs" role="status">
                  {msgs.map((m, i) => <li key={i} className={m.ok ? 'ok' : 'bad'}>{m.text}</li>)}
                </ul>
              )}
            </details>
          </div>
        </section>
      )}
      {inbox && collect && !guest && !phoneMode && <Inbox />}
      {sheet === 'scan' && <ScanSheet title={t(phoneMode ? 'cl_fromPhone' : 'cl_scan')} onClose={() => setSheet('')} />}
      {sheet === 'room' && <Sheet title={t('cl_showCode')} onClose={() => setSheet('')}><Holding /></Sheet>}
      {sheet === 'phone' && (
        <Sheet title={t('cl_setPhone')} onClose={() => setSheet('')}>
          <p className="muted">{t('cl_setPhoneHelp')}</p>
          {phoneCodes && (
            <div className="hold-codes in-sheet">
              <div className="hold-code"><Qr parts={[phoneCodes.url]} label={t('cl_setPhone')} /><b>{phoneCodes.parts ? t('hold_step1') : t('hold_scan')}</b></div>
              {phoneCodes.parts && <div className="hold-code"><Qr parts={phoneCodes.parts} label={t('hold_qr2')} /><b>{t('hold_step2')}</b></div>}
            </div>
          )}
        </Sheet>
      )}
      {sheet === 'send' && (
        <Sheet title={t('g_showCode')} onClose={() => setSheet('')}>
          <p className="muted">{t('g_codeHelp')}</p>
          <Qr parts={sendParts} label={t('g_showCode')} />
          <footer className="row"><button className="btn-link" onClick={saveAnswers}>{t('guestSave')}</button><div className="spacer" /><button className="btn btn-primary" onClick={() => setSheet('')}>{t('done')}</button></footer>
        </Sheet>
      )}

      {phoneMode ? <Holding /> : (
      <DndContext
        sensors={sensors}
        onDragStart={(e) => setDragId(String(e.active.id))}
        onDragCancel={() => setDragId(null)}
        onDragEnd={(e) => {
          setDragId(null)
          if (e.over) {
            place(String(e.active.id), e.over.id as ClaimT | 'deck')
            setLanded(`${e.over.id}:${Date.now()}`)
          }
        }}
      >
        <div className="board" style={{ ['--c' as string]: entity.color }}>
          <Deck
            total={unplaced.length}
            items={unplaced.filter((a) => phase === 'all' || a.phase === phase)}
            onQuick={place}
            filter={p.phases.length > 1 && (
              <div className="phase-filter">
                <button className={phase === 'all' ? 'on' : ''} onClick={() => setPhase('all')}>{t('allPhases')}</button>
                {p.phases.map((ph) => (
                  <button key={ph.id} className={phase === ph.id ? 'on' : ''} onClick={() => setPhase(ph.id)}>
                    {L(ph.name)} <span className="mini">{unplaced.filter((a) => a.phase === ph.id).length}</span>
                  </button>
                ))}
              </div>
            )}
          />
          <div className="lanes">
            {lanes.map((l) => <Lane key={l} id={l} onQuick={guest ? place : undefined} landed={landed.startsWith(`${l}:`) ? landed : ''} items={p.activities.filter((a) => mine[a.id] === l)} />)}
          </div>
        </div>
        <DragOverlay dropAnimation={{ duration: 160, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
          {dragged ? <CardFace a={dragged} lifted /> : null}
        </DragOverlay>
      </DndContext>
      )}
    </div>
  )
}
