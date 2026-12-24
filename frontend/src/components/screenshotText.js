export function checkScreenshots(files) {
  if (files.length > 8) return 'Choose up to 8 screenshots at once.'
  if (files.some(file => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)))
    return 'Choose PNG, JPG or WebP screenshots.'
  if (files.some(file => !file.size || file.size > 10 * 1024 * 1024))
    return 'Each screenshot must be nonempty and no larger than 10 MB.'
  return ''
}

export function appendText(value, text) {
  return [value.trimEnd(), text.trim()].filter(Boolean).join('\n\n')
}

export async function extractScreenshots(files, signal, update, add) {
  const { createWorker } = await import('tesseract.js')
  signal.throwIfAborted()
  let worker
  let timer
  let finished = false
  let fail
  const failure = new Promise((_, reject) => {
    fail = reject
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  function timed(task) {
    clearTimeout(timer)
    return Promise.race([task, failure, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Text recognition timed out. Try a smaller crop.')), 120000)
    })])
  }
  let index = 0
  try {
    const init = createWorker('eng', 1, {
      workerPath: '/ocr/worker.min.js', corePath: '/ocr/core.js', langPath: '/ocr',
      workerBlobURL: false, cacheMethod: 'none',
      logger: event => {
        if (!signal.aborted && event.status === 'recognizing text')
          update('Reading screenshot ' + index + ' of ' + files.length + ' · ' + Math.round(event.progress * 100) + '%')
      },
      errorHandler: () => fail(new Error('Could not read this image. Try a clearer screenshot.')),
    })
    init.then(instance => { if (finished) instance.terminate() }, fail)
    worker = await timed(init)
    for (const file of files) {
      signal.throwIfAborted()
      update('Opening screenshot ' + (++index) + ' of ' + files.length)
      const bitmap = await timed(createImageBitmap(file))
      const { width, height } = bitmap
      if (width * height > 16000000 || height > 16000 || width > 16000) {
        bitmap.close()
        throw new Error('Crop large screenshots into smaller sections and try again.')
      }
      const canvas = document.createElement('canvas')
      const scale = Math.min(2, Math.max(1, 1200 / width), Math.sqrt(16000000 / (width * height)))
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      const { data } = await timed(worker.recognize(canvas))
      signal.throwIfAborted()
      if (!data.text.trim()) throw new Error('No text found in screenshot ' + index + '. Try cropping to the job description.')
      add(data.text)
    }
  } finally {
    clearTimeout(timer)
    finished = true
    worker?.terminate()
  }
}
