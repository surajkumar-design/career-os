import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { defineConfig } from 'vite'

const resolve = createRequire(import.meta.url).resolve
// Tesseract resolves language files by name. Serve only these local assets.
const ocrFiles = new Map([
  ['worker.min.js', resolve('tesseract.js/dist/worker.min.js')],
  ['core.js', resolve('tesseract.js-core/tesseract-core-lstm.wasm.js')],
  ['eng.traineddata.gz', resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')],
])
const ocrAssets = {
  name: 'local-ocr-assets',
  configureServer(server) {
    server.middlewares.use('/ocr', (req, res, next) => {
      const file = ocrFiles.get(req.url.slice(1))
      if (!file) return next()
      res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
      res.end(readFileSync(file))
    })
  },
  generateBundle() {
    for (const [name, file] of ocrFiles) {
      this.emitFile({ type: 'asset', fileName: 'ocr/' + name, source: readFileSync(file) })
    }
  },
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), ocrAssets],
})
