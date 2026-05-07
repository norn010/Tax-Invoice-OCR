export type Brand = 'CHERY' | 'OMODA' | 'GWM' | 'GEELY' | 'WULING' | 'NISSAN' | 'FORD' | 'AION' | 'OTHER'

export type ScanMode = 'auto' | 'native' | 'ocr'

export type InvoiceRecord = {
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

export type ScanResponse = {
  rows: InvoiceRecord[]
  warnings: string[]
  elapsed_ms: number
}
