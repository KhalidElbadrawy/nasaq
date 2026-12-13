import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { type Bi, type Lang, type Project, prune, extentOf } from './types'
import { dict, type Key } from './i18n'
import { downloadProject, listProjects, saveProject } from './store'
import { fromOutline, unpack } from './codes'
import { isRoom, listen, sendScroll, sendState, setOnHello, type RoomState } from './room'
import Live from './screens/Live'
import { Collector, Holding, JoinScan } from './screens/Collect'
import Landing from './screens/Landing'
import Setup from './screens/Setup'
import Claim from './screens/Claim'
import Reveal from './screens/Reveal'
import Resolve from './screens/Resolve'
import Raci from './screens/Raci'
import Model from './screens/Model'
import Overview from './screens/Overview'
import { Ink, Logo } from './ui'
import { modelFindings } from './model'
import { Assistant } from './assistant/Assistant'
import { isResolved, issues, progressOf, signoffState } from './types'

export type Screen = 'landing' | 'overview' | 'setup' | 'claim' | 'reveal' | 'resolve' | 'raci' | 'model' | 'live'

type Ctx = {
  lang: Lang
  t: (k: Key) => string
  /** Text in the current language, falling back to the other one if it is blank. */
  L: (b: Bi) => string
  /** Text in the other language, or '' if it is blank or identical. */
  other: (b: Bi) => string
  date: (ms: number, withTime?: boolean) => string
}
const I18n = createContext<Ctx>(null!)
export const useI18n = () => useContext(I18n)

type PCtx = { project: Project; update: (fn: (p: Project) => Project) => void }
const ProjectCtx = createContext<PCtx>(null!)
export const useProject = () => useContext(ProjectCtx)

const privateSteps: Screen[] = ['setup', 'claim', 'reveal', 'resolve', 'raci', 'model']
const liveSteps: Screen[] = ['setup', 'live', 'raci', 'model']
export const stepsOf = (p: Project | null) => {
  const ext = extentOf(p)
  return (p?.mode === 'live' ? liveSteps : privateSteps).filter((s) => (s !== 'model' || ext === 'model') && (s !== 'raci' || ext !== 'positions'))
}

