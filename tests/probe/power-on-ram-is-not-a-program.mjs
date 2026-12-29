// A cold start of BASIC keeps the program a reset left at $0800, so it has to
// tell one from whatever the RAM powered up holding (issue #7).
//
// The first image is an ACE's own RAM as it powered up on 2026-12-29: a pointer
// to $0C00, where the high byte was 0, was all it took to be a program, and a
// line typed after it listed with a line 65280 nobody typed. The others are each
// one step nearer to a real program.
//
// The emulator clears its RAM, so the image is written and the reset button
// pressed: BASIC meets it exactly as it does after a power-on.

import { coldBoot, BASIC_READY } from '../lib/boot.mjs'

export const name = 'what the RAM powers up holding is not taken for a program, and a real one is kept'

const START = 0x0800
const BAS_VARTAB = 0x035f
const BAS_WARM = 0x036f
const bytes = (hex) => hex.trim().split(/\s+/).map((b) => parseInt(b, 16))

const NOT_PROGRAMS = {
  'an ACE at power-on': `00 0c 00 ff 00 ff 00 00 00 40 00 ff 00 ff 00 00 00 00 00 ff 00 ff 00 00 00 05 00 ff 00 ff 00 00
    00 00 00 ff 00 ff 00 00 00 00 00 ff 00 ff 00 00 00 10 00 ff 01 ff 00 00 00 00 00 ff 00 ff 00 00`,
  'a pointer past its own line': '20 08 0a 00 96 00 00 00',
  'a line with no text': '05 08 0a 00 00 00 00',
  'half an end marker': '06 08 0a 00 96 00 34 00',
  'no end to the text': Array(0x140).fill('41').join(' '),
}

// 10 PRINT : 20 END, and a .prg: 10 SYS 2060 with machine code behind it
const PROGRAM = '06 08 0a 00 96 00 0c 08 14 00 80 00 00 00'
const PRG = '0a 08 0a 00 a5 32 30 36 30 00 00 00 a9 01 60'

async function resetWith(m, image) {
  await m.pause()
  await m.fillMem(START, 0x500, 0)
  await m.write(START, bytes(image))
  await m.write(BAS_WARM, [0]) // not the mark a running BASIC leaves
  return coldBoot(m, { cold: false, expect: BASIC_READY })
}

export async function run(m) {
  for (const [what, image] of Object.entries(NOT_PROGRAMS)) {
    const boot = await resetWith(m, image)
    m.assertWord(await m.peekWord(BAS_VARTAB), START + 2, `${what}: VARTAB`)
    m.assertMatch(boot.output, /^BASIC v2\.0 30718 BYTES FREE$/m, `${what}: the header`)
    await m.send('10 PRINT "HELLO"\r', /HELLO"/)
    const { output } = await m.send('LIST\r', '^OK')
    m.assertMatch(output, /^LIST\n10 PRINT "HELLO"\n\n?OK/m, `${what}: LIST after one line typed`)
  }

  await resetWith(m, PROGRAM)
  m.assertWord(await m.peekWord(BAS_VARTAB), START + bytes(PROGRAM).length, 'two lines: VARTAB')
  const two = await m.send('LIST\r', '^OK')
  m.assertMatch(two.output, /^10 PRINT\n20 END$/m, 'two lines: LIST after the reset')

  await resetWith(m, PRG)
  m.assertWord(await m.peekWord(BAS_VARTAB), 0x080c, 'a .prg: VARTAB, at the end of its BASIC line')
  const prg = await m.send('LIST\r', '^OK')
  m.assertMatch(prg.output, /^10 SYS2060$/m, 'a .prg: LIST after the reset')
}
