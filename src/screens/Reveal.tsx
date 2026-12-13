import { useState } from 'react'
import { useShared } from '../room'
import { commentsOf, procOf } from '../types'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { CountUp, Logo } from '../ui'
import { NeedsSetup, useI18n, useProject } from '../App'
import { issues, statusOf, type Activity, type Status } from '../types'
import type { Key } from '../i18n'

const tiles: Status[] = ['contested', 'unclaimed', 'noA', 'agreed']

export default function Reveal({ next, toSetup }: { next: () => void; toSetup: () => void }) {
  const { t, L, other } = useI18n()
  const { project: p, update } = useProject()
  const [filter, setFilter] = useShared<Status | 'all'>('reveal.filter', 'all')
  const [preview, setPreview] = useState(false)
  const [flash, setFlash] = useState(false)
  const reveal = () => {
    update((x) => ({ ...x, revealedAt: Date.now() }))
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setFlash(true)
      setTimeout(() => setFlash(false), 1700)
    }
  }
  if (!p.entities.length || !p.activities.length) return <NeedsSetup toSetup={toSetup} />

  const open = issues(p)
  const agreed = p.activities.filter((a) => statusOf(p, a.id) === 'agreed')
  const done = p.entities.filter((e) => Object.keys(p.claims[e.id] ?? {}).length === p.activities.length).length
  const revealed = !!p.revealedAt

  // The room sees nothing until the facilitator reveals.
  if (!revealed && !preview) {
    return (
      <div className="page">
        <div className="curtain">
          <Logo size={72} intro />
          <h1>{t('curtainTitle')}</h1>
          <p className="muted">{t('curtainBody')}</p>
          <p className="submitted"><b>{done}/{p.entities.length}</b> {t('submitted')}</p>
          {done < p.entities.length && <p className="warn">{t('curtainWaiting')}</p>}
          <div className="row center">
            <button className="btn btn-quiet big" onClick={() => setPreview(true)}>{t('previewBtn')}</button>
            <button className="btn btn-primary" onClick={reveal}>{t('revealBtn')}</button>
          </div>
        </div>
      </div>
    )
  }

  const move = (i: number, d: number) =>
    update((x) => {
      const ids = issues(x).map((a) => a.id)
      ;[ids[i], ids[i + d]] = [ids[i + d], ids[i]]
      return { ...x, order: ids }
    })

  const row = (a: Activity, i: number, orderIndex?: number) => {
    const s = statusOf(p, a.id)
    const claimed = p.entities.filter((e) => ['A', 'R'].includes(p.claims[e.id]?.[a.id] ?? ''))
    const phase = p.phases.find((x) => x.id === a.phase)
    return (
      <motion.li key={a.id} layout className={`reveal-row row-${s}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.5), duration: 0.25 }}>
        <div className="reveal-title">
          <span className="tag">{phase ? L(phase.name) : ''}{procOf(p, a) ? ` › ${L(procOf(p, a)!.name)}` : ''}{a.decision && <i className="decision">{t('decision')}</i>}</span>
          <b>{L(a.title)}</b>
          {other(a.title) && <small>{other(a.title)}</small>}
        </div>
        <div className="chips">
          {claimed.length === 0 && <span className="muted small">{t('noClaims')}</span>}
          {claimed.map((e) => {
            const role = p.claims[e.id][a.id]
            return (
              <span key={e.id} className={`chip chip-${role}`} style={{ ['--c' as string]: e.color }}>
                <i className="letter">{role}</i>
                {L(e.short) || L(e.name)}
              </span>
            )
          })}
        </div>
        <div className="row">
          {commentsOf(p, a.id).length > 0 && <span className="status status-said" title={t('said')}>{commentsOf(p, a.id).length} {t('said_n')}</span>}
          <span className={`status status-${s}`}>{t(`st_${s}` as Key)}</span>
          {orderIndex !== undefined && !revealed && (
            <>
              <button className="icon-btn" disabled={orderIndex === 0} onClick={() => move(orderIndex, -1)} aria-label={`${t('moveUp')}: ${L(a.title)}`} title={t('moveUp')}>↑</button>
              <button className="icon-btn" disabled={orderIndex === open.length - 1} onClick={() => move(orderIndex, 1)} aria-label={`${t('moveDown')}: ${L(a.title)}`} title={t('moveDown')}>↓</button>
            </>
          )}
        </div>
      </motion.li>
    )
  }

  const count = (s: Status) => p.activities.filter((a) => statusOf(p, a.id) === s).length
  const showOpen = open.filter((a) => filter === 'all' || statusOf(p, a.id) === filter)
  const showAgreed = filter === 'all' || filter === 'agreed' ? agreed : []

  return (
    <div className="page">
      {flash && createPortal(
        <div className="reveal-flash" aria-hidden="true">
          <Logo size={150} intro />
          <b>{t('revealing')}</b>
        </div>,
        document.body,
      )}
      {!revealed && (
        <div className="preview-banner" role="status">
          <b>{t('previewBanner')}</b>
          <span>{t('previewHelp')}</span>
          <div className="spacer" />
          <button className="btn btn-quiet" onClick={() => setPreview(false)}>{t('hidePreview')}</button>
        </div>
      )}
      <div className="page-head">
        <div>
          <h1>{t('revealTitle')}</h1>
          <p className="muted">{t('revealHelp')}</p>
        </div>
        {revealed ? (
          <div className="row">
            <button className="btn btn-quiet" onClick={() => { setPreview(false); update((x) => ({ ...x, revealedAt: undefined })) }}>{t('hideAgain')}</button>
            <button className="btn btn-primary" onClick={next}>{t('toResolve')}</button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={reveal}>{t('revealBtn')}</button>
        )}
      </div>

      <p className="submitted"><b>{done}/{p.entities.length}</b> {t('submitted')}</p>

      <div className="tiles">
        {tiles.map((s) => (
          <button key={s} className={`tile tile-${s} ${filter === s ? 'on' : ''}`} onClick={() => setFilter(filter === s ? 'all' : s)} aria-pressed={filter === s}>
            <span className="tile-n"><CountUp value={count(s)} /></span>
            <b>{t(`st_${s}` as Key)}</b>
            <span className="muted small">{t(`st_${s}_d` as Key)}</span>
          </button>
        ))}
      </div>

      {open.length === 0 && <div className="blank"><p>{t('nothingOpen')}</p></div>}
      {showOpen.length > 0 && (
        <>
          <h3 className="list-head">{t('discussOrder')}</h3>
          <ul className="reveal-list">{showOpen.map((a, i) => row(a, i, filter === 'all' ? i : undefined))}</ul>
        </>
      )}
      {showAgreed.length > 0 && (
        <>
          <h3 className="list-head">{t('queueAgreed')}</h3>
          <ul className="reveal-list">{showAgreed.map((a, i) => row(a, showOpen.length + i))}</ul>
        </>
      )}
    </div>
  )
}