export default function App() {
  const [lang, setLang] = useState<Lang>('en')
  const [screen, setScreen] = useState<Screen>('landing')
  const [project, setProject] = useState<Project | null>(null)
  const [saved, setSaved] = useState(true)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const t = localStorage.getItem('madar-theme')
      if (t === 'light' || t === 'dark') return t
    } catch { /* storage blocked */ }
    return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('madar-theme', theme) } catch { /* storage blocked */ }
  }, [theme])
  const [present, setPresent] = useState(false)
  useEffect(() => {
    const on = () => {
      const fs = !!document.fullscreenElement
      setPresent(fs)
      document.documentElement.classList.toggle('present', fs)
    }
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const togglePresent = () => {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }
  const [splash, setSplash] = useState(() => !isRoom && !/^#[jc](=|$)/.test(location.hash) && (typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches))
  const [join, setJoin] = useState<'' | 'j' | 'c'>('')
  useEffect(() => {
    const h = setTimeout(() => setSplash(false), 1900)
    // A soft light follows the pointer across cards.
    const move = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('.ov-step, .tile, .forum-card, .signoff, .struct-card, .project, .out-card, .how-card, .panel, .lane, .deck') as HTMLElement | null
      if (!el) return
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${e.clientX - r.left}px`)
      el.style.setProperty('--my', `${e.clientY - r.top}px`)
    }
    document.addEventListener('pointermove', move, { passive: true })
    return () => { clearTimeout(h); document.removeEventListener('pointermove', move) }
  }, [])
  const latest = useRef<Project | null>(null)
  latest.current = project

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    document.title = dict[lang].appName
  }, [lang])

  // A phone that scanned a room code arrives with the project outline in the address.
  const joinWith = async (packed: string, collector: boolean) => {
    try {
      const fresh = fromOutline(await unpack(packed), collector)
      const mine = (await listProjects()).find((x) => x.guest?.projectId === fresh.guest!.projectId && !!x.guest.collector === collector)
      const p = mine ?? fresh
      if (!mine) await saveProject(p)
      setJoin('')
      setProject(p)
      setScreen('claim')
    } catch { setJoin('') }
  }
  useEffect(() => {
    const m = /^#([jc])(?:=(.+))?$/.exec(location.hash)
    if (!m) return
    history.replaceState(null, '', location.pathname + location.search)
    if (m[2]) joinWith(m[2], m[1] === 'c')
    else setJoin(m[1] as 'j' | 'c')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The room display follows the lead's window.
  useEffect(() => {
    if (!isRoom) return
    document.documentElement.classList.add('room')
    return listen(
      (s: RoomState) => { setProject(s.project); setScreen(s.screen as Screen); setLang(s.lang); setTheme(s.theme) },
      (y) => window.scrollTo({ top: y * Math.max(0, document.documentElement.scrollHeight - innerHeight), behavior: 'smooth' }),
    )
  }, [])
  useEffect(() => {
    if (isRoom) return
    const push = () => sendState({ project: latest.current, screen, lang, theme, scroll: 0 })
    push()
    setOnHello(push)
    return () => setOnHello(null)
  }, [project, screen, lang, theme])
  useEffect(() => {
    if (isRoom) return
    let h = 0
    const on = () => { clearTimeout(h); h = window.setTimeout(() => sendScroll(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)), 60) }
    addEventListener('scroll', on, { passive: true })
    return () => { removeEventListener('scroll', on); clearTimeout(h) }
  }, [])

  // Auto-save shortly after every change.
  useEffect(() => {
    if (!project || isRoom) return
    setSaved(false)
    const h = setTimeout(() => saveProject(project).then(() => setSaved(true)), 250)
    return () => clearTimeout(h)
  }, [project])

  const o: Lang = lang === 'ar' ? 'en' : 'ar'
  const ctx: Ctx = {
    lang,
    t: (k) => dict[lang][k],
    L: (b) => b[lang] || b[o],
    other: (b) => (b[lang] && b[o] && b[o] !== b[lang] ? b[o] : ''),
    date: (ms, withTime) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(ms),
  }

  const openProject = (p: Project) => {
    setProject(p)
    setScreen(p.guest ? 'claim' : p.entities.length && p.activities.length ? 'overview' : 'setup')
    setJoin('')
  }
  const goHome = async () => {
    if (latest.current) await saveProject(latest.current)
    setProject(null)
    setScreen('landing')
  }
  const update = (fn: (p: Project) => Project) => { if (!isRoom) setProject((p) => (p ? prune({ ...fn(p), updatedAt: Date.now() }) : p)) }
  const steps = stepsOf(project)
  const collector = !!project?.guest?.collector
  // The big screen never shows a position before the reveal.
  const roomHold = isRoom && !!project && project.mode !== 'live' && !project.revealedAt && !['overview', 'setup'].includes(screen)

  const stepDone = (() => {
    const p = project
    if (!p) return steps.map(() => false)
    const ready = p.entities.length > 0 && p.activities.length > 0
    const captured = ready && progressOf(p) === 100
    const settled = captured && issues(p).every((a) => isResolved(p, a.id))
    const done: Partial<Record<Screen, boolean>> = {
      setup: ready, live: settled, claim: captured, reveal: ready && !!p.revealedAt, resolve: settled,
      raci: settled && p.entities.every((e) => signoffState(p, e.id) === 'confirmed'), model: p.forums.length > 0 && modelFindings(p).length === 0,
    }
    return steps.map((s) => !!done[s])
  })()

  return (
    <I18n.Provider value={ctx}>
      {splash && (
        <div className="splash" aria-hidden="true">
          <Logo size={132} intro />
          <b>{lang === 'ar' ? 'نسق' : <>nasaq<i>.</i></>}</b>
          <span>{ctx.t('heroTag')}</span>
        </div>
      )}
      <header className={`topbar ${project ? '' : 'on-dark'}`}>
        <button className="brand" onClick={goHome}>
          <Logo size={30} />
          <span className="wordmark">{lang === 'ar' ? 'نسق' : <>nasaq<i>.</i></>}</span>
        </button>
        {project && (
          <div className="crumb">
            <button className="link-light" onClick={goHome}>{ctx.t('home')}</button>
            <span aria-hidden="true">/</span>
            <span>{ctx.L(project.name) || ctx.t('untitled')}</span>
          </div>
        )}
        <div className="spacer" />
        {project?.sample && <span className="pill-light">{ctx.t('sample')}</span>}
        {project?.guest && <span className="pill-light">{ctx.t(collector ? 'col_badge' : 'guestBadge')}</span>}
        {isRoom && <span className="pill-light">{ctx.t('room_badge')}</span>}
        {(isRoom || (project && !project.guest)) && (
          <button className="theme-btn" onClick={togglePresent} aria-pressed={present} aria-label={ctx.t(present ? 'presentExit' : 'present')} title={ctx.t(present ? 'presentExit' : 'present')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{present ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg>
          </button>
        )}
        {project && !isRoom && (
          <button className="theme-btn theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={ctx.t(theme === 'dark' ? 'themeLight' : 'themeDark')} title={ctx.t(theme === 'dark' ? 'themeLight' : 'themeDark')}>
            {theme === 'dark'
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></svg>
              : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>}
          </button>
        )}
        {!isRoom && <div className="lang" role="group" aria-label="Language">
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
          <button className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')}>عربي</button>
        </div>}
      </header>

      {project && !project.guest && (
        <nav className="stepper" aria-label={ctx.t('stagesLabel')}>
          <button className={`step-home ${screen === 'overview' ? 'on' : ''}`} onClick={() => setScreen('overview')} aria-label={ctx.t('step_overview')} title={ctx.t('step_overview')} aria-current={screen === 'overview' ? 'step' : undefined}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12.5 9 5 9-5" /><path d="m3 16.5 9 5 9-5" /></svg>
            {screen === 'overview' && <Ink id="step-ink" />}
          </button>
          {steps.map((s, i) => (
            <button key={s} className={`step ${screen === s ? 'on' : ''} ${stepDone[i] ? 'done' : ''}`} onClick={() => setScreen(s)} aria-current={screen === s ? 'step' : undefined}>
              <span className="step-n">{stepDone[i] ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg> : i + 1}</span>
              {ctx.t(`step_${s}` as Key)}
              {screen === s && <Ink id="step-ink" />}
            </button>
          ))}
          <i className="step-rail" aria-hidden="true" style={{ ['--p' as string]: stepDone.filter(Boolean).length / steps.length }} />
          <div className="spacer" />
          <span className={`save-state ${saved ? 'ok' : ''}`} role="status">{ctx.t(saved ? 'saved' : 'saving')}</span>
          <button className="btn btn-quiet" onClick={() => downloadProject(project)}>{ctx.t('saveFile')}</button>
        </nav>
      )}

      <main>
        {isRoom && !project ? (
          <div className="page"><div className="curtain"><Logo size={72} intro /><h1>{ctx.t('room_wait')}</h1><p className="muted">{ctx.t('room_waitHelp')}</p></div></div>
        ) : join && !project ? (
          <JoinScan collector={join === 'c'} onText={(x) => joinWith(x, join === 'c')} />
        ) : !project || screen === 'landing' ? (
          <Landing open={openProject} />
        ) : roomHold ? (
          <ProjectCtx.Provider value={{ project, update }}><div className="page wide"><Holding /></div></ProjectCtx.Provider>
        ) : collector ? (
          <ProjectCtx.Provider value={{ project, update }}><Collector /></ProjectCtx.Provider>
        ) : (
          <ProjectCtx.Provider value={{ project, update }}>
            {screen === 'overview' && !project.guest && <Overview go={setScreen} />}
            {screen === 'setup' && !project.guest && <Setup next={() => setScreen(project.mode === 'live' ? 'live' : 'claim')} />}
            {screen === 'live' && !project.guest && <Live next={() => setScreen('raci')} toSetup={() => setScreen('setup')} />}
            {(screen === 'claim' || project.guest) && <Claim next={() => setScreen('reveal')} toSetup={() => setScreen('setup')} />}
            {screen === 'reveal' && !project.guest && <Reveal next={() => setScreen('resolve')} toSetup={() => setScreen('setup')} />}
            {screen === 'resolve' && !project.guest && <Resolve next={() => setScreen('raci')} toSetup={() => setScreen('setup')} />}
            {screen === 'raci' && !project.guest && <Raci toSetup={() => setScreen('setup')} />}
            {screen === 'model' && !project.guest && <Model toSetup={() => setScreen('setup')} />}
            {!project.guest && <Assistant screen={screen} />}
          </ProjectCtx.Provider>
        )}
      </main>
    </I18n.Provider>
  )
}

/** Shown on workshop screens when the project has no entities or no activities yet. */
export function NeedsSetup({ toSetup }: { toSetup: () => void }) {
  const { t } = useI18n()
  return (
    <div className="page">
      <div className="blank">
        <p>{t('setupIncomplete')}</p>
        <button className="btn btn-primary" onClick={toSetup}>{t('goSetup')}</button>
      </div>
    </div>
  )
}
