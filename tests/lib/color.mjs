// The values a BASIC line writes to register 7, the border, in order.
//
// Register writes are pairs on VC_REG: the value, then $80 | register. BASIC's
// cursor looks at STAT3 while it waits for a key, which is a pair too, so the
// recording starts between two of its looks and stays in step from there. Those
// looks are also how the end shows: the line is done once BASIC is waiting again
// with the line's marker, an @, on the screen.

import { render } from './video.mjs'
import { valueWritten } from './writes.mjs'

const VC_REG = 0x9c01
const SELECT_COLOR = 0x80 | 0x07
const SELECT_STATUS = 0x80 | 0x0f
const LIMIT = 4000
const IRQ_VECTOR = 0xfffe

export async function registerSevenWrites(m, line) {
  await m.clearBreaks()
  await m.betweenPolls()
  const irq = await m.peekWord(IRQ_VECTOR)
  await m.watch(VC_REG, 'write')
  try {
    await m.serialWrite('\r')
    const color = []
    let pair = []
    let looks = 0
    for (let writes = 0; writes < LIMIT;) {
      const result = await m.waitFor({ stopped: true, run: 'turbo', timeoutMs: 30000 })
      if (result.stop?.kind !== 'watchpoint') m.fail(`${line}: stopped on ${JSON.stringify(result.stop)}`)
      const regs = await m.regs()
      // The Enter key's interrupt can be taken straight after the write. A, X and
      // Y are still as they were; the write is behind the address on the stack.
      if (regs.PC === irq) regs.PC = await m.peekWord(0x0100 + regs.SP + 2)
      pair.push(await valueWritten(m, regs, result.stop.address))
      if (pair.length < 2) continue
      const [value, select] = pair
      pair = []
      if (select === SELECT_COLOR) color.push(value)
      if (select !== SELECT_STATUS) { writes += 2; continue }
      const screen = await m.screenText()
      if (value === 0 && screen.some((l) => l.includes('@') && !l.includes('CHR$'))) return color
      if (++looks === LIMIT) m.fail(`${line} never printed its marker:\n${render(screen)}`)
    }
    return m.fail(`${line}: more than ${LIMIT} command writes, and still going`)
  } finally {
    await m.clearBreaks()
  }
}
