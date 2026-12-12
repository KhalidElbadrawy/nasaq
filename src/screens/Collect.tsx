// Collecting positions in the room: the holding view for the big screen, the lead's private
// reading list, the code dialogs, and the collector that runs on the lead's phone.
import { useEffect, useMemo, useState } from 'react'
import { useI18n, useProject } from '../App'
import { appBase, bundleCode, decode, joinCodes, merge, outlineOf } from '../codes'
import { Qr, Scanner, Sheet } from '../qr'
import { Logo } from '../ui'
import { commentsOf, respondents, spreadOf, statusOf, type Project, type Status } from '../types'
import type { Key } from '../i18n'

const people = (p: Project) => Object.keys(p.responses ?? {}).length
const entitiesIn = (p: Project) => p.entities.filter((e) => Object.keys(p.claims[e.id] ?? {}).length > 0)

/** The address and codes a phone needs to join, rebuilt only when the outline changes. */
export function useJoin(p: Project, collector: boolean) {
  const key = useMemo(() => JSON.stringify(outlineOf(p)), [p.entities, p.activities, p.phases, p.name, p.id])
  const [codes, setCodes] = useState<{ url: string; parts: string[] | null } | null>(null)
  useEffect(() => {
    let live = true
    joinCodes(p, appBase(), collector).then((c) => live && setCodes(c))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, collector])
  return codes
}

