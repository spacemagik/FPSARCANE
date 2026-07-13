// Pre-renders every character dialogue line to an .m4a using macOS `say`.
// These are the FALLBACK voices — drop hand-made ElevenLabs renders next to
// them as NN.mp3 and the game plays those instead (see ELEVENLABS_GUIDE.md).
//
// Run from game/:  node scripts/generate-voices.mjs
// Re-run whenever dialogue changes in src/lines.js.
//
// Files land in public/audio/voice/<characterId>/<NN>.m4a where NN is the
// line's 1-based position in allLines() from src/lines.js.

import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VOICE_LINES, allLines } from '../src/lines.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'audio', 'voice')

// Casting for the `say` fallbacks (rate is words per minute)
const CAST = {
  gizmo: { voice: 'Daniel', rate: 210 },
  nomad: { voice: 'Grandpa (English (US))', rate: 210 },
  lumenfox: { voice: 'Tessa', rate: 150 },
  ghoul: { voice: 'Whisper', rate: 180 },
}

// TTS reads some punctuation badly; smooth it out
function cleanForSpeech(text) {
  return text
    .replace(/\.\.\./g, ', ')
    .replace(/[—–]/g, ', ')
    .replace(/!!+/g, '!')
    .replace(/\?!/g, '?')
    .replace(/\bo'\B/gi, 'of ') // "gun o' yours" → "gun of yours"
}

let made = 0
let skipped = 0
for (const charId of Object.keys(VOICE_LINES)) {
  const dir = join(OUT, charId)
  mkdirSync(dir, { recursive: true })
  const { voice, rate } = CAST[charId]
  const lines = allLines(charId)
  lines.forEach((line, i) => {
    const nn = String(i + 1).padStart(2, '0')
    const out = join(dir, `${nn}.m4a`)
    if (existsSync(out)) { skipped++; return }
    const tmpTxt = join(dir, '_line.txt')
    const tmpAiff = join(dir, '_line.aiff')
    writeFileSync(tmpTxt, cleanForSpeech(line))
    execFileSync('say', ['-v', voice, '-r', String(rate), '-f', tmpTxt, '-o', tmpAiff])
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', tmpAiff, out])
    rmSync(tmpTxt)
    rmSync(tmpAiff)
    made++
    console.log(`${charId}/${nn}  "${line.slice(0, 55)}..."`)
  })
}
console.log(`\nDone. ${made} generated, ${skipped} already existed.`)
