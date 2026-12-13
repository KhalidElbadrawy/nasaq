import { useEffect, useRef, useState } from 'react'
import { useI18n, useProject, type Screen } from '../App'
import type { Key } from '../i18n'
import { isRoom } from '../room'
import type { Lang, Project, Role } from '../types'
import { applyChanges, applyModel, applyOption, applyScope, applyTranslations, focus, runTool, type Proposal } from './tools'

const URL_KEY = 'nasaq.assistant.url'
const endpoint = () => { try { return localStorage.getItem(URL_KEY) || 'https://nasaq-translate.onrender.com/assistant' } catch { return 'https://nasaq-translate.onrender.com/assistant' } }
const MAX_STEPS = 8

type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; [k: string]: unknown }
type Msg = { role: 'user' | 'assistant'; content: string | Block[] }
type Item =
  | { id: number; kind: 'user' | 'bot' | 'error'; text: string }
  | { id: number; kind: 'card'; proposal: Proposal; state: 'open' | 'applied' | 'dismissed'; picked?: number; off?: Record<number, true> }

type Chip = { key: string; send: boolean; on: Screen[] }
const chips: Chip[] = [
  { key: 'draft', send: false, on: ['setup'] },
  { key: 'clean', send: true, on: ['setup'] },
  { key: 'translate', send: true, on: ['setup', 'raci', 'model'] },
  { key: 'explain', send: true, on: ['live', 'resolve'] },
  { key: 'options', send: true, on: ['live', 'resolve'] },
  { key: 'note', send: false, on: ['live', 'resolve'] },
  { key: 'open', send: true, on: ['overview', 'claim', 'reveal', 'live', 'resolve'] },
  { key: 'review', send: true, on: ['raci', 'overview'] },
  { key: 'model', send: true, on: ['model'] },
  { key: 'summary', send: true, on: ['raci', 'model', 'overview'] },
  { key: 'method', send: true, on: ['setup', 'claim', 'reveal'] },
]

/** Paragraphs, "- " lists and **bold**: all the formatting the assistant is asked to use. */
function Rich({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith('**') && x.endsWith('**') ? <strong key={i}>{x.slice(2, -2)}</strong> : x))
  return (
    <>
      {text.trim().split(/\n{2,}/).map((blk, i) => {
        const lines = blk.split('\n')
        const list = lines.filter((l) => /^\s*[-•]\s+/.test(l))
        if (list.length && list.length === lines.length) return <ul key={i}>{list.map((l, j) => <li key={j}>{bold(l.replace(/^\s*[-•]\s+/, ''))}</li>)}</ul>
        return <p key={i}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{bold(l)}</span>)}</p>
      })}
    </>
  )
}

