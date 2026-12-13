import { useState } from 'react'
import { useI18n, useProject } from '../App'

/** The closing action of a project that stops at positions: a workbook of what each entity holds and what stays open. */
export function ExportPositions({ className = 'btn btn-primary' }: { className?: string }) {
  const { t, lang } = useI18n()
  const { project: p } = useProject()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const run = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await (await import('../export/excel')).exportExcel(p, lang, true)
    } catch (e) {
      console.error(e)
      setFailed(true)
    }
    setBusy(false)
  }
  return <button className={className} onClick={run} disabled={busy} title={failed ? t('exportFailed') : undefined}>{busy ? t('exporting') : failed ? t('exportFailed') : t('ext_export')}</button>
}
