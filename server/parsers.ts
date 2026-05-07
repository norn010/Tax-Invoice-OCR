import type { Brand, InvoiceRecord } from './types.ts'
import { normalizeInvoiceText, normalizeThaiText } from './text.ts'

const moneyPattern = String.raw`[0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2}`

const companyByBrand: Record<Brand, string> = {
  CHERY: 'บริษัท โอโมดา แอนด์ เจคู (ประเทศไทย) จำกัด (สำนักงานใหญ่)',
  OMODA: 'บริษัท โอโมดา แอนด์ เจคู (ประเทศไทย) จำกัด (สำนักงานใหญ่)',
  GWM: 'บริษัท เกรท วอลล์ มอเตอร์ แมนูแฟคเจอริ่ง (ประเทศไทย) จำกัด',
  GEELY: 'บริษัท ธนบุรีนอยสเติน จำกัด',
  WULING: 'บริษัท อีวี ไพรมัส จำกัด (สำนักงานใหญ่)',
  NISSAN: 'NISSAN MOTOR (THAILAND) CO.,LTD.',
  FORD: 'บริษัท ฟอร์ด เซลส์ แอนด์ เซอร์วิส (ประเทศไทย) จำกัด',
  AION: 'AION AUTOMOBILE SALES (THAILAND) CO., LTD (HEAD OFFICE)',
  OTHER: '',
}

function compact(text: string) {
  return normalizeThaiText(text)
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

function parseMoney(value: string | undefined) {
  if (!value) return null
  const number = Number(value.replace(/,/g, ''))
  return Number.isFinite(number) ? number : null
}

function allMoney(text: string) {
  return [...text.matchAll(new RegExp(moneyPattern, 'g'))].map((match) => parseMoney(match[0]))
}

function firstMatch(text: string, regex: RegExp) {
  return text.match(regex)?.[1]?.trim() ?? ''
}

function parseDate(value: string | undefined) {
  if (!value) return ''
  const match = value.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/)
  if (!match) return ''
  const day = match[1].padStart(2, '0')
  const month = match[2].padStart(2, '0')
  const yearNumber = Number(match[3])
  const year = yearNumber > 2400 ? yearNumber - 543 : yearNumber < 100 ? 2000 + yearNumber : yearNumber
  return `${year}-${month}-${day}`
}