export function Assistant({ screen }: { screen: Screen }) {
  const { t, L, lang } = useI18n()
  const { project: p, update } = useProject()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState('')
  const [text, setText] = useState('')
  const msgs = useRef<Msg[]>([])
  const live = useRef(p)
  live.current = p
  const seq = useRef(0)
  const run = useRef(0)
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  const reset = () => { run.current++; msgs.current = []; setItems([]); setBusy('') }
  useEffect(reset, [p.id])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [items, busy])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open])

  // On a wide screen the page moves aside, so the panel never covers a button.
  useEffect(() => {
    document.documentElement.classList.toggle('ai-open', open)
    return () => document.documentElement.classList.remove('ai-open')
  }, [open])

  if (isRoom || p.guest) return null

  const add = (x: Record<string, unknown>) => setItems((l) => [...l, { ...x, id: ++seq.current } as Item])
  const patch = (id: number, x: Partial<Extract<Item, { kind: 'card' }>>) => setItems((l) => l.map((y) => (y.id === id && y.kind === 'card' ? { ...y, ...x } : y)))

  const send = async (raw: string) => {
    const q = raw.trim()
    if (!q || busy) return
    setText('')
    add({ kind: 'user', text: q })
    const a = focus.activityId && ['live', 'resolve'].includes(screen) ? live.current.activities.find((x) => x.id === focus.activityId) : undefined
    const ctx = `<context>language: ${lang === 'ar' ? 'Arabic' : 'English'}; screen: ${screen}${a ? `; activity_on_screen: ${a.id} "${L(a.title)}"` : ''}</context>`
    msgs.current = [...msgs.current, { role: 'user', content: `${q}\n\n${ctx}` }]
    const mine = ++run.current
    setBusy(t('ai_working'))
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const res = await fetch(endpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: msgs.current }), signal: AbortSignal.timeout(170_000) })
        if (mine !== run.current) return
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(String(body.error || 'upstream'))
        const content: Block[] = Array.isArray(body.content) ? body.content : []
        msgs.current = [...msgs.current, { role: 'assistant', content }]
        const said = content.filter((b) => b.type === 'text' && b.text?.trim()).map((b) => b.text).join('\n\n')
        if (said) add({ kind: 'bot', text: said })
        if (body.stop_reason === 'refusal') { add({ kind: 'error', text: t('ai_err_declined') }); break }
        if (body.stop_reason === 'max_tokens') { add({ kind: 'error', text: t('ai_err_cut') }); break }
        const calls = content.filter((b) => b.type === 'tool_use')
        if (body.stop_reason !== 'tool_use' || !calls.length) break
        const results: Block[] = calls.map((c) => {
          setBusy(t((String(c.name).startsWith('get_') ? 'ai_reading' : 'ai_preparing') as Key))
          const out = runTool(live.current, lang, String(c.name), c.input)
          if (out.proposal) add({ kind: 'card', proposal: out.proposal, state: 'open' })
          return { type: 'tool_result', tool_use_id: c.id, content: out.result, ...(out.error ? { is_error: true } : {}) }
        })
        msgs.current = [...msgs.current, { role: 'user', content: results }]
        if (step === MAX_STEPS - 1) add({ kind: 'error', text: t('ai_err_long') })
      }
    } catch (e) {
      if (mine !== run.current) return
      const code = e instanceof Error ? e.message : ''
      add({ kind: 'error', text: t((['no_key', 'limit', 'too_long'].includes(code) ? `ai_err_${code}` : code === 'upstream' || code === 'bad_request' ? 'ai_err_upstream' : 'ai_err_network') as Key) })
      // Drop the unanswered turn so the next message starts from a valid conversation.
      while (msgs.current.length && msgs.current[msgs.current.length - 1].role === 'user') msgs.current = msgs.current.slice(0, -1)
    }
    if (mine === run.current) setBusy('')
  }

  const chip = (c: Chip) => {
    const prompt = t(`ai_p_${c.key}` as Key)
    if (c.send) void send(prompt)
    else { setText(prompt); requestAnimationFrame(() => { const el = input.current; if (el) { el.focus(); el.setSelectionRange(prompt.length, prompt.length) } }) }
  }

  const entName = (id: string) => { const e = p.entities.find((x) => x.id === id); return e ? L(e.short) || L(e.name) : '?' }
  const actTitle = (id: string) => { const a = p.activities.find((x) => x.id === id); return a ? L(a.title) : t('ai_gone') }
  const apply = (it: Extract<Item, { kind: 'card' }>, n?: number) => {
    const pr = it.proposal
    update((x: Project) => {
      if (pr.kind === 'scope') return applyScope(x, lang, pr.data)
      if (pr.kind === 'changes') return applyChanges(x, lang, pr.data.filter((c, i) => !it.off?.[i] && x.activities.some((a) => a.id === c.activity_id)))
      if (pr.kind === 'resolution') return x.activities.some((a) => a.id === pr.activityId) ? applyOption(x, pr.activityId, pr.options[n ?? 0]) : x
      if (pr.kind === 'note') return { ...x, notes: { ...x.notes, [pr.activityId]: pr.note } }
      if (pr.kind === 'model') return applyModel(x, lang, pr.data)
      if (pr.kind === 'summary') return { ...x, summary: { en: x.summary?.en ?? '', ar: x.summary?.ar ?? '', [lang]: pr.text } }
      return applyTranslations(x, pr.data)
    })
    patch(it.id, { state: 'applied', picked: n })
  }

  const card = (it: Extract<Item, { kind: 'card' }>) => {
    const pr = it.proposal
    const done = it.state !== 'open'
    const foot = (label: string) => (
      <footer>
        {it.state === 'applied' ? <span className="ai-applied">✓ {t('ai_applied')}</span> : it.state === 'dismissed' ? <span className="muted small">{t('ai_dismissed')}</span> : (
          <><button className="btn btn-primary" onClick={() => apply(it)}>{label}</button><button className="btn btn-quiet" onClick={() => patch(it.id, { state: 'dismissed' })}>{t('ai_dismiss')}</button></>
        )}
      </footer>
    )
    return (
      <section key={it.id} className={`ai-card ${done ? 'is-done' : ''}`} data-kind={pr.kind}>
        <h4>{t(`ai_c_${pr.kind}` as Key)}</h4>
        {pr.kind === 'scope' && (<>
          <div className="ai-scroll">{pr.data.phases.map((ph, i) => (
            <div key={i} className="ai-phase"><b>{ph.name}</b>
              <ul>{ph.activities.map((a, j) => <li key={j}>{a.process && <i>{a.process} › </i>}{a.title}{a.decision && <span className="pill pill-decision">{t('decision')}</span>}</li>)}</ul>
            </div>
          ))}</div>
          {foot(t('ai_add').replace('{n}', String(pr.data.phases.reduce((s, x) => s + x.activities.length, 0))))}
        </>)}
        {pr.kind === 'changes' && (<>
          <ul className="ai-changes">{pr.data.map((c, i) => (
            <li key={i}>
              <label><input type="checkbox" disabled={done} checked={!it.off?.[i]} onChange={(e) => { const off = { ...(it.off ?? {}) }; if (e.target.checked) delete off[i]; else off[i] = true; patch(it.id, { off }) }} />
                <span><b>{t(`ai_a_${c.action}` as Key)}</b> {actTitle(c.activity_id)}{c.action === 'rename' && <> → <em>{c.title}</em></>}{c.action === 'set_decision' && <> → {t(c.decision ? 'ai_isDecision' : 'ai_notDecision')}</>}<small>{c.reason}</small></span>
              </label>
            </li>
          ))}</ul>
          {foot(t('ai_applySel'))}
        </>)}
        {pr.kind === 'resolution' && (<>
          <p className="ai-about">{actTitle(pr.activityId)}</p>
          {pr.options.map((op, i) => (
            <div key={i} className={`ai-option ${it.picked === i ? 'on' : ''}`}>
              <b>{op.label}</b>
              <div className="ai-roles">{op.roles.map((r, j) => <span key={j} className={`ai-role role-${r.role as Role}`}><i>{r.role}</i>{entName(r.entity_id)}</span>)}</div>
              <p>{op.trade_off}</p>
              <p className="ai-note">{op.note}</p>
              {it.state === 'open' && <button className="btn btn-quiet" onClick={() => apply(it, i)}>{t('ai_put')}</button>}
              {it.picked === i && <span className="ai-applied">✓ {t('ai_onBoard')}</span>}
            </div>
          ))}
          {it.state === 'open' && <footer><button className="btn btn-quiet" onClick={() => patch(it.id, { state: 'dismissed' })}>{t('ai_dismiss')}</button></footer>}
        </>)}
        {pr.kind === 'note' && (<><p className="ai-about">{actTitle(pr.activityId)}</p><p className="ai-note">{pr.note}</p>{foot(t('ai_useNote'))}</>)}
        {pr.kind === 'model' && (<>
          <div className="ai-scroll">
            {pr.data.forums.map((f, i) => (
              <div key={i} className="ai-phase"><b>{f.name}</b> <span className="muted small">{t(`cad_${f.cadence}` as Key)}</span>
                <p>{f.purpose}</p>
                <p className="small"><span className="muted">{t('m_chair')}:</span> {entName(f.chair_entity_id)} · <span className="muted">{t('m_members')}:</span> {f.member_entity_ids.map(entName).join(lang === 'ar' ? '، ' : ', ')}</p>
              </div>
            ))}
            {pr.data.placements.length > 0 && <p className="small muted">{t('ai_placed').replace('{n}', String(pr.data.placements.length))}</p>}
            {pr.data.escalation.length > 0 && <ol className="ai-esc">{pr.data.escalation.map((l, i) => <li key={i}>{l.name} <span className="muted small">{t('ai_days').replace('{n}', String(l.days))}</span></li>)}</ol>}
          </div>
          {foot(t('ai_addModel'))}
        </>)}
        {pr.kind === 'summary' && (<><div className="ai-scroll ai-prose"><Rich text={pr.text} /></div>{foot(t('ai_useSummary'))}</>)}
        {pr.kind === 'translations' && (<>
          <div className="ai-scroll"><ul className="ai-trans">{pr.data.items.map((x, i) => <li key={i} dir={pr.data.target === 'ar' ? 'rtl' : 'ltr'}>{x.text}</li>)}</ul></div>
          {foot(t('ai_fill').replace('{n}', String(pr.data.items.length)))}
        </>)}
      </section>
    )
  }

  const shown = chips.filter((c) => c.on.includes(screen))
  return (
    <>
      {!open && (
        <button className="ai-fab" onClick={() => setOpen(true)} aria-label={t('ai_title')} title={t('ai_title')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" /><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" /></svg>
          <span>{t('ai_title')}</span>
        </button>
      )}
      {open && (
        <aside className="ai-panel" role="complementary" aria-label={t('ai_title')}>
          <header>
            <h3>{t('ai_title')}</h3>
            {p.ai && items.length > 0 && <button className="btn btn-quiet" onClick={reset}>{t('ai_new')}</button>}
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label={t('close')}>×</button>
          </header>
          {!p.ai ? (
            <div className="ai-consent">
              <h4>{t('ai_consentTitle')}</h4>
              <p>{t('ai_consent1')}</p>
              <ul><li>{t('ai_consent2')}</li><li>{t('ai_consent3')}</li><li>{t('ai_consent4')}</li></ul>
              <p className="ai-warn">{t('ai_consent5')}</p>
              <button className="btn btn-primary" onClick={() => update((x) => ({ ...x, ai: true }))}>{t('ai_turnOn')}</button>
            </div>
          ) : (
            <>
              <div className="ai-log" aria-live="polite">
                {items.length === 0 && <p className="ai-hello">{t('ai_hello')}</p>}
                {items.map((it) => it.kind === 'card' ? card(it) : (
                  <div key={it.id} className={`ai-msg ai-${it.kind}`} dir="auto">{it.kind === 'bot' ? <Rich text={it.text} /> : it.text}</div>
                ))}
                {busy && <div className="ai-busy" role="status"><i /><i /><i /><span>{busy}</span></div>}
                <div ref={end} />
              </div>
              {shown.length > 0 && !busy && (
                <div className="ai-chips">{shown.map((c) => <button key={c.key} onClick={() => chip(c)}>{t(`ai_k_${c.key}` as Key)}</button>)}</div>
              )}
              <form className="ai-input" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
                <textarea ref={input} rows={2} dir="auto" value={text} placeholder={t('ai_placeholder')} aria-label={t('ai_placeholder')} onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text) } }} />
                <button className="btn btn-primary" type="submit" disabled={!!busy || !text.trim()}>{t('ai_send')}</button>
              </form>
              <p className="ai-foot">{t('ai_footNote')} <button onClick={() => { reset(); update((x) => ({ ...x, ai: false })) }}>{t('ai_turnOff')}</button></p>
            </>
          )}
        </aside>
      )}
    </>
  )
}

export type { Lang }
