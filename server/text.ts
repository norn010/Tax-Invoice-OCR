export function normalizeThaiText(value: string) {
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

export function normalizeInvoiceText<T extends Record<string, unknown>>(row: T): T {
  return {
    ...row,
    company: typeof row.company === 'string' ? normalizeThaiText(row.company) : row.company,
    customer_name: typeof row.customer_name === 'string' ? normalizeThaiText(row.customer_name) : row.customer_name,
    source_filename: typeof row.source_filename === 'string' ? normalizeThaiText(row.source_filename) : row.source_filename,
    raw_text: typeof row.raw_text === 'string' ? normalizeThaiText(row.raw_text) : row.raw_text,
  }
}
