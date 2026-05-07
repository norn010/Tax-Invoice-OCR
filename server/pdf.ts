import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { PDFParse } from 'pdf-parse'

export async function extractNativePdfPages(filePath: string) {
  const parser = new PDFParse({ data: readFileSync(filePath) })
  try {
    const result = await parser.getText()
    return result.pages.map((page) => ({
      pageNumber: page.num,
      text: page.text,
    }))
  } finally {
    await parser.destroy()
  }
}

export async function getPdfPageCount(filePath: string) {
  const parser = new PDFParse({ data: readFileSync(filePath) })
  try {
    const info = await parser.getInfo()
    return info.total
  } finally {
    await parser.destroy()
  }
}

export async function renderPdfPageToImage(filePath: string, pageNumber: number) {
  const parser = new PDFParse({ data: readFileSync(filePath) })
  try {
    const result = await parser.getScreenshot({
      partial: [pageNumber],
      desiredWidth: 1800,
      imageBuffer: true,
      imageDataUrl: false,
    })
    const page = result.pages[0]
    if (!page?.data) {
      throw new Error(`Could not render PDF page ${pageNumber}`)
    }

    const outputPath = resolve('./server/uploads/rendered', `${Date.now()}-${pageNumber}.png`)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, page.data)
    return outputPath
  } finally {
    await parser.destroy()
  }
}
