import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import sql from 'mssql'
import 'dotenv/config'

function boolFromEnv(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback
  return ['1', 'true', 'yes'].includes(value.toLowerCase())
}

function config(database: string): sql.config {
  const password = process.env.SQLSERVER_PASSWORD

  if (!password) {
    throw new Error('Set SQLSERVER_PASSWORD in .env before running npm run db:init.')
  }

  return {
    server: process.env.SQLSERVER_HOST ?? 'localhost',
    port: Number(process.env.SQLSERVER_PORT ?? 1433),
    database,
    user: process.env.SQLSERVER_USER ?? 'sa',
    password,
    options: {
      encrypt: boolFromEnv(process.env.SQLSERVER_ENCRYPT, false),
      trustServerCertificate: boolFromEnv(process.env.SQLSERVER_TRUST_SERVER_CERTIFICATE, true),
    },
  }
}

const databaseName = process.env.SQLSERVER_DATABASE ?? 'TaxInvoiceOCR'
const schema = readFileSync(resolve('./scripts/schema.sql'), 'utf8')

const masterPool = await sql.connect(config('master'))

try {
  await masterPool
    .request()
    .input('databaseName', sql.NVarChar(128), databaseName)
    .query(`
      IF DB_ID(@databaseName) IS NULL
      BEGIN
        DECLARE @sql NVARCHAR(MAX) = N'CREATE DATABASE ' + QUOTENAME(@databaseName);
        EXEC sp_executesql @sql;
      END
    `)
} finally {
  await masterPool.close()
}

const appPool = await sql.connect(config(databaseName))

try {
  await appPool.request().batch(schema)
} finally {
  await appPool.close()
}

console.log(`SQL Server database is ready: ${databaseName}`)
