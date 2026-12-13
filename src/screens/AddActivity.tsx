import { useState } from 'react'
import { useI18n, useProject } from '../App'
import { Sheet } from '../qr'
import { isRoom } from '../room'
import { bi, uid, type Activity, type Phase, type Process } from '../types'

const NEW = '+new'

/**
 * Adds an activity in the middle of a session, without leaving the screen the room is looking at.
 * The new activity goes right after `after` and is selected at once.
 */
export function AddActivity({ after, onAdded, className = 'btn btn-quiet' }: { after?: Activity; onAdded: (id: string) => void; className?: string }) {
  const { t, L, lang } = useI18n()
  const { project: p, update } = useProject()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [phase, setPhase] = useState('')
  const [proc, setProc] = useState('')
  const [decision, setDecision] = useState(false)
  const [newPhase, setNewPhase] = useState('')
  const [newProc, setNewProc] = useState('')
  if (isRoom) return null

  const start = () => {
    setTitle('')
    setPhase(after?.phase ?? p.phases[0]?.id ?? NEW)
    setProc(after?.process ?? '')
    setDecision(false)
    setNewPhase('')
    setNewProc('')
    setOpen(true)
  }
  const procs = (p.processes ?? []).filter((x) => x.phase === phase)
  const name = (text: string) => (lang === 'ar' ? bi('', text) : bi(text, ''))
  // A new phase or process needs its name before the activity can be added.
  const ready = !!title.trim() && (phase !== NEW || !!newPhase.trim()) && (proc !== NEW || !!newProc.trim())
  const add = () => {
    if (!ready) return
    const ph: Phase | undefined = phase === NEW ? { id: uid(), name: name(newPhase.trim()) } : undefined
    const phaseId = ph?.id ?? phase
    const pr: Process | undefined = proc === NEW ? { id: uid(), phase: phaseId, name: name(newProc.trim()) } : undefined
    const a: Activity = { id: uid(), phase: phaseId, process: pr?.id ?? (procs.some((x) => x.id === proc) ? proc : undefined), title: name(title.trim()), decision }
    update((x) => {
      const at = after ? x.activities.findIndex((y) => y.id === after.id) : -1
      const list = [...x.activities]
      list.splice(at < 0 ? list.length : at + 1, 0, a)
      return { ...x, phases: ph ? [...x.phases, ph] : x.phases, processes: pr ? [...(x.processes ?? []), pr] : x.processes, activities: list }
    })
    setOpen(false)
    onAdded(a.id)
  }

  return (
    <>
      <button className={className} onClick={start}>+ {t('addActivity')}</button>
      {open && (
        <Sheet title={t('addActivity')} onClose={() => setOpen(false)}>
          <form className="add-act" onSubmit={(e) => { e.preventDefault(); add() }}>
            <label><span>{t('activity')}</span><input autoFocus dir={lang === 'ar' ? 'rtl' : 'ltr'} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="add-act-row">
              <label><span>{t('phase')}</span>
                <select value={phase} onChange={(e) => { setPhase(e.target.value); setProc('') }}>
                  {p.phases.map((ph) => <option key={ph.id} value={ph.id}>{L(ph.name) || t('phaseName')}</option>)}
                  <option value={NEW}>+ {t('newPhase')}</option>
                </select>
                {phase === NEW && <input autoFocus dir={lang === 'ar' ? 'rtl' : 'ltr'} value={newPhase} placeholder={t('phaseName')} aria-label={t('phaseName')} onChange={(e) => setNewPhase(e.target.value)} />}
              </label>
              <label><span>{t('process')}</span>
                <select value={proc} onChange={(e) => setProc(e.target.value)}>
                  <option value="">{t('noProcess')}</option>
                  {procs.map((x) => <option key={x.id} value={x.id}>{L(x.name) || t('processName')}</option>)}
                  <option value={NEW}>+ {t('newProcess')}</option>
                </select>
                {proc === NEW && <input autoFocus dir={lang === 'ar' ? 'rtl' : 'ltr'} value={newProc} placeholder={t('processName')} aria-label={t('processName')} onChange={(e) => setNewProc(e.target.value)} />}
              </label>
              <label className="check"><input type="checkbox" checked={decision} onChange={(e) => setDecision(e.target.checked)} />{t('decision')}</label>
            </div>
            <div className="row"><div className="spacer" /><button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>{t('close')}</button><button type="submit" className="btn btn-primary" disabled={!ready}>{t('addActivity')}</button></div>
          </form>
        </Sheet>
      )}
    </>
  )
}
