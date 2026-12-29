// While BASIC waits for a key it blinks a cursor: the cell the next character
// goes in, with its two colors exchanged. It is timed by the card's pictures, so
// it blinks at the same rate at any CPU clock, and it is gone before anything is
// printed, so it can leave nothing behind.

import { vram, ATTRIBUTES, NAME_TABLE_SIZE } from '../lib/cells.mjs'

export const name = 'a cursor blinks at the prompt and at INPUT, and leaves nothing behind'
export const profile = 'video'

const VID_CURSOR_ADDR = 0x0309
const VID_MODE = 0x0393
const PEN = 0x1f
const CURSOR = 0xf1
const PICTURE = 16667 // cycles, at 1 MHz and 60 Hz

const under = async (m) => (await vram(m, ATTRIBUTES + (await m.peekWord(VID_CURSOR_ADDR)), 1))[0]

// How long each phase lasts, in pictures, over four changes
async function phases(m, colors) {
  await m.pause()
  const lengths = []
  let last = await under(m)
  let since = await m.cycles()
  for (let i = 0; i < 1200 && lengths.length < 4; i++) {
    await m.runCycles(PICTURE / 4 | 0)
    const now = await under(m)
    m.assert(colors.includes(now), `the cell at the cursor is $${now.toString(16)}`)
    if (now === last) continue
    const at = await m.cycles()
    lengths.push((at - since) / PICTURE)
    last = now
    since = at
  }
  await m.start()
  return lengths.slice(1) // the first was already under way
}

async function strays(m) {
  await m.betweenPolls()
  const at = await m.peekWord(VID_CURSOR_ADDR)
  const cells = await vram(m, ATTRIBUTES, NAME_TABLE_SIZE)
  await m.start()
  return [...cells].filter((c, i) => c === CURSOR && i !== at).length
}

async function type(m, text, pictures = 40) {
  await m.type(text, 60)
  await m.waitFor({ cycles: pictures * PICTURE, run: 'turbo', timeoutMs: 30000 })
}

export async function run(m) {
  await m.start()
  await type(m, 'CLS\r')
  const prompt = await phases(m, [PEN, CURSOR])
  m.assertEqual(prompt.length, 3, 'changes at the prompt')
  for (const p of prompt) m.assert(p > 28 && p < 32, `a phase of ${p.toFixed(1)} pictures, not 30`)

  // Typing, a backspace, a wrap at the edge of the screen, and a scroll
  await type(m, '10 INPUT "NAME";A$X\b\r')
  await type(m, '20 REM ' + 'W'.repeat(60) + '\r', 80)
  for (let i = 0; i < 9; i++) await type(m, 'LIST\r')
  m.assertEqual(await strays(m), 0, 'cells left in the cursor\'s colors')

  await type(m, 'RUN\r')
  m.assertEqual((await phases(m, [PEN, CURSOR])).length, 3, 'changes at INPUT')
  await type(m, 'ADA\r')

  // In another mode the attributes are somebody else's memory
  await type(m, `NEW\r10 POKE ${VID_MODE},129:INPUT A\rRUN\r`, 80)
  m.assertEqual((await phases(m, [PEN, CURSOR])).length, 0, 'changes with the Text console disturbed')
}
