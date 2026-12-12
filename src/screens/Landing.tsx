import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import heroImg from '../assets/hero.webp'
import layersImg from '../assets/layers.webp'
import { useI18n } from '../App'
import { makeSample } from '../sample'
import { deleteProject, isPersistent, listProjects, parseProjectFile, saveProject } from '../store'
import { bi, blankProject, progressOf, stageOf, type Project } from '../types'
import type { Key } from '../i18n'
import { Logo } from '../ui'
import { fileKind, parseInvite } from '../share'
import { importRaci, sheetRows } from '../importRaci'

const floaters = [
  { role: 'A', title: bi('Approve programme charter', 'اعتماد ميثاق البرنامج'), who: bi('Ministry', 'الوزارة') },
  { role: 'R', title: bi('Procure technology vendors', 'التعاقد مع موردي التقنية'), who: bi('Shared Services', 'الخدمات المشتركة') },
  { role: 'C', title: bi('Classify and protect data', 'تصنيف البيانات وحمايتها'), who: bi('Data Authority', 'هيئة البيانات') },
]

/** Fades a block up the first time it scrolls into view. */
function Rise({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, transform: 'translateY(26px)' }} whileInView={{ opacity: 1, transform: 'translateY(0px)' }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.7, delay, ease: [0.23, 1, 0.32, 1] }}>
      {children}
    </motion.div>
  )
}

type T = (k: Key) => string
/** Small looping scenes that show each step. Decorative, so they are hidden from screen readers. */
const vignettes: ((t: T) => ReactNode)[] = [
  () => (
    <>
      <span className="vl vl-a">A</span><span className="vl vl-r">R</span><span className="vl vl-n">×</span>
      <i className="vc vc1" /><i className="vc vc2" /><i className="vc vc3" />
    </>
  ),
  (t) => (
    <>
      <div className="vrow"><b className="ch ch-a c1">A</b><b className="ch ch-a c2 clash">A</b></div>
      <div className="vrow"><b className="ch ch-a c3">A</b><b className="ch ch-r c4">R</b></div>
      <div className="vrow"><b className="ch ch-r c5">R</b><b className="ch ch-r c1">R</b></div>
      <span className="vcurtain">{t('vg_hidden')}</span>
    </>
  ),
  (t) => (
    <>
      <div className="vrow big"><b className="ch ch-a c1">A</b><span className="swap"><b className="ch ch-a c2">A</b><b className="ch ch-r c2">R</b></span><b className="ch ch-c c4">C</b></div>
      <span className="vok"><i>✓</i>{t('vg_one')}</span>
    </>
  ),
  () => (
    <>
      <div className="vgrid">{Array.from({ length: 20 }, (_, i) => <i key={i} className={`g g${'ARCI '.charAt([0, 1, 4, 2, 4, 4, 0, 1, 4, 3, 1, 4, 0, 2, 4, 3, 4, 1, 0, 4][i])}`.trim()} style={{ ['--i' as string]: i }} />)}</div>
      <div className="vfiles"><b className="fx">XLSX</b><b className="fw">DOCX</b><b className="fp">PPTX</b></div>
    </>
  ),
]

const ico = (d: string) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
const icons = [
  ico('M3 5h18M3 12h18M3 19h18M9 5v14M15 5v14'),
  ico('M5 4h10l4 4v12H5zM14 4v5h5M8 13h8M8 17h5'),
  ico('M12 3v4M12 17v4M5 12H3M21 12h-2M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM6 6l1.5 1.5M18 6l-1.5 1.5'),
  ico('M12 3v12M7 10l5 5 5-5M4 20h16'),
]

const pic = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const pillarIcons = [
  <svg {...pic}><circle cx="12" cy="5" r="2.2" /><circle cx="5.5" cy="18" r="2.2" /><circle cx="18.5" cy="18" r="2.2" /><path d="M12 7.2V12M12 12l-5.2 4M12 12l5.2 4" /></svg>,
  <svg {...pic}><path d="M12 2.8 4.5 5.6v5.6c0 4.6 3.1 8.1 7.5 9.9 4.4-1.800 7.5-5.300 7.5-9.900V5.600L12 2.800Z" /><path d="m8.800 12 2.300 2.300 4.200-4.600" /></svg>,
  <svg {...pic}><circle cx="8" cy="8" r="3" /><circle cx="16.500" cy="9.500" r="2.500" /><path d="M2.500 19c.400-3.200 2.600-5 5.500-5s5.100 1.800 5.500 5M14.500 14.300c.600-.200 1.300-.300 2-.300 2.500 0 4.400 1.500 4.900 4.200" /></svg>,
  <svg {...pic}><rect x="3" y="3.500" width="7" height="6" rx="1.500" /><rect x="14" y="14.500" width="7" height="6" rx="1.500" /><path d="M6.500 9.500V14a3.500 3.500 0 0 0 3.500 3.500h4" /></svg>,
  <svg {...pic}><circle cx="12" cy="12" r="3" /><path d="M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500" /></svg>,
]

