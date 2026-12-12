// Small shared interface pieces.
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'

/** The sliding indicator under the active step or tab. Indicators with the same id glide between positions. */
export function Ink({ id }: { id: string }) {
  return <motion.span layoutId={id} className="ink" transition={{ type: 'spring', duration: 0.4, bounce: 0.15 }} />
}

const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** A number that counts to its value when it first appears and whenever it changes. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(still() ? value : 0)
  const from = useRef(0)
  useEffect(() => {
    if (still()) return setShown(value)
    const start = from.current
    const t0 = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 500)
      const eased = 1 - Math.pow(1 - k, 4)
      const v = Math.round(start + (value - start) * eased)
      from.current = v
      setShown(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{shown}</>
}

let logoSeq = 0

/**
 * The nasaq mark: three layers settling into order, with a small structure on the top layer.
 * Bottom to top they stand for alignment, accountability and the operating model built on them.
 */
export function Logo({ size = 28, intro = false }: { size?: number; intro?: boolean }) {
  const [id] = useState(() => `lg${++logoSeq}`)
  const tile = (cy: number) => `M32 ${cy - 12.5} L57 ${cy} L32 ${cy + 12.5} L7 ${cy} Z`
  const edge = (cy: number) => `M8.5 ${cy - 0.6} L32 ${cy - 12.3} L55.5 ${cy - 0.6}`
  return (
    <svg className={`logo ${intro ? 'logo-intro' : ''}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#b98cff" /><stop offset="1" stopColor="#7213ea" /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6c8bff" /><stop offset="1" stopColor="#1e49e2" /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5ff0e0" /><stop offset="1" stopColor="#00b8f5" /></linearGradient>
      </defs>
      {[[45, 'a', 0.9], [33.5, 'b', 0.95], [22, 'c', 1]].map(([cy, k, o], i) => (
        <g key={k as string} className={`logo-l logo-l${i}`}>
          <path d={tile(cy as number)} fill={`url(#${id}${k})`} stroke={`url(#${id}${k})`} strokeWidth="3.4" strokeLinejoin="round" opacity={o as number} />
          <path d={edge(cy as number)} fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
      <g className="logo-g" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" fill="#fff">
        <path d="M32 17.2V22M32 22l-8.4 2.6M32 22l8.4 2.6" fill="none" />
        <circle cx="32" cy="16.6" r="2.7" stroke="none" />
        <circle cx="23" cy="24.9" r="2.3" stroke="none" />
        <circle cx="41" cy="24.9" r="2.3" stroke="none" />
      </g>
    </svg>
  )
}
