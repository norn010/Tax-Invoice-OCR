import sql from 'mssql'
import type { InvoiceRecord } from './types.ts'
import { normalizeInvoiceText } from './text.ts'

type DbInvoiceRow = Omit<InvoiceRecord, 'invoice_date' | 'created_at'> & {
  created_at?: Date | string
  invoice_date: Date | string | null
}

let poolPromise: Promise<sql.ConnectionPool> | null = null

function boolFromEnv(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback
  return ['1', 'true', 'yes'].includes(value.toLowerCase())
}

function sqlConfig(database = process.env.SQLSERVER_DATABASE ?? 'TaxInvoiceOCR'): sql.config {
  const user = process.env.SQLSERVER_USER ?? 'sa'
  const password = process.env.SQLSERVER_PASSWORD

  if (!password) {
    throw new Error('Set SQLSERVER_PASSWORD in .env before loading or saving invoices.')
  }

  return {
    server: process.env.SQLSERVER_HOST ?? 'localhost',
    port: Number(process.env.SQLSERVER_PORT ?? 1433),
    database,
    user,
    password,
    options: {
      encrypt: boolFromEnv(process.env.SQLSERVER_ENCRYPT, false),
      trustServerCertificate: boolFromEnv(process.env.SQLSERVER_TRUST_SERVER_CERTIFICATE, true),
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  }
}

export async function connectToDatabase(database?: string) {
  return sql.connect(sqlConfig(database))
}

async function getPool() {
  poolPromise ??= connectToDatabase()
  return poolPromise
}

function parseInvoiceDate(value: string) {
  if (!value) return null
  return new Date(`${value}T00:00:00`)
}

function formatDate(value: Date | string | null | undefined) {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function normalizeRow(row: DbInvoiceRow): InvoiceRecord {
  return normalizeInvoiceText({
    ...row,
    invoice_date: formatDate(row.invoice_date),
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  })
}

export async function insertInvoices(rows: InvoiceRecord[]) {
  const pool = await getPool()
  const transaction = new sql.Transaction(pool)

  await transaction.begin()

  try {
    for (const row of rows) {
      const normalizedRow = normalizeInvoiceText(row)
      await new sql.Request(transaction)
        .input('brand', sql.NVarChar(30), normalizedRow.brand)
        .input('company', sql.NVarChar(255), normalizedRow.company)
        .input('tax_id', sql.NVarChar(20), normalizedRow.tax_id)
        .input('invoice_no', sql.NVarChar(80), normalizedRow.invoice_no)
        .input('invoice_date', sql.Date, parseInvoiceDate(normalizedRow.invoice_date))
        .input('net_amount', sql.Decimal(18, 2), normalizedRow.net_amount)
        .input('vat_amount', sql.Decimal(18, 2), normalizedRow.vat_amount)
        .input('source_filename', sql.NVarChar(255), normalizedRow.source_filename)
        .input('customer_name', sql.NVarChar(255), normalizedRow.customer_name)
        .input('status', sql.Int, normalizedRow.status)
        .input('parse_method', sql.NVarChar(20), normalizedRow.parse_method)
        .input('page_number', sql.Int, normalizedRow.page_number)
        .input('raw_text', sql.NVarChar(sql.MAX), normalizedRow.raw_text)
        .input('confidence', sql.Decimal(5, 2), normalizedRow.confidence)
        .query(`
          INSERT INTO dbo.invoices (
            brand, company, tax_id, invoice_no, invoice_date, net_amount, vat_amount,
            source_filename, customer_name, status, parse_method, page_number, raw_text, confidence
          )
          VALUES (
            @brand, @company, @tax_id, @invoice_no, @invoice_date, @net_amount, @vat_amount,
            @source_filename, @customer_name, @status, @parse_method, @page_number, @raw_text, @confidence
          )
        `)
    }

    await transaction.commit()
  } catch (error) {
    await transaction.rollback()
    throw error
  }

  const saved = await pool
    .request()
    .input('limit', sql.Int, rows.length)
    .query<DbInvoiceRow>('SELECT TOP (@limit) * FROM dbo.invoices ORDER BY id DESC')

  return saved.recordset.map(normalizeRow)
}

export async function listInvoices(limit = 100) {
  const pool = await getPool()
  const result = await pool
    .request()
    .input('limit', sql.Int, limit)
    .query<DbInvoiceRow>('SELECT TOP (@limit) * FROM dbo.invoices ORDER BY id DESC')

  return result.recordset.map(normalizeRow)
}
