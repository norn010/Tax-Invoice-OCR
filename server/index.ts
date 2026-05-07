import cors from 'cors'
import 'dotenv/config'
import express from 'express'
import { mkdirSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import multer from 'multer'
import { z } from 'zod'
import { insertInvoices, listInvoices } from './db.ts'
import { brands, parseInvoicePages, rowsNeedOcr } from './parsers.ts'
import { extractNativePdfPages, getPdfPageCount, renderPdfPageToImage } from './pdf.ts'
import { runTyphoonOcr } from './ocr.ts'
import type { Brand, InvoiceRecord, ScanMode } from './types.ts'

const app = express()
const port = Number(process.env.PORT ?? 5174)
const uploadDir = resolve('./server/uploads')

mkdirSync(uploadDir, { recursive: true })

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (_req, file, callback) => {
    const stamp = `${Date.now()}-${Math.round(Math.random() * 1e9)}`
    callback(null, `${stamp}${extname(file.originalname)}`)
  },
})

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024, files: 50 },
})

function cleanOriginalName(originalName: string) {
  const decoded = Buffer.from(originalName, 'latin1').toString('utf8')
  return decoded.includes('\uFFFD') ? originalName : decoded
}

function shouldScanPage(brand: Brand, pageNumber: number) {
  return brand !== 'GEELY' || pageNumber === 1
}

function pageCountForBrand(brand: Brand, pageCount: number) {
  return brand === 'GEELY' ? Math.min(pageCount, 1) : pageCount
}

const saveSchema = z.object({
  rows: z.array(
    z.object({
      brand: z.enum(brands as [Brand, ...Brand[]]),
      company: z.string().optional().default(''),
      tax_id: z.string().optional().default(''),
      invoice_no: z.string().optional().default(''),
      invoice_date: z.string().optional().default(''),
      net_amount: z.number().nullable().optional().default(null),
      vat_amount: z.number().nullable().optional().default(null),
      source_filename: z.string().optional().default(''),
      customer_name: z.string().optional().default(''),
      status: z.number().optional().default(1),
      parse_method: z.enum(['native', 'ocr']).optional().default('native'),
      page_number: z.number().optional().default(1),
      raw_text: z.string().optional().default(''),
      confidence: z.number().optional().default(0),
    }),
  ),
})

app.use(cors())
app.use(express.json({ limit: '10mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/brands', (_req, res) => {
  res.json({ brands })
})

app.get('/api/invoices', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 100), 500)
    res.json({ rows: await listInvoices(limit) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/invoices', async (req, res, next) => {
  try {
    const payload = saveSchema.parse(req.body)
    const saved = await insertInvoices(payload.rows as InvoiceRecord[])
    res.json({ rows: saved })
  } catch (error) {
    next(error)
  }
})

app.post('/api/scan', upload.array('files'), async (req, res, next) => {
  const startedAt = performance.now()

  try {
    const brand = z.enum(brands as [Brand, ...Brand[]]).parse(req.body.brand)
    const mode = z.enum(['auto', 'native', 'ocr']).parse(req.body.mode ?? 'auto') as ScanMode
    const files = (req.files ?? []) as Express.Multer.File[]
    const rows: InvoiceRecord[] = []
    const warnings: string[] = []

    for (const file of files) {
      const isPdf = extname(file.originalname).toLowerCase() === '.pdf'
      const sourceFilename = cleanOriginalName(file.originalname)

      if (mode !== 'ocr' && isPdf) {
        try {
          const pages = await extractNativePdfPages(file.path)
          for (const page of pages.filter((item) => shouldScanPage(brand, item.pageNumber))) {
            const pageRows = parseInvoicePages({
              text: page.text,
              brand,
              sourceFilename,
              pageNumber: page.pageNumber,
              parseMethod: 'native',
            })

            if (mode === 'auto' && rowsNeedOcr(pageRows)) {
              try {
                const ocrInputPath = await renderPdfPageToImage(file.path, page.pageNumber)
                let ocrText = await runTyphoonOcr(ocrInputPath, 1)
                let ocrRows = parseInvoicePages({
                  text: ocrText,
                  brand,
                  sourceFilename,
                  pageNumber: page.pageNumber,
                  parseMethod: 'ocr',
                })

                if (rowsNeedOcr(ocrRows) && !page.text.trim()) {
                  ocrText = await runTyphoonOcr(ocrInputPath, 1)
                  ocrRows = parseInvoicePages({
                    text: ocrText,
                    brand,
                    sourceFilename,
                    pageNumber: page.pageNumber,
                    parseMethod: 'ocr',
                  })
                }

                rows.push(...ocrRows)
              } catch (error) {
                for (const row of pageRows) {
                  row.warnings?.push(error instanceof Error ? error.message : 'Typhoon OCR failed')
                }
                rows.push(...pageRows)
              }
            } else {
              rows.push(...pageRows)
            }
          }
          continue
        } catch (error) {
          warnings.push(`${sourceFilename}: native PDF read failed, trying OCR`)
          if (mode === 'native') {
            throw error
          }
        }
      }

      if (mode === 'native' && !isPdf) {
        warnings.push(`${sourceFilename}: native mode supports PDF only`)
        continue
      }

      const pageCount = isPdf ? pageCountForBrand(brand, await getPdfPageCount(file.path)) : 1
      const nativeFallbackPages = isPdf ? await extractNativePdfPages(file.path).catch(() => []) : []
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        try {
          const ocrInputPath = isPdf ? await renderPdfPageToImage(file.path, pageNumber) : file.path
          let ocrText = await runTyphoonOcr(ocrInputPath, 1)
          let ocrRows = parseInvoicePages({
            text: ocrText,
            brand,
            sourceFilename,
            pageNumber,
            parseMethod: 'ocr',
          })

          if (rowsNeedOcr(ocrRows) && !nativeFallbackPages.find((page) => page.pageNumber === pageNumber)?.text.trim()) {
            ocrText = await runTyphoonOcr(ocrInputPath, 1)
            ocrRows = parseInvoicePages({
              text: ocrText,
              brand,
              sourceFilename,
              pageNumber,
              parseMethod: 'ocr',
            })
          }

          rows.push(...ocrRows)
        } catch (error) {
          const fallbackPage = nativeFallbackPages.find((page) => page.pageNumber === pageNumber)
          if (!fallbackPage) {
            throw error
          }

          warnings.push(
            `${sourceFilename} page ${pageNumber}: ${
              error instanceof Error ? error.message : 'Typhoon OCR failed'
            } Fallback to Native PDF.`,
          )
          rows.push(
            ...parseInvoicePages({
              text: fallbackPage.text,
              brand,
              sourceFilename,
              pageNumber,
              parseMethod: 'native',
            }),
          )
        }
      }
    }

    res.json({ rows, warnings, elapsed_ms: Math.round(performance.now() - startedAt) })
  } catch (error) {
    next(error)
  }
})

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  void _next
  const message = error instanceof Error ? error.message : 'Unexpected error'
  res.status(400).json({ error: message })
})

app.listen(port, () => {
  console.log(`OCR invoice API listening on http://localhost:${port}`)
})
