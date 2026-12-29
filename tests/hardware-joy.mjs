#!/usr/bin/env node
//
// Does reading the joysticks put keys nobody pressed in the input buffer
// (issue #6)? For a real machine, over its serial port, at BASIC's prompt:
//
//   tests/hardware-joy.mjs [LABEL]
//
// It shows on a machine with a 65C22 and no keyboard encoder, whose CA1 and CB1
// inputs float. The emulator has no floating inputs, so this can't run there.
// Touch no key and no stick while it runs. Each line reads the ports 1,000 times;
// $01 is the input buffer's write pointer, so what it moves by is the keys added.
// Exit status: 0 if none were added, 1 if some were.

import { findPort, HardwareMachine, SerialLink } from './lib/hardware.mjs'

const path = findPort()
if (!path) {
  console.error("no serial port: is the machine's serial cable plugged in? (ACE_PORT names another)")
  process.exit(2)
}
const m = new HardwareMachine(new SerialLink(path))
const label = process.argv[2] ?? ''
let added = 0
try {
  if (!(await m.recover())) throw new Error(`nothing answered on ${path}: is the machine at BASIC's prompt?`)
  const about = await m.send('PRINT "=";PEEK(781);PEEK(65532)+256*PEEK(65533)\r', '^= .*$')
  console.log(`${label} HW_PRESENT and reset vector: ${/\n=(.*)/.exec(about.output)[1].trim()}`)
  await m.send('NEW\r', '^OK$')
  // T counts pointer steps read by read, so a wrap of the pointer isn't lost
  const program = [
    '10 INPUT P:T=0:V=0',
    '20 FOR I=1 TO 1000:A=PEEK(1)',
    '30 IF P=0 THEN X=PEEK(37888)+PEEK(37889)',
    '40 IF P>0 THEN X=JOY(P)',
    '50 D=PEEK(1)-A:IF D<0 THEN D=D+256',
    '60 T=T+D:IF X<>255*(1-(P=0)) THEN V=V+1',
    '70 NEXT I:PRINT "ADDED";T;"NOT 255";V',
  ]
  for (const line of program) await m.send(line + '\r', '\\n')
  for (const [p, what] of [[0, 'both ports read plainly'], [1, 'JOY(1)'], [2, 'JOY(2)'], [1, 'JOY(1) again'], [2, 'JOY(2) again']]) {
    await m.send('RUN\r', '\\? ?')
    const { output } = await m.send(`${p}\r`, '^ADDED.*$', { timeoutMs: 120000 })
    const [, t, v] = /ADDED *(\d+) *NOT 255 *(\d+)/.exec(output)
    if (p) added += Number(t)
    console.log(`${what.padEnd(26)} keys added ${t.padStart(6)}   reads that weren't $FF ${v}`)
  }
  await m.send('NEW\r', '^OK$')
} catch (error) {
  console.log('STOPPED', error.message)
  added = -1
} finally {
  await m.close()
}
process.exit(added === 0 ? 0 : 1)
