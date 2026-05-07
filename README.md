# Tax Invoice OCR

React Vite app for scanning tax invoice PDFs/images and saving extracted rows to Microsoft SQL Server.

## Stack

- React + Vite + TypeScript
- Express API for upload, scan, save, and list
- Microsoft SQL Server via `mssql`
- Native PDF text extraction via `pdf-parse`
- Typhoon OCR fallback via a Python helper

## Setup

```bash
npm install
```

Create `.env` from `.env.example`.

For the SQL Server shown in SSMS as `LOCALHOST (... - sa)`, use:

```env
SQLSERVER_HOST=localhost
SQLSERVER_PORT=1433
SQLSERVER_DATABASE=TaxInvoiceOCR
SQLSERVER_USER=sa
SQLSERVER_PASSWORD=your-sa-password
SQLSERVER_ENCRYPT=false
SQLSERVER_TRUST_SERVER_CERTIFICATE=true
```

Then create the database and table:

```bash
npm run db:init
```

For Typhoon OCR:

```bash
py -m pip install -r requirements.txt
```

Set `TYPHOON_OCR_API_KEY` in `.env`, then run:

```bash
npm run dev
```

Web: `http://localhost:5173`

API: `http://localhost:5174`

## Database

Schema file: `scripts/schema.sql`

Default database: `TaxInvoiceOCR`

Table: `dbo.invoices`

Columns:

- `id`
- `brand`
- `company`
- `tax_id`
- `invoice_no`
- `invoice_date`
- `net_amount`
- `vat_amount`
- `source_filename`
- `created_at`
- `customer_name`
- `status`
- `parse_method`
- `page_number`
- `raw_text`
- `confidence`

## Usage

1. Select `Brand`.
2. Select scan mode:
   - `Auto`: read native PDF first, then use Typhoon OCR only if required fields are missing.
   - `Native PDF`: read the PDF text layer only.
   - `Typhoon OCR`: OCR every page.
3. Upload one or more PDF/PNG/JPEG files.
4. Click scan.
5. Review or edit rows in the table.
6. Save rows to SQL Server.

## Brand Parsers

Parser code: `server/parsers.ts`

Currently supported:

- `CHERY`
- `GWM`
- `GEELY`
- `WULING`
- `NISSAN`
- `OTHER`

To add another brand, add it to `brands` and create a brand-specific extractor.