/** What the room sees while positions are collected: how to join, and who is in. Never a position. */
export function Holding() {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const codes = useJoin(p, false)
  const inNow = entitiesIn(p)
  return (
    <section className="holding">
      <div className="hold-text">
        <Logo size={56} />
        <span className="hold-eyebrow">{L(p.name) || t('untitled')}</span>
        <h1>{t('hold_title')}</h1>
        <ol>
          <li>{t('hold_1')}</li>
          <li>{t('hold_2')}</li>
          <li>{t('hold_3')}</li>
        </ol>
        <p className="hold-count"><b>{inNow.length}</b> / {p.entities.length} {t('hold_in')}{people(p) > 0 && <span> · {t('hold_people').replace('{n}', String(people(p)))}</span>}</p>
        <ul className="hold-ents">
          {p.entities.map((e) => (
            <li key={e.id} className={inNow.includes(e) ? 'on' : ''} style={{ ['--c' as string]: e.color }}><i className="dot" />{L(e.short) || L(e.name)}</li>
          ))}
        </ul>
        <p className="hold-private">{t('hold_private')}</p>
      </div>
      <div className="hold-codes">
        {codes && (
          <>
            <div className="hold-code">
              <Qr parts={[codes.url]} label={t('hold_qr')} />
              <b>{codes.parts ? t('hold_step1') : t('hold_scan')}</b>
            </div>
            {codes.parts && (
              <div className="hold-code">
                <Qr parts={codes.parts} label={t('hold_qr2')} />
                <b>{t('hold_step2')}</b>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}

const rank: Record<Status, number> = { contested: 0, noA: 1, unclaimed: 2, agreed: 3 }

/** The lead's private reading list: every position by entity, the spread inside an entity, and written comments. */
export function Inbox() {
  const { t, L } = useI18n()
  const { project: p, update } = useProject()
  const [only, setOnly] = useState(false)
  const rows = [...p.activities].sort((a, b) => rank[statusOf(p, a.id)] - rank[statusOf(p, b.id)])
  const toggle = (key: string) =>
    update((x) => {
      const h = { ...(x.hiddenNotes ?? {}) }
      if (h[key]) delete h[key]
      else h[key] = true
      return { ...x, hiddenNotes: h }
    })
  const shown = rows.filter((a) => !only || commentsOf(p, a.id, true).length > 0)
  return (
    <section className="inbox">
      <header>
        <h3>{t('in_title')}</h3>
        <span className="lead-only">{t('in_leadOnly')}</span>
        <div className="spacer" />
        <label className="check-inline"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />{t('in_onlyNotes')}</label>
      </header>
      {shown.length === 0 && <p className="muted">{t('in_empty')}</p>}
      <ul>
        {shown.map((a) => {
          const s = statusOf(p, a.id)
          const notes = commentsOf(p, a.id, true)
          return (
            <li key={a.id} className={`in-row row-${s}`}>
              <div className="in-head">
                <b>{L(a.title)}</b>
                <span className={`status status-${s}`}>{t(`st_${s}` as Key)}</span>
              </div>
              <div className="chips">
                {p.entities.map((e) => {
                  const c = p.claims[e.id]?.[a.id]
                  if (c !== 'A' && c !== 'R') return null
                  const sp = spreadOf(p, e.id, a.id)
                  const split = sp.n > 1 && sp[c] < sp.n
                  return (
                    <span key={e.id} className={`chip chip-${c} ${split ? 'split' : ''}`} style={{ ['--c' as string]: e.color }}>
                      <i className="letter">{c}</i>{L(e.short) || L(e.name)}
                      {sp.n > 1 && <small title={t('in_spread')}>{sp[c]}/{sp.n}</small>}
                    </span>
                  )
                })}
              </div>
              {notes.length > 0 && (
                <ul className="in-notes">
                  {notes.map((n) => {
                    const e = p.entities.find((x) => x.id === n.entityId)
                    return (
                      <li key={n.key} className={n.hidden ? 'hidden' : ''}>
                        <span className="in-who" style={{ ['--c' as string]: e?.color }}><i className="dot" />{e ? L(e.short) || L(e.name) : ''}</span>
                        <q dir="auto">{n.text}</q>
                        <button className="btn-link" onClick={() => toggle(n.key)}>{t(n.hidden ? 'in_show' : 'in_hide')}</button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Written comments the lead kept visible, shown to the room after the reveal. */
export function Comments({ activityId }: { activityId: string }) {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const notes = commentsOf(p, activityId)
  if (!notes.length) return null
  return (
    <div className="said">
      <h4>{t('said')}</h4>
      <ul>
        {notes.map((n) => {
          const e = p.entities.find((x) => x.id === n.entityId)
          return <li key={n.key} style={{ ['--c' as string]: e?.color }}><i className="dot" /><b>{e ? L(e.short) || L(e.name) : ''}</b><q dir="auto">{n.text}</q></li>
        })}
      </ul>
    </div>
  )
}

/** A camera dialog that adds each scanned answer to the project and stays open for the next person. */
export function ScanSheet({ title, onClose }: { title: string; onClose: () => void }) {
  const { t, L } = useI18n()
  const { update } = useProject()
  const [log, setLog] = useState<{ ok: boolean; text: string; at: number }[]>([])
  const onText = async (text: string) => {
    const d = await decode(text)
    update((x) => {
      const { project, result } = merge(x, d)
      const line = result.ok
        ? { ok: true, text: t('scan_ok').replace('{n}', String(result.people)).replace('{e}', result.entities.map((id) => { const e = project.entities.find((y) => y.id === id); return e ? L(e.short) || L(e.name) : '' }).join(', ')), at: Date.now() }
        : { ok: false, text: t(`scan_${result.reason}` as Key), at: Date.now() }
      // The updater can run twice in development, so the same line is not added twice.
      setLog((l) => (l[0]?.text === line.text && line.at - l[0].at < 400 ? l : [line, ...l].slice(0, 6)))
      return project
    })
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <Scanner onText={onText} />
      {log.length > 0 && <ul className="merge-msgs" role="status">{log.map((m) => <li key={m.at} className={m.ok ? 'ok' : 'bad'}>{m.text}</li>)}</ul>}
      <footer className="row"><div className="spacer" /><button className="btn btn-primary" onClick={onClose}>{t('done')}</button></footer>
    </Sheet>
  )
}

/** The lead's phone: scans each person's code, lets the lead read privately, then hands everything to the laptop. */
export function Collector() {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const [scan, setScan] = useState(false)
  const [send, setSend] = useState<string[] | null>(null)
  const n = people(p)
  return (
    <div className="page collector">
      <div className="page-head">
        <div>
          <h1>{t('col_title')}</h1>
          <p className="muted">{t('col_help')}</p>
        </div>
      </div>
      <div className="col-actions">
        <button className="btn btn-primary big" onClick={() => setScan(true)}>{t('col_scan')}</button>
        <button className="btn btn-quiet big" disabled={!n} onClick={() => bundleCode(p).then(setSend)}>{t('col_send')}</button>
      </div>
      <ul className="hold-ents col-ents">
        {p.entities.map((e) => {
          const k = respondents(p, e.id)
          return <li key={e.id} className={k ? 'on' : ''} style={{ ['--c' as string]: e.color }}><i className="dot" />{L(e.short) || L(e.name)}<b>{k}</b></li>
        })}
      </ul>
      {n > 0 ? <Inbox /> : <p className="muted col-empty">{t('col_empty')}</p>}
      {scan && <ScanSheet title={t('col_scan')} onClose={() => setScan(false)} />}
      {send && (
        <Sheet title={t('col_send')} onClose={() => setSend(null)}>
          <p className="muted">{t('col_sendHelp')}</p>
          <Qr parts={send} label={t('col_send')} />
        </Sheet>
      )}
    </div>
  )
}

/** Shown on a phone that opened the short address: it reads the activity list from the big screen. */
export function JoinScan({ onText, collector }: { onText: (packed: string) => void; collector: boolean }) {
  const { t } = useI18n()
  return (
    <div className="page join-scan">
      <h1>{t(collector ? 'col_title' : 'join_title')}</h1>
      <p className="muted">{t('join_help')}</p>
      <Scanner onText={onText} hint={t('join_hint')} />
    </div>
  )
}
