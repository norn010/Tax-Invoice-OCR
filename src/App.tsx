import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileUp,
  Loader2,
  RefreshCw,
  ScanLine,
  Trash2,
} from 'lucide-react'
import './App.css'

type Brand = 'CHERY' | 'OMODA' | 'GWM' | 'GEELY' | 'WULING' | 'NISSAN' | 'FORD' | 'AION' | 'OTHER'
type ScanMode = 'auto' | 'native' | 'ocr'

type InvoiceRecord = {
  id?: number
  brand: Brand
  company: string
  tax_id: string
  invoice_no: string
  invoice_date: string
  net_amount: number | null
  vat_amount: number | null
  source_filename: string
  created_at?: string
  customer_name: string
  status: number
  parse_method: 'native' | 'ocr'
  page_number: number
  raw_text: string
  confidence: number
  warnings?: string[]
}

const brands: Brand[] = ['CHERY', 'OMODA', 'GWM', 'GEELY', 'WULING', 'NISSAN', 'FORD', 'AION', 'OTHER']
const scanModes: Array<{ value: ScanMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'native', label: 'Native PDF' },
  { value: 'ocr', label: 'Typhoon OCR' },
]

const moneyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const durationFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

function toNumber(value: string) {
  const clean = value.replace(/,/g, '').trim()
  if (!clean) return null
  const number = Number(clean)
  return Number.isFinite(number) ? number : null
}

function displayMoney(value: number | null) {
  return value === null ? '' : moneyFormatter.format(value)
}

function displayDuration(ms: number) {
  if (!ms) return '0.0s'
  if (ms < 60_000) return `${durationFormatter.format(ms / 1000)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes}m ${seconds.toString().padStart(2, '0')}s`
}

function normalizeThaiText(value: string) {
  return value
    .replace(/[\u200b-\u200d\ufeff\u25cc]/g, '')
    .normalize('NFC')
    .replace(/\u047c\s*\u0e32/g, '\u0e33')
    .replace(/\u0e32\s*\u047c/g, '\u0e33')
    .replace(/\u0e4d\s*\u0e32/g, '\u0e33')
    .replace(/\u0e32\s*\u0e4d/g, '\u0e33')
    .replace(/\u047c/g, '\u0e4d')
    .replace(/\uf701/g, '\u0e34')
    .replace(/\uf70a/g, '\u0e48')
    .replace(/\uf70b/g, '\u0e49')
    .replace(/\uf70c/g, '\u0e4a')
    .replace(/\uf70e/g, '\u0e4c')
    .normalize('NFC')
}

function normalizeInvoiceRow(row: InvoiceRecord): InvoiceRecord {
  return {
    ...row,
    company: normalizeThaiText(row.company ?? ''),
    customer_name: normalizeThaiText(row.customer_name ?? ''),
    source_filename: normalizeThaiText(row.source_filename ?? ''),
    raw_text: normalizeThaiText(row.raw_text ?? ''),
  }
}

