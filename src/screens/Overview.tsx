import { motion } from 'motion/react'
import { stepsOf, useI18n, useProject, type Screen } from '../App'
import { CountUp } from '../ui'
import { modelFindings } from '../model'
import { finalRoles, isResolved, issues, progressOf, signoffState, statusOf } from '../types'
import type { Key } from '../i18n'

type Step = { id: Exclude<Screen, 'landing' | 'overview'>; pct: number; line: string }

export default function Overview({ go }: { go: (s: Screen) => void }) {
  const { t, L } = useI18n()
  const { project: p } = useProject()
  const f = (k: Key, n: number | string, m?: number | string) => t(k).replace('{n}', String(n)).replace('{m}', String(m ?? ''))

  const nE = p.entities.length
  const nA = p.activities.length
  const ready = nE > 0 && nA > 0
  const claimPct = progressOf(p)
  const complete = p.entities.filter((e) => Object.keys(p.claims[e.id] ?? {}).length === nA && nA > 0).length
  const open = issues(p)
  const resolved = open.filter((a) => isResolved(p, a.id)).length
  const contested = p.activities.filter((a) => statusOf(p, a.id) === 'contested').length
  const signed = p.entities.filter((e) => signoffState(p, e.id) === 'confirmed').length
  const mf = modelFindings(p)
  const captured = ready && claimPct === 100
  const allResolved = captured && resolved === open.length

  const live = p.mode === 'live'
  const nSettled = p.activities.filter((a) => isResolved(p, a.id)).length
  const shown = stepsOf(p)
  const hasRaci = shown.includes('raci')
  const all: Step[] = live ? [
    { id: 'setup', pct: ready ? 100 : nE || nA ? 50 : 0, line: f('ov_setup', nE, nA) },
    { id: 'live', pct: ready ? claimPct : 0, line: f('lv_count', nSettled, nA) },
    { id: 'raci', pct: nE && ready && nSettled === nA ? Math.round((signed / nE) * 100) : 0, line: f('ov_raci', signed, nE) },
    { id: 'model', pct: !p.forums.length ? 0 : mf.length ? 60 : 100, line: p.forums.length ? f('ov_model', p.forums.length, mf.length) : t('ov_noModel') },
  ] : [
    { id: 'setup', pct: ready ? 100 : nE || nA ? 50 : 0, line: f('ov_setup', nE, nA) },
    { id: 'claim', pct: ready ? claimPct : 0, line: f('ov_claim', complete, nE) },
    { id: 'reveal', pct: p.revealedAt ? 100 : 0, line: p.revealedAt ? f('ov_revealed', contested, open.length) : t('ov_hidden') },
    { id: 'resolve', pct: !captured ? 0 : open.length ? Math.round((resolved / open.length) * 100) : 100, line: captured ? f('ov_resolve', resolved, open.length) : t('ov_waiting') },
    { id: 'raci', pct: nE && allResolved ? Math.round((signed / nE) * 100) : 0, line: f('ov_raci', signed, nE) },
    { id: 'model', pct: !p.forums.length ? 0 : mf.length ? 60 : 100, line: p.forums.length ? f('ov_model', p.forums.length, mf.length) : t('ov_noModel') },
  ]
  const steps = all.filter((x) => shown.includes(x.id))
  const total = Math.round(steps.reduce((s, x) => s + x.pct, 0) / steps.length)
  const nextStep = steps.find((s) => s.pct < 100)
  const R = 54
  const C = 2 * Math.PI * R

  return (
    <div className="page wide overview">
      <section className="ov-hero">
        <div className="ov-ring" role="img" aria-label={`${total}%`}>
          <svg viewBox="0 0 128 128">
            <defs>
              <linearGradient id="ovg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#00b8f5" /><stop offset=".5" stopColor="#6c8bff" /><stop offset="1" stopColor="#b56cff" />
              </linearGradient>
            </defs>
            <circle cx="64" cy="64" r={R} className="ov-track" />
            <motion.circle cx="64" cy="64" r={R} className="ov-arc" stroke="url(#ovg)" strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - total / 100) }} transition={{ duration: 1.1, ease: [0.23, 1, 0.32, 1], delay: 0.15 }} />
          </svg>
          <b><CountUp value={total} /><small>%</small></b>
        </div>
        <div className="ov-head">
          <span className="ov-eyebrow">{L(p.client) || t('ov_title')}</span>
          <h1>{L(p.name) || t('untitled')}</h1>
          <p>{nextStep ? t(`ov_next_${nextStep.id}` as Key) : t(hasRaci ? 'ov_next_done' : 'ext_done')}</p>
          <div className="row">
            <button className="btn btn-white" onClick={() => go(nextStep?.id ?? shown[shown.length - 1])}>{nextStep ? `${t('ov_continue')}: ${t(`step_${nextStep.id}` as Key)}` : t(shown.includes('raci') ? 'ov_export' : 'ext_ov')}</button>
          </div>
        </div>
        <dl className="ov-nums">
          <div><dt>{t('ov_entities')}</dt><dd><CountUp value={nE} /></dd></div>
          <div><dt>{t('ov_activities')}</dt><dd><CountUp value={nA} /></dd></div>
          <div><dt>{t('ov_open')}</dt><dd><CountUp value={live ? nA - nSettled : captured ? open.length - resolved : 0} /></dd></div>
          {hasRaci
            ? <div><dt>{t('ov_signed')}</dt><dd><CountUp value={signed} /><small>/{nE}</small></dd></div>
            : <div><dt>{t('ext_settled')}</dt><dd><CountUp value={nSettled} /><small>/{nA}</small></dd></div>}
        </dl>
      </section>

      <ol className="ov-steps">
        {steps.map((s, i) => {
          const state = s.pct >= 100 ? 'done' : s === nextStep ? 'now' : s.pct > 0 ? 'part' : 'todo'
          return (
            <motion.li key={s.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + i * 0.06, duration: 0.35, ease: [0.23, 1, 0.32, 1] }}>
              <button className={`ov-step ov-${state}`} onClick={() => go(s.id)}>
                <span className="ov-n">{state === 'done' ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg> : i + 1}</span>
                <b>{t(`step_${s.id}` as Key)}</b>
                <span className="ov-line">{s.line}</span>
                <span className="ov-bar"><i style={{ inlineSize: `${s.pct}%` }} /></span>
                <span className="ov-state">{t(`ov_state_${state}` as Key)}</span>
              </button>
            </motion.li>
          )
        })}
      </ol>

      {nE > 0 && (
        <section className="ov-entities">
          <h2>{t('ov_entities')}</h2>
          <ul>
            {p.entities.map((e, i) => {
              const n = live ? p.activities.filter((a) => finalRoles(p, a.id)[e.id]).length : Object.keys(p.claims[e.id] ?? {}).length
              const so = signoffState(p, e.id)
              return (
                <motion.li key={e.id} style={{ ['--c' as string]: e.color }} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.45 + i * 0.05, duration: 0.3 }}>
                  <i className="dot" />
                  <b>{L(e.name)}</b>
                  <span className="ov-ebar"><i style={{ inlineSize: `${nA ? (n / nA) * 100 : 0}%` }} /></span>
                  <span className="muted small">{n}/{nA}</span>
                  {hasRaci && <span className={`status so-badge-${so}`}>{t(`so_${so}` as Key)}</span>}
                </motion.li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
