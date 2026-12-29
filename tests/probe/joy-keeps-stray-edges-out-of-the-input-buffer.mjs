// With no keyboard encoder fitted, CA1 and CB1 float, and moving CA2 and CB2 to
// read a stick made edges on them that became keys (issue #6). So KBDisable turns
// the two interrupts off, and KBEnable drops the strays and turns them on again.
//
// The emulator has no floating inputs, so what is pinned here is the bus: the
// writes, in order. On hardware the count of false keys is the test.
//
// A caller that polls the flags with the interrupts off (Wizards Lab does) has to
// find them off afterwards. And a real key that came in with the interrupts held
// off, as a game drawing with SEI has it, must reach the buffer. So must every key
// typed while a program does nothing but read the sticks: an encoder with a key
// waiting can send it the instant KBEnable gives the port back, and a first try at
// this fix threw that key away with the strays.

import { recordWrites, assertWrites } from '../lib/writes.mjs'

export const name = 'JOY turns the keyboard interrupts off around the read, and loses no key'

const IFR = 0x940d
const IER = 0x940e
const BOTH = 0x12 // CB1 and CA1

// SEI : wait for a key's flag : JSR KBDisable : JSR KBEnable : CLI : RTS
const LATE = [0x78, 0xad, 0x0d, 0x94, 0x29, BOTH, 0xf0, 0xf9, 0x20, 0x99, 0xa0, 0x20, 0x9c, 0xa0, 0x58, 0x60]

export async function run(m) {
  for (const read of ['JOY(1)', 'JOY(2)']) {
    const writes = await recordWrites(m, {
      start: IFR,
      end: IER,
      expect: 2,
      body: () => m.serialWrite(`PRINT ${read}\r`),
      settle: '^OK',
    })
    assertWrites(m, writes, [[IER, BOTH], [IER, 0x80 | BOTH]], `${read}: the interrupt registers`)
  }

  // Off already: left off
  await m.send(`POKE ${IER},${BOTH}\r`, '^OK')
  await m.send('PRINT JOY(1);JOY(2)\r', '^OK')
  m.assertMatch((await m.send(`PRINT PEEK(${IER}) AND ${BOTH}\r`, '^OK')).output, /^ 0$/m, 'IER after JOY, with both interrupts off before it')
  await m.send(`POKE ${IER},${0x80 | BOTH}\r`, '^OK')

  for (const line of ['10 N=0', '20 X=JOY(1):Y=JOY(2):K=INKEY:IF K=0 THEN 20', '30 IF K<>13 THEN N=N+1:GOTO 20', '40 PRINT "KEYS";N']) {
    await m.send(line + '\r', '\\n')
  }
  const typed = 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG 0123456789'.repeat(4)
  const { cursor: from } = await m.serialWrite('RUN\r')
  await m.waitFor({ cycles: 200000, run: 'turbo', timeoutMs: 20000 })
  await m.type(typed + '\r', 20)
  await m.expectFrom(from, `^KEYS ${typed.length}$`, { timeoutMs: 40000, sent: `${typed.length} keys while JOY is read` })

  await m.write(0x0a00, LATE)
  const { cursor } = await m.serialWrite('SYS 2560\r')
  await m.waitFor({ cycles: 200000, run: 'turbo', timeoutMs: 20000 })
  await m.type('7')
  await m.expectFrom(cursor, '^7', { timeoutMs: 20000, sent: 'a key while SYS 2560 holds interrupts off' })
}