function cleanName(value: string) {
  return value
    .replace(/\s+(ที่อยู่|Address|รหัสลูกค้า|Customer Code).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function customerNameForBrand(text: string, brand: Brand) {
  if (brand === 'GWM') {
    const matches = [...text.matchAll(/Customer Name\s+([^\n]+)/gi)].map((match) => cleanName(match[1]))
    return matches.find((match) => match.startsWith('บริษัท')) ?? matches.at(-1) ?? ''
  }

  if (brand === 'GEELY') {
    return cleanName(firstMatch(text, /Bill To\s*:\s*([^\n]+)/i) || firstMatch(text, /ชื่อลูกค้า\s*\/\s*Bill To\s*:\s*([^\n]+)/i))
  }

  if (brand === 'WULING') {
    return cleanName(firstMatch(text, /(บริษัท\s+เอกสหกรุ๊ป\s+มอเตอร์\s+จำกัด)/i))
  }

  if (brand === 'NISSAN') {
    return cleanName(firstMatch(text, /(บริษัท\s+เอกสห[^\n]{0,40}ออโตโมบิล\s+จ[ํำ]ากัด)/i))
  }

  if (brand === 'CHERY' || brand === 'OMODA') {
    return firstMatch(text, /(EAKSAHA GROUP MOTOR CO\., LTD\.)/i)
  }

  if (brand === 'FORD') {
    return cleanName(firstMatch(text, /BILL TO\s*:\s*(?:\d+\s+Branch\s+\d+\s+TAX ID\s+)?\d*\s*\n?\s*([^\n]+)/i))
  }

  if (brand === 'AION') {
    return cleanName(firstMatch(text, /Company name\s*:\s*([^\n]+)/i))
  }

  return cleanName(firstMatch(text, /Customer Name\s+([^\n]+)/i))
}

function extractGwm(text: string) {
  return {
    taxId: firstMatch(text, /Tax ID\s+(\d{13})/i),
    invoiceNo: firstMatch(text, /VO No\.\s*([A-Z0-9-]+)/i) || firstMatch(text, /\bNo\.\s*([A-Z0-9-]+)/i),
    invoiceDate: parseDate(firstMatch(text, /Date\s+(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)),
    netAmount: parseMoney(firstMatch(text, /(?:Sub Total|Total Amount)\s+([0-9,]+\.[0-9]{2})/i)),
    vatAmount: parseMoney(firstMatch(text, /VAT\s+(?:\d+%\s+)?([0-9,]+\.[0-9]{2})/i)),
  }
}

function extractChery(text: string) {
  const money = allMoney(text).filter((value): value is number => value !== null)
  return {
    taxId: firstMatch(text, /Tax\s*ID\s*:?\s*(\d{13})/i),
    invoiceNo: firstMatch(text, /Tax Invoice\s*:\s*([A-Z0-9-]+)/i),
    invoiceDate: parseDate(firstMatch(text, /Date\s*:\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)),
    netAmount: money.at(-3) ?? money.at(-1) ?? null,
    vatAmount: money.at(-2) ?? null,
  }
}

function extractFord(text: string) {
  return {
    taxId: firstMatch(text, /TAX ID\s*\/[^\d]*(\d{13})/i) || firstMatch(text, /TAX ID\s*:?\s*(\d{13})/i),
    invoiceNo: firstMatch(text, /INVOICE NO\.\s*:\s*([A-Z0-9-]+)/i),
    invoiceDate: parseDate(
      firstMatch(text, /INVOICE DATE\s*:\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i) ||
        firstMatch(text, /(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\s+INVOICE DATE/i),
    ),
    netAmount: parseMoney(firstMatch(text, /SUB TOTAL\s+([0-9,]+\.[0-9]{2})/i)),
    vatAmount: parseMoney(firstMatch(text, /VAT\s*7%\s+([0-9,]+\.[0-9]{2})/i)),
  }
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, '')
}

function stripTags(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function extractAion(text: string) {
  return {
    taxId: digitsOnly(firstMatch(text, /Tax ID\s*:\s*([0-9-]+)/i)),
    invoiceNo: firstMatch(text, /\b(TI-[A-Z0-9-]+)\b/i),
    invoiceDate: parseDate(firstMatch(text, /DATE\s+(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)),
    netAmount: parseMoney(firstMatch(text, /Sub-total\s+([0-9,]+\.[0-9]{2})/i)),
    vatAmount: parseMoney(firstMatch(text, /VAT\s+([0-9,]+\.[0-9]{2})/i)),
  }
}

function extractAionVehicleAmounts(text: string) {
  const rows = [...text.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)]

  return rows
    .map((row) => [...row[1].matchAll(/<td>([\s\S]*?)<\/td>/gi)].map((cell) => stripTags(cell[1])))
    .filter((cells) => cells.length >= 8 && parseMoney(cells.at(-1)) !== null && parseMoney(cells.at(-2)) !== null)
    .map((cells) => ({
      description: cells[0],
      vatAmount: parseMoney(cells.at(-2)),
      netAmount: parseMoney(cells.at(-1)),
    }))
}

function extractGeely(text: string) {
  const money = allMoney(text).filter((value): value is number => value !== null)
  const invoiceNo = firstMatch(text, /\b(VHSI-\d+)\b/i) || firstMatch(text, /Invoice No\)\s*:\s*([A-Z0-9-]+)/i)
  const afterInvoiceNo = invoiceNo ? text.slice(text.indexOf(invoiceNo) + invoiceNo.length) : text

  return {
    taxId: firstMatch(text, /TAX ID:\s*(\d{13})/i),
    invoiceNo,
    invoiceDate: parseDate(firstMatch(afterInvoiceNo, /(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/)),
    netAmount: money.at(-3) ?? null,
    vatAmount: money.at(-2) ?? null,
  }
}

function extractWuling(text: string) {
  const money = allMoney(text).filter((value): value is number => value !== null)
  return {
    taxId: firstMatch(text, /(?:เลขประจำตัวผู้เสียภาษี|Tax ID)\s*:?\s*(\d{13})/i),
    invoiceNo: firstMatch(text, /\b(DS\d{6}\/\d{5})\b/i) || firstMatch(text, /เลขที่ใบกำกับภาษี\s*:?\s*([A-Z0-9/.-]+)/i),
    invoiceDate: parseDate(firstMatch(text, /วันที่\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)),
    netAmount:
      parseMoney(firstMatch(text, /มูลค่าสินค้าหลัง(?:เงิน)?หัก\s*([0-9,]+\.[0-9]{2})/i)) ??
      parseMoney(firstMatch(text, /มูลค่าสินค้าหลังหัก[^\d]{0,20}([0-9,]+\.[0-9]{2})/i)) ??
      parseMoney(firstMatch(text, /มูลค่าสินค้าก่อนรวมภาษี\s*([0-9,]+\.[0-9]{2})/i)) ??
      money.at(-3) ??
      null,
    vatAmount: parseMoney(firstMatch(text, /ภาษีมูลค่าเพิ่ม\s*7%?\s*([0-9,]+\.[0-9]{2})/i)) ?? money.at(-2) ?? null,
  }
}

function extractNissan(text: string) {
  const money = allMoney(text).filter((value): value is number => value !== null)
  return {
    taxId: firstMatch(text, /เลขประจําตัวผูเสียภาษีอากร\s*(\d{13})/i) || firstMatch(text, /เลขประจำตัวผู้เสียภาษีอากร\s*(\d{13})/i),
    invoiceNo: firstMatch(text, /Doc\. No\.[\s\S]{0,120}?\b(\d{10})\b/i) || firstMatch(text, /\b(117\d{7})\b/),
    invoiceDate: parseDate(firstMatch(text, /DATE[\s\S]{0,80}?(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i) || firstMatch(text, /\b(\d{1,2}[./-]\d{1,2}[./-]\d{4})\b/)),
    netAmount:
      parseMoney(firstMatch(text, /จํานวนเงินรวม\s+([0-9,]+\.[0-9]{2})/i)) ??
      parseMoney(firstMatch(text, /จำนวนเงินรวม\s+([0-9,]+\.[0-9]{2})/i)) ??
      money.at(-3) ??
      null,
    vatAmount:
      parseMoney(firstMatch(text, /ภาษีมูลค(?:|่)าเพิ่ม\s*(?:7%\s*)?([0-9,]+\.[0-9]{2})/i)) ??
      money.at(-1) ??
      null,
  }
}

function genericExtract(text: string) {
  const money = allMoney(text).filter((value): value is number => value !== null)
  return {
    taxId: firstMatch(text, /Tax\s*ID\s*:?\s*(\d{13})/i),
    invoiceNo: firstMatch(text, /(?:Tax Invoice|Invoice No|VO No|No)\.?\s*:?\s*([A-Z0-9-]+)/i),
    invoiceDate: parseDate(firstMatch(text, /Date\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)),
    netAmount: money.at(-3) ?? money.at(-1) ?? null,
    vatAmount: money.at(-2) ?? null,
  }
}

function score(row: Pick<InvoiceRecord, 'tax_id' | 'invoice_no' | 'invoice_date' | 'net_amount' | 'vat_amount' | 'customer_name'>) {
  const checks = [row.tax_id, row.invoice_no, row.invoice_date, row.net_amount, row.vat_amount, row.customer_name]
  return checks.filter(Boolean).length / checks.length
}

function buildInvoiceRow(args: {
  brand: Brand
  sourceFilename: string
  pageNumber: number
  parseMethod: 'native' | 'ocr'
  text: string
  extracted: {
    taxId: string
    invoiceNo: string
    invoiceDate: string
    netAmount: number | null
    vatAmount: number | null
  }
  customerName?: string
}): InvoiceRecord {
  const row: InvoiceRecord = normalizeInvoiceText({
    brand: args.brand,
    company: companyByBrand[args.brand],
    tax_id: args.extracted.taxId,
    invoice_no: args.extracted.invoiceNo,
    invoice_date: args.extracted.invoiceDate,
    net_amount: args.extracted.netAmount,
    vat_amount: args.extracted.vatAmount,
    source_filename: args.sourceFilename,
    customer_name: args.customerName ?? customerNameForBrand(args.text, args.brand),
    status: 1,
    parse_method: args.parseMethod,
    page_number: args.pageNumber,
    raw_text: args.text,
    confidence: 0,
    warnings: [],
  })

  row.confidence = Number(score(row).toFixed(2))
  if (row.confidence < 0.7) {
    row.warnings?.push('ข้อมูลบางช่องยังไม่ครบ ควรตรวจในตารางก่อนบันทึก')
  }

  return row
}

export function parseInvoicePages(args: {
  text: string
  brand: Brand
  sourceFilename: string
  pageNumber: number
  parseMethod: 'native' | 'ocr'
}): InvoiceRecord[] {
  const text = compact(args.text)

  if (args.brand === 'AION') {
    const extracted = extractAion(text)
    const vehicleAmounts = extractAionVehicleAmounts(text)

    if (vehicleAmounts.length) {
      return vehicleAmounts.map((item) =>
        buildInvoiceRow({
          ...args,
          text,
          extracted: {
            ...extracted,
            netAmount: item.netAmount,
            vatAmount: item.vatAmount,
          },
          customerName: customerNameForBrand(text, args.brand),
        }),
      )
    }
  }

  const extracted =
    args.brand === 'GWM'
      ? extractGwm(text)
      : args.brand === 'CHERY' || args.brand === 'OMODA'
        ? extractChery(text)
        : args.brand === 'GEELY'
          ? extractGeely(text)
          : args.brand === 'WULING'
            ? extractWuling(text)
            : args.brand === 'NISSAN'
              ? extractNissan(text)
              : args.brand === 'FORD'
                ? extractFord(text)
                : args.brand === 'AION'
                  ? extractAion(text)
                  : genericExtract(text)

  return [
    buildInvoiceRow({
      ...args,
      text,
      extracted,
    }),
  ]
}

export function parseInvoicePage(args: {
  text: string
  brand: Brand
  sourceFilename: string
  pageNumber: number
  parseMethod: 'native' | 'ocr'
}): InvoiceRecord {
  return parseInvoicePages(args)[0]
}

export function needsOcr(row: InvoiceRecord) {
  return !row.tax_id || !row.invoice_no || !row.invoice_date || row.net_amount === null || row.vat_amount === null
}

export function rowsNeedOcr(rows: InvoiceRecord[]) {
  return rows.length === 0 || rows.some(needsOcr)
}

export const brands: Brand[] = ['CHERY', 'OMODA', 'GWM', 'GEELY', 'WULING', 'NISSAN', 'FORD', 'AION', 'OTHER']
