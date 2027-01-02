import { spawnSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { registry } = require('playwright-core/lib/coreBundle')
const ffmpeg = registry.registry.findExecutable('ffmpeg').executablePath()

export async function installAudioCapture(page) {
  await page.addInitScript(() => {
    const Native = window.AudioContext
    window.AudioContext = class extends Native {
      constructor(...args) {
        super(...args)
        const destination = this.createMediaStreamDestination()
        const connect = AudioNode.prototype.connect, context = this
        AudioNode.prototype.connect = function(target, ...args) {
          if (this.context === context && target === context.destination) connect.call(this, destination)
          return connect.call(this, target, ...args)
        }
        // Preserve idle silence; do not record a microphone or autoplay game sound.
        const carrier = this.createOscillator(), quiet = this.createGain()
        quiet.gain.value = 0
        carrier.connect(quiet); quiet.connect(destination); carrier.start()
        const chunks = [], recorder = new MediaRecorder(destination.stream, { mimeType: 'audio/webm;codecs=opus' })
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
        window.capturedGameAudio = { recorder, chunks, started: performance.timeOrigin + performance.now() }
        recorder.start()
      }
    }
  })
}

export async function finishAudioCapture(page, videoStarted, silentVideo, output, audioFile) {
  const audio = await page.evaluate(() => new Promise((resolve, reject) => {
    const capture = window.capturedGameAudio
    if (!capture) { reject(Error('No player-enabled audio context was created')); return }
    capture.recorder.addEventListener('stop', () => {
      const reader = new FileReader()
      reader.onerror = () => reject(reader.error)
      reader.onload = () => resolve({ data: reader.result.split(',')[1], started: capture.started })
      reader.readAsDataURL(new Blob(capture.chunks, { type: 'audio/webm' }))
    }, { once: true })
    capture.recorder.stop()
  }))
  await writeFile(audioFile, Buffer.from(audio.data, 'base64'))
  return async () => {
    // Stream-copy the whole video. -shortest would cut off a quiet ending.
    const result = spawnSync(ffmpeg,
      ['-y', '-i', silentVideo, '-itsoffset', String(Math.max(0, (audio.started - videoStarted) / 1000)),
        '-i', audioFile, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-loglevel', 'error', output],
      { encoding: 'utf8' })
    if (result.error || result.status !== 0) {
      throw result.error ?? Error(result.stderr || 'Audio mux failed; install Playwright FFmpeg.')
    }
  }
}