export default function Landing({ open }: { open: (p: Project) => void }) {
  const { t, L, date } = useI18n()
  const words = t('heroTitle').split(' ')
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [persistent, setPersistent] = useState(true)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = () => listProjects().then(setProjects)
  useEffect(() => {
    refresh()
    isPersistent().then(setPersistent)
  }, [])

  const create = async (p: Project) => {
    await saveProject(p)
    open(p)
  }
  const openSample = () => {
    const existing = projects?.find((p) => p.sample)
    return existing ? open(existing) : create(makeSample())
  }
  const onFile = async (f: File | undefined) => {
    if (!f) return
    setError('')
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const base = blankProject()
        const name = f.name.replace(/\.xlsx$/i, '').replace(/\s*-\s*RACI$/i, '')
        try {
          await create({ ...importRaci(await sheetRows(f), { ...base, phases: [] }).project, name: /[\u0600-\u06FF]/.test(name) ? bi('', name) : bi(name, '') })
        } catch {
          setError(t('raciBad'))
        }
        if (fileRef.current) fileRef.current.value = ''
        return
      }
      const text = await f.text()
      const kind = fileKind(text)
      if (kind === 'claims') setError(t('claimsOnLanding'))
      else await create(kind === 'invite' ? parseInvite(text) : parseProjectFile(text))
    } catch {
      setError(t('badFile'))
    }
    if (fileRef.current) fileRef.current.value = ''
  }
  const remove = async (p: Project) => {
    if (!confirm(t('confirmDelete'))) return
    await deleteProject(p.id)
    refresh()
  }

  return (
    <div className="landing">
      <section
        className="hero"
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return
          const r = e.currentTarget.getBoundingClientRect()
          e.currentTarget.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3))
          e.currentTarget.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3))
        }}
      >
        <img className="hero-bg" src={heroImg} alt="" aria-hidden="true" />
        <div className="hero-fx" aria-hidden="true">
          <b className="hero-sweep" />
          {Array.from({ length: 22 }, (_, i) => (
            <i key={i} style={{ ['--x' as string]: `${42 + ((i * 37) % 56)}%`, ['--d' as string]: `${7 + (i % 6) * 1.7}s`, ['--w' as string]: `${-((i * 1.9) % 11)}s`, ['--s' as string]: `${2 + (i % 3)}px` }} />
          ))}
        </div>
        <div className="hero-text">
          <span className="eyebrow"><i />{t('eyebrow')}</span>
          <h1>
            {words.map((w, i) => (
              <span key={i} className={`w ${i === words.length - 1 ? 'hl' : ''}`} style={{ ['--i' as string]: i }}>{w}{i < words.length - 1 ? '\u00A0' : ''}</span>
            ))}
          </h1>
          <p className="hero-tag">{t('heroTag')}</p>
          <p>{t('heroBody')}</p>
          <div className="hero-actions">
            <button className="btn btn-white" onClick={() => create(blankProject())}>{t('newProject')}</button>
            <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>{t('openFile')}</button>
            <button className="btn btn-ghost" onClick={openSample}>{t('trySample')}</button>
            <input ref={fileRef} type="file" accept=".json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          {error && <p className="hero-error" role="alert">{error}</p>}
          <ol className="flow" aria-hidden="true">
            {(['claim', 'reveal', 'resolve', 'raci', 'model'] as const).map((k, i) => (
              <li key={k} style={{ ['--i' as string]: i }}><b>{i + 1}</b>{t(`step_${k}` as Key)}</li>
            ))}
          </ol>
        </div>
        <div className="hero-art" aria-hidden="true">
          {floaters.map((f, i) => (
            <div key={f.title.en} className={`float-card f${i}`}>
              <i className={`rc rc-${f.role}`}>{f.role}</i>
              <span><b>{L(f.title)}</b><small>{L(f.who)}</small></span>
            </div>
          ))}
        </div>
      </section>

      <section className="page land-projects">
        {!!projects?.length && <h2>{t('yourProjects')}</h2>}
        <div className="projects">
          {projects?.map((p) => {
            const stage = stageOf(p)
            return (
              <article key={p.id} className="project">
                <button className="project-main" onClick={() => open(p)}>
                  <span className={`stage stage-${p.guest ? 'guest' : stage}`}>{p.guest ? t('guestBadge') : t(`stage_${stage}` as Key)}</span>
                  <b>{L(p.name) || t('untitled')}</b>
                  <span className="muted">{L(p.client) || ' '}</span>
                  <span className="bar"><i style={{ inlineSize: `${progressOf(p)}%` }} /></span>
                  <span className="muted small">{t('lastEdited')}: {date(p.updatedAt)}</span>
                </button>
                <button className="project-del" onClick={() => remove(p)} aria-label={`${t('delete')}: ${L(p.name) || t('untitled')}`} title={t('delete')}>×</button>
              </article>
            )
          })}
        </div>
        <p className="privacy">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 2 3.5V8c0 3.4 2.5 6 6 7 3.5-1 6-3.6 6-7V3.5L8 1Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          {t('privacy')}
        </p>
        {!persistent && <p className="warn">{t('notPersistent')}</p>}
      </section>

      <section className="land-sec">
        <Rise><header className="sec-head"><h2>{t('pil_title')}</h2><p>{t('pil_sub')}</p></header></Rise>
        <div className="pil-grid">
          {[1, 2, 3, 4, 5].map((n, i) => (
            <Rise key={n} delay={i * 0.07}>
              <article className="out-card pil-card">
                <span className="pil-ic">{pillarIcons[i]}</span>
                <h3>{t(`pil${n}_t` as Key)}</h3>
                <p>{t(`pil${n}_b` as Key)}</p>
              </article>
            </Rise>
          ))}
        </div>
      </section>

      <section className="land-sec">
        <Rise><header className="sec-head"><h2>{t('how_title')}</h2><p>{t('how_sub')}</p></header></Rise>
        <div className="how-grid">
          {[1, 2, 3, 4].map((n, i) => (
            <Rise key={n} delay={i * 0.08}>
              <article className="how-card">
                <div className={`vg vg${n}`} aria-hidden="true">{vignettes[n - 1](t)}</div>
                <span className="how-n">{n}</span>
                <h3>{t(`how${n}_t` as Key)}</h3>
                <p>{t(`how${n}_b` as Key)}</p>
              </article>
            </Rise>
          ))}
        </div>
      </section>

      <section className="land-sec">
        <Rise><header className="sec-head"><h2>{t('out_title')}</h2><p>{t('out_sub')}</p></header></Rise>
        <div className="out-grid">
          {[1, 2, 3, 4].map((n, i) => (
            <Rise key={n} delay={i * 0.06}>
              <article className="out-card">
                <span className="out-ico" aria-hidden="true">{icons[n - 1]}</span>
                <h3>{t(`out${n}_t` as Key)}</h3>
                <p>{t(`out${n}_b` as Key)}</p>
              </article>
            </Rise>
          ))}
        </div>
      </section>

      <section className="land-sec trust">
        <Rise><header className="sec-head"><h2>{t('trust_title')}</h2></header></Rise>
        <div className="trust-grid">
          {[1, 2, 3, 4].map((n, i) => (
            <Rise key={n} delay={i * 0.06}>
              <div className="trust-item">
                <h3>{t(`trust${n}_t` as Key)}</h3>
                <p>{t(`trust${n}_b` as Key)}</p>
              </div>
            </Rise>
          ))}
        </div>
      </section>

      <section className="land-cta">
        <img src={layersImg} alt="" aria-hidden="true" />
        <Rise>
          <h2>{t('cta_title')}</h2>
          <p>{t('cta_sub')}</p>
          <div className="hero-actions">
            <button className="btn btn-white" onClick={openSample}>{t('trySample')}</button>
            <button className="btn btn-ghost" onClick={() => create(blankProject())}>{t('newProject')}</button>
          </div>
        </Rise>
      </section>
      <footer className="land-foot"><Logo size={22} />{t('footer')}</footer>
    </div>

  )
}
