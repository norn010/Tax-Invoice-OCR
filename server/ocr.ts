import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

export async function runTyphoonOcr(filePath: string, pageNumber: number) {
  const scriptPath = resolve('./scripts/run_typhoon_ocr.py')
  const pythonBin = process.env.PYTHON_BIN ?? (process.platform === 'win32' ? 'py' : 'python3')
  const env = {
    ...process.env,
    PYTHONIOENCODING: 'utf-8',
    TYPHOON_OCR_API_KEY: process.env.TYPHOON_OCR_API_KEY ?? process.env.TYPHOON_API_KEY,
  }

  return new Promise<string>((resolveText, reject) => {
    const child = spawn(pythonBin, [scriptPath, filePath, String(pageNumber)], {
      env,
      windowsHide: true,
    })

    let stdout = ''
    let stderr = ''

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
    })

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
    })

    child.on('error', reject)

    child.on('close', (code) => {
      try {
        const payload = JSON.parse(stdout || '{}') as { text?: string; error?: string }
        if (code !== 0 || payload.error) {
          const message = payload.error || stderr || `Typhoon OCR exited with code ${code}`
          if (message.includes('Microsoft Store') || message.includes('Python was not found')) {
            reject(
              new Error(
                'Python launcher was not found. On Windows install dependencies with `py -m pip install -r requirements.txt`, or set PYTHON_BIN in .env.',
              ),
            )
            return
          }
          reject(new Error(message))
          return
        }
        resolveText(payload.text ?? '')
      } catch (error) {
        reject(error)
      }
    })
  })
}