function App() {
  const [brand, setBrand] = useState<Brand>('GWM')
  const [mode, setMode] = useState<ScanMode>('auto')
  const [files, setFiles] = useState<File[]>([])
  const [rows, setRows] = useState<InvoiceRecord[]>([])
  const [recentRows, setRecentRows] = useState<InvoiceRecord[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(null)
  const [scanElapsedMs, setScanElapsedMs] = useState(0)
  const [lastScanMs, setLastScanMs] = useState(0)
  const [dragActive, setDragActive] = useState(false)

  const totals = useMemo(() => {
    return rows.reduce(
      (sum, row) => ({
        net: sum.net + (row.net_amount ?? 0),
        vat: sum.vat + (row.vat_amount ?? 0),
      }),
      { net: 0, vat: 0 },
    )
  }, [rows])

  async function loadRecent() {
    try {
      const response = await fetch('/api/invoices?limit=25')
      const payload = (await response.json()) as { rows?: InvoiceRecord[]; error?: string }
      if (!response.ok || !Array.isArray(payload.rows)) {
        throw new Error(payload.error ?? 'Cannot load recent invoices')
      }
      setRecentRows(payload.rows.map(normalizeInvoiceRow))
    } catch (error) {
      setRecentRows([])
      setMessage(error instanceof Error ? `SQL Server: ${error.message}` : 'Cannot load recent invoices')
    }
  }

  useEffect(() => {
    const id = window.setTimeout(() => {
      loadRecent().catch(() => undefined)
    }, 0)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!scanStartedAt) return undefined

    const updateElapsed = () => {
      setScanElapsedMs(Date.now() - scanStartedAt)
    }

    updateElapsed()
    const id = window.setInterval(updateElapsed, 250)
    return () => window.clearInterval(id)
  }, [scanStartedAt])

  async function scanFiles() {
    if (!files.length) {
      setMessage('เลือกไฟล์ PDF หรือรูปภาพก่อนสแกน')
      return
    }

    setLoading(true)
    const startedAt = Date.now()
    setScanStartedAt(startedAt)
    setScanElapsedMs(0)
    setLastScanMs(0)
    setMessage('')
    setWarnings([])

    try {
      const formData = new FormData()
      formData.append('brand', brand)
      formData.append('mode', mode)
      for (const file of files) {
        formData.append('files', file)
      }

      const response = await fetch('/api/scan', {
        method: 'POST',
        body: formData,
      })
      const payload = (await response.json()) as {
        rows?: InvoiceRecord[]
        warnings?: string[]
        elapsed_ms?: number
        error?: string
      }
      if (!response.ok) throw new Error(payload.error ?? 'Scan failed')

      const elapsedMs = payload.elapsed_ms ?? Date.now() - startedAt
      setRows((payload.rows ?? []).map(normalizeInvoiceRow))
      setWarnings(payload.warnings ?? [])
      setLastScanMs(elapsedMs)
      setScanElapsedMs(elapsedMs)
      setMessage(`สแกนเสร็จ ${payload.rows?.length ?? 0} รายการ ใช้เวลา ${displayDuration(elapsedMs)}`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Scan failed')
    } finally {
      setLoading(false)
      setScanStartedAt(null)
    }
  }

  async function saveRows() {
    if (!rows.length) {
      setMessage('ยังไม่มีรายการสำหรับบันทึก')
      return
    }

    setSaving(true)
    setMessage('')

    try {
      const response = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: rows.map(normalizeInvoiceRow) }),
      })
      const payload = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Save failed')
      setMessage(`บันทึกลงฐานข้อมูลแล้ว ${rows.length} รายการ`)
      await loadRecent()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  function updateRow(index: number, key: keyof InvoiceRecord, value: string) {
    setRows((current) =>
      current.map((row, rowIndex) => {
        if (rowIndex !== index) return row
        if (key === 'net_amount' || key === 'vat_amount') {
          return { ...row, [key]: toNumber(value) }
        }
        if (key === 'status' || key === 'page_number') {
          return { ...row, [key]: Number(value) }
        }
        return { ...row, [key]: typeof value === 'string' ? normalizeThaiText(value) : value }
      }),
    )
  }

  function removeRow(index: number) {
    setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))
  }

  function setSelectedFiles(fileList: FileList | null) {
    setFiles(Array.from(fileList ?? []))
  }

  function handleDragOver(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragActive(true)
  }

  function handleDragLeave(event: React.DragEvent<HTMLLabelElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setDragActive(false)
  }

  function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragActive(false)
    setSelectedFiles(event.dataTransfer.files)
  }

  return (
    <main className="app-shell">
      <section className="topbar">
        <div>
          <p className="eyebrow">Tax Invoice OCR</p>
          <h1>สแกนใบกำกับภาษีเข้าฐานข้อมูล</h1>
        </div>
        <button className="icon-button" type="button" onClick={loadRecent} title="โหลดข้อมูลล่าสุด">
          <RefreshCw size={18} />
        </button>
      </section>

      <section className="control-panel">
        <label className="field">
          <span>Brand</span>
          <select value={brand} onChange={(event) => setBrand(event.target.value as Brand)}>
            {brands.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <div className="field">
          <span>Mode</span>
          <div className="segmented">
            {scanModes.map((item) => (
              <button
                className={mode === item.value ? 'active' : ''}
                key={item.value}
                type="button"
                onClick={() => setMode(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <label
          className={`file-picker ${dragActive ? 'drag-active' : ''} ${files.length ? 'has-files' : ''}`}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          <span className="file-icon">
            <FileUp size={24} />
          </span>
          <span className="file-copy">
            <strong>{files.length ? `${files.length} files selected` : 'ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์'}</strong>
            <small>{files.length ? files.map((file) => file.name).join(', ') : 'รองรับ PDF, PNG, JPG และเลือกหลายไฟล์ได้'}</small>
          </span>
          <input
            accept="application/pdf,image/png,image/jpeg"
            multiple
            type="file"
            onChange={(event) => setSelectedFiles(event.target.files)}
          />
        </label>

        <button className="primary-button" disabled={loading} type="button" onClick={scanFiles}>
          {loading ? <Loader2 className="spin" size={18} /> : <ScanLine size={18} />}
          <span>สแกน</span>
        </button>

        <button className="save-button" disabled={saving || !rows.length} type="button" onClick={saveRows}>
          {saving ? <Loader2 className="spin" size={18} /> : <Database size={18} />}
          <span>บันทึก</span>
        </button>
      </section>

      {(message || warnings.length > 0) && (
        <section className="status-strip">
          {message && (
            <div className="status-message">
              {message.includes('failed') ||
              message.includes('not found') ||
              message.includes('not installed') ||
              message.includes('ยังไม่มี') ||
              message.includes('เลือกไฟล์') ? (
                <AlertCircle size={18} />
              ) : (
                <CheckCircle2 size={18} />
              )}
              <span>{message}</span>
            </div>
          )}
          {warnings.map((warning) => (
            <div className="status-message warning" key={warning}>
              <AlertCircle size={18} />
              <span>{warning}</span>
            </div>
          ))}
        </section>
      )}

      <section className="summary-row">
        <div>
          <span>รายการ</span>
          <strong>{rows.length}</strong>
        </div>
        <div>
          <span>เวลา</span>
          <strong>{displayDuration(loading ? scanElapsedMs : lastScanMs)}</strong>
        </div>
        <div>
          <span>Net</span>
          <strong>{displayMoney(totals.net)}</strong>
        </div>
        <div>
          <span>VAT</span>
          <strong>{displayMoney(totals.vat)}</strong>
        </div>
      </section>

      <section className="table-section">
        <div className="section-heading">
          <h2>ผลสแกน</h2>
          <span>{rows.length ? 'แก้ไขในตารางได้ก่อนบันทึก' : 'ยังไม่มีข้อมูล'}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Brand</th>
                <th>Company</th>
                <th>Tax ID</th>
                <th>Invoice No.</th>
                <th>Date</th>
                <th>Net Amount</th>
                <th>VAT</th>
                <th>Source</th>
                <th>Customer</th>
                <th>Status</th>
                <th>Page</th>
                <th>Method</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.source_filename}-${row.page_number}-${index}`}>
                  <td>
                    <select value={row.brand} onChange={(event) => updateRow(index, 'brand', event.target.value)}>
                      {brands.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input value={normalizeThaiText(row.company)} onChange={(event) => updateRow(index, 'company', event.target.value)} />
                  </td>
                  <td>
                    <input value={row.tax_id} onChange={(event) => updateRow(index, 'tax_id', event.target.value)} />
                  </td>
                  <td>
                    <input value={row.invoice_no} onChange={(event) => updateRow(index, 'invoice_no', event.target.value)} />
                  </td>
                  <td>
                    <input
                      type="date"
                      value={row.invoice_date}
                      onChange={(event) => updateRow(index, 'invoice_date', event.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      inputMode="decimal"
                      value={displayMoney(row.net_amount)}
                      onChange={(event) => updateRow(index, 'net_amount', event.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      inputMode="decimal"
                      value={displayMoney(row.vat_amount)}
                      onChange={(event) => updateRow(index, 'vat_amount', event.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      value={normalizeThaiText(row.source_filename)}
                      onChange={(event) => updateRow(index, 'source_filename', event.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      value={normalizeThaiText(row.customer_name)}
                      onChange={(event) => updateRow(index, 'customer_name', event.target.value)}
                    />
                  </td>
                  <td>
                    <input value={row.status} onChange={(event) => updateRow(index, 'status', event.target.value)} />
                  </td>
                  <td>{row.page_number}</td>
                  <td>
                    <span className={`method-pill ${row.parse_method}`}>{row.parse_method}</span>
                  </td>
                  <td>
                    <button className="icon-button danger" type="button" onClick={() => removeRow(index)} title="ลบรายการ">
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="table-section compact">
        <div className="section-heading">
          <h2>ข้อมูลล่าสุดในฐานข้อมูล</h2>
          <span>{recentRows.length} รายการ</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Brand</th>
                <th>Company</th>
                <th>Tax ID</th>
                <th>Invoice No.</th>
                <th>Date</th>
                <th>Net</th>
                <th>VAT</th>
                <th>Source</th>
                <th>Customer</th>
              </tr>
            </thead>
            <tbody>
              {recentRows.map((row) => (
                <tr key={row.id}>
                  <td>{row.id}</td>
                  <td>{row.brand}</td>
                  <td>{normalizeThaiText(row.company)}</td>
                  <td>{row.tax_id}</td>
                  <td>{row.invoice_no}</td>
                  <td>{row.invoice_date}</td>
                  <td>{displayMoney(row.net_amount)}</td>
                  <td>{displayMoney(row.vat_amount)}</td>
                  <td>{normalizeThaiText(row.source_filename)}</td>
                  <td>{normalizeThaiText(row.customer_name)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}

export default App
