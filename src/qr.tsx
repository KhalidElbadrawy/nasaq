import { createPortal } from 'react-dom'
// QR codes on screen, and a camera scanner that reads them. Both work with no network.
import { useEffect, useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import jsQR from 'jsqr'
import { Parts } from './codes'
import { useI18n } from './App'

function matrix(text: string) {
  const q = qrcode(0, 'L')
  q.addData(text, 'Byte')
  q.make()
  const n = q.getModuleCount()
  let d = ''
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!q.isDark(y, x)) continue
      let w = 1
      while (x + w < n && q.isDark(y, x + w)) w++
      d += `M${x} ${y}h${w}v1h-${w}z`
      x += w - 1
    }
  }
  return { n, d }
}

/** One code, or several shown in turn when the text is long. Always dark on white so any camera reads it. */
export function Qr({ parts, label, speed = 650 }: { parts: string[]; label: string; speed?: number }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    setI(0)
    if (parts.length < 2) return
    const h = setInterval(() => setI((x) => (x + 1) % parts.length), speed)
    return () => clearInterval(h)
  }, [parts, speed])
  const text = parts[Math.min(i, parts.length - 1)] ?? ''
  const m = useMemo(() => (text ? matrix(text) : null), [text])
  if (!m) return null
  return (
    <figure className="qr" data-qr={parts.join('\n')}>
      <svg viewBox={`-2 -2 ${m.n + 4} ${m.n + 4}`} role="img" aria-label={label} shapeRendering="crispEdges">
        <rect x={-2} y={-2} width={m.n + 4} height={m.n + 4} fill="#fff" />
        <path d={m.d} fill="#000" />
      </svg>
      {parts.length > 1 && <figcaption className="qr-dots" aria-hidden="true">{parts.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</figcaption>}
    </figure>
  )
}

/**
 * Reads codes with the camera. Text split over several codes is collected first.
 * onText receives each whole text once.
 */
export function Scanner({ onText, hint }: { onText: (text: string) => void; hint?: string }) {
  const { t } = useI18n()
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'starting' | 'on' | 'blocked'>('starting')
  const [prog, setProg] = useState<[number, number] | null>(null)
  const [hit, setHit] = useState(0)
  const cb = useRef(onText)
  cb.current = onText

  useEffect(() => {
    let stream: MediaStream | null = null
    let stop = false
    let timer = 0
    const canvas = document.createElement('canvas')
    const parts = new Parts()
    let last = ''
    const tick = () => {
      if (stop) return
      const v = video.current
      if (v && v.videoWidth) {
        const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight))
        canvas.width = Math.round(v.videoWidth * k)
        canvas.height = Math.round(v.videoHeight * k)
        const g = canvas.getContext('2d', { willReadFrequently: true })!
        g.drawImage(v, 0, 0, canvas.width, canvas.height)
        const img = g.getImageData(0, 0, canvas.width, canvas.height)
        const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data
        if (found && found !== last) {
          last = found
          if (found.startsWith('NQ1|')) {
            const whole = parts.add(found)
            setProg(whole ? null : [parts.have, parts.total])
            if (whole) { setHit(Date.now()); cb.current(whole) }
          } else { setHit(Date.now()); cb.current(found) }
        }
      }
      timer = window.setTimeout(tick, 110)
    }
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
        if (stop) return stream.getTracks().forEach((x) => x.stop())
        if (video.current) {
          video.current.srcObject = stream
          await video.current.play().catch(() => {})
        }
        setState('on')
        tick()
      } catch {
        setState('blocked')
      }
    })()
    return () => {
      stop = true
      clearTimeout(timer)
      stream?.getTracks().forEach((x) => x.stop())
    }
  }, [])

  return (
    <div className={`scanner scanner-${state}`}>
      <video ref={video} playsInline muted />
      {state === 'on' && <i key={hit} className={`scan-frame ${hit ? 'hit' : ''}`} aria-hidden="true" />}
      <p role="status">
        {state === 'blocked' ? t('scan_blocked') : state === 'starting' ? t('scan_starting') : prog ? t('scan_parts').replace('{n}', String(prog[0])).replace('{m}', String(prog[1])) : hint ?? t('scan_hint')}
      </p>
    </div>
  )
}

/** A centred dialog over the page. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useI18n()
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onClose])
  // Rendered on the body so a blurred or transformed ancestor cannot clip it.
  return createPortal(
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label={t('close')}>×</button></header>
        {children}
      </section>
    </div>,
    document.body,
  )
}
