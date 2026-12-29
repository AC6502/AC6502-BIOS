#!/usr/bin/env node
//
// The suite's BASIC cases on a real machine, over its serial port.
//
//   tests/hardware.mjs --erase                  every case it can run
//   tests/hardware.mjs --filter gosub           the cases whose id matches
//   tests/hardware.mjs --emulator [--freq 2]    the same run on the emulator
//   tests/hardware.mjs --emulator --serial      ...with no video card
//   tests/hardware.mjs --list                   print the cases and stop
//
// It runs Tiers 1 and 2 as they are written (see README.md); Tier 3 needs the
// emulator's debugger. The machine must be at BASIC's prompt, with a serial
// card, and with nothing else using the port. ACE_PORT names the port; without
// it the first /dev/cu.usbserial-* (or ttyUSB*) is used.
//
// --erase lets it run the cases that write to storage and to the clock card.
// They erase disks 0, 1 and 7 of whichever medium is in, overwrite the clock's
// memory and set the clock. Without it they are skipped, and listed.

import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseBasic, runBasicCase } from './lib/basic.mjs'
import { parseConsole, runConsoleCase } from './lib/console.mjs'
import { findPort, HardwareMachine, HW_TIMEOUT_MS, SerialLink } from './lib/hardware.mjs'
import { Machine } from './lib/machine.mjs'

const TESTS = dirname(fileURLToPath(import.meta.url))
const HW_PRESENT = 781
const HW_BITS = { 'ram-l': 1, 'ram-h': 2, rtc: 4, cf: 8, serial: 16, gpio: 32, sid: 64, video: 128 }

// Cases written for a machine in a state the emulator starts in
const PREPARE = {
  'console/time-and-date-report-the-clock': ['SETDATE 20,26,1,1', 'SETTIME 0,0,0'],
}

// Cases that hold PAUSE to the clock. PAUSE counts CPU cycles for a 1 MHz
// machine, so at 2 MHz it is half as long.
const ONE_MHZ = new Set(['console/settime-and-setdate-round-trip', 'console/time-and-date-report-the-clock'])

// Cases that count to a big number: up to 80 s at 1 MHz
const SLOW = new Set(['console/cont-resumes-inside-a-loop-and-a-subroutine', 'console/ctrl-c-breaks-and-cont-resumes'])

const options = { filter: null, log: null, freq: '1' }
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i]
  if (arg === '--erase' || arg === '--emulator' || arg === '--serial' || arg === '--list') options[arg.slice(2)] = true
  else if (arg === '--filter' || arg === '--log' || arg === '--freq') options[arg.slice(2)] = argv[++i]
  else {
    console.log('usage: tests/hardware.mjs [--erase] [--filter PATTERN] [--log FILE] [--list] [--emulator [--freq 1|2] [--serial]]')
    process.exit(arg === '--help' || arg === '-h' ? 0 : 2)
  }
}

function load(tier, suffix, parse, start) {
  return readdirSync(join(TESTS, tier)).filter((f) => f.endsWith(suffix)).sort().map((file) => {
    const id = `${tier}/${basename(file, suffix)}`
    const parsed = parse(readFileSync(join(TESTS, tier, file), 'utf8'))
    const d = parsed.meta.directives
    const typed = (parsed.lines ?? parsed.steps.filter((s) => s.op === '>').map((s) => s.arg)).join('\n')
    const hw = d.hw ?? ''
    const selftest = d.selftest === 'must-fail'
    const timeoutMs = selftest ? 3000 : SLOW.has(id) ? 120000 : Math.max(HW_TIMEOUT_MS, Number(d.timeout ?? 0))
    const c = {
      id,
      hw: d.hw,
      selftest,
      storage: !hw.includes('-cf') && /\b(?:B?SAVE|B?LOAD|DIR|DEL|FORMAT)\b/.test(typed),
      clock: !hw.includes('-rtc') && /\b(?:NV[A-Z]+|SETTIME|SETDATE)\b/.test(typed + (PREPARE[id] ?? '')),
      ram: !hw.includes('-ram') && /\bBANK\b/.test(typed),
      vdp: /\b(?:SCREEN|VPOKE|VREG|PALETTE|SPRITE|SCROLL|LAYER)\b/.test(typed),
      run: (m) => start(m, parsed, { ...d, timeoutMs }),
    }
    if (d.profile && d.profile !== 'serial') c.skip = `needs the ${d.profile} profile's machine`
    else if (d.mode && d.mode !== 'basic') c.skip = `runs in the ${d.mode}, not BASIC`
    else if (/-serial|-all/.test(hw)) c.skip = 'takes the serial card away'
    else if ((c.storage || c.clock) && !options.erase) {
      c.skip = `writes to ${c.storage ? 'storage' : 'the clock card'}: needs --erase`
    }
    return c
  })
}

const cases = [
  ...load('basic', '.bas', parseBasic, (m, p, d) => runBasicCase(m, p.lines, d)),
  ...load('console', '.txt', parseConsole, (m, p, d) =>
    runConsoleCase(m, p.steps, { mode: d.mode, final: d.final, timeoutMs: d.timeoutMs }).then(() => ({ ok: true }))),
].filter((c) => !options.filter || new RegExp(options.filter).test(c.id))

if (options.list) {
  for (const c of cases) console.log(c.id + (c.skip ? `   (skipped: ${c.skip})` : ''))
  process.exit(0)
}

/** The emulator behind the same link, so the runner itself can be tried out. */
async function emulatorLink() {
  const machine = await Machine.launch({
    rom: join(dirname(TESTS), 'BIOS.bin'),
    args: ['--console', options.serial ? 'serial' : 'video', '--vdp', 'picovdp', '--freq', options.freq],
  })
  await machine.start('realtime')
  await new Promise((r) => setTimeout(r, 2500))
  let queue = Promise.resolve()
  let cursor = 0
  const link = {
    name: 'the emulator',
    onData(fn) {
      const poll = async () => {
        if (link.closed) return
        const got = await machine.serialRead(cursor)
        cursor = got.cursor
        if (got.data) fn(got.data)
        setTimeout(poll, 5)
      }
      poll()
    },
    write(ch) {
      queue = queue.then(() => machine.serialWrite(ch))
    },
    async close() {
      link.closed = true
      await queue
      await new Promise((r) => setTimeout(r, 50))
      await machine.close()
    },
  }
  return link
}

const path = options.emulator ? null : findPort()
if (!options.emulator && !path) {
  console.error("no serial port: is the machine's serial cable plugged in? (ACE_PORT names another)")
  process.exit(2)
}
const m = new HardwareMachine(options.emulator ? await emulatorLink() : new SerialLink(path))
const type = (line) => m.send(line + '\r', '^OK$')
const log = (entry) => options.log && appendFileSync(options.log, JSON.stringify(entry) + '\n')

async function format(disk) {
  await type(`DISK ${disk}`)
  await m.send('FORMAT\r', '\\(Y/N\\)')
  await m.send('Y', '^OK$')
}

let passed = 0
let checks = 0
const failed = []
const started = Date.now()
try {
  if (!(await m.recover())) throw new Error(`nothing answered on ${m.link.name}: is the machine at BASIC's prompt?`)
  const about = await m.send(`PRINT "=";PEEK(${HW_PRESENT});PEEK(65532)+256*PEEK(65533)\r`, '^= .*$')
  const [present, vector] = /\n= *(\d+) +(\d+)/.exec(about.output).slice(1).map(Number)
  const paused = Date.now()
  await type('PAUSE 200')
  const mhz = Date.now() - paused < 1500 ? 2 : 1
  if (mhz !== 1) for (const c of cases) if (ONE_MHZ.has(c.id)) c.skip ??= 'times PAUSE against the clock: needs 1 MHz'
  // A machine without a card can't run the cases that use it
  for (const [what, bit, card] of [['storage', HW_BITS.cf, 'storage card'], ['clock', HW_BITS.rtc, 'clock card'], ['ram', HW_BITS['ram-l'], 'RAM card']]) {
    if (!(present & bit)) for (const c of cases) if (c[what]) c.skip ??= `needs a ${card}`
  }
  console.log(`${m.link.name}: ${mhz} MHz, HW_PRESENT $${present.toString(16).toUpperCase()}, reset vector ${vector}\n`)
  log({ at: new Date().toISOString(), link: m.link.name, mhz, present, vector })

  for (const c of cases.filter((x) => !x.skip)) {
    const from = m.rx.length
    const t = Date.now()
    let result
    try {
      await type('NEW')
      if (c.storage) for (const disk of [1, 0]) await format(disk)
      for (const line of PREPARE[c.id] ?? []) await type(line)
      if (c.hw) {
        const away = c.hw.split(/[\s,]+/).filter(Boolean).map((w) => HW_BITS[w.slice(1)])
        await type(`POKE ${HW_PRESENT},${away.reduce((bits, bit) => bits & ~bit, present)}`)
      }
      result = await c.run(m)
    } catch (error) {
      result = { ok: false, message: error.message }
    }
    const ok = c.selftest ? !result.ok : result.ok
    const ms = Date.now() - t
    log({ at: new Date().toISOString(), id: c.id, ok, ms, ...(ok ? {} : { message: result.message, console: m.rx.slice(from) }) })
    if (!ok) failed.push(c.id)
    else if (c.selftest) checks++
    else passed++
    const why = ok ? '' : `\n${result.message ?? 'passed, but it is a self-check that must fail'}`
    console.log(`${ok ? 'ok    ' : 'not ok'} ${c.id}  ${ms} ms${why.replace(/\n/g, '\n         ')}`)

    // Leave the next case the machine this one started with
    if (!result.ok && !(await m.recover())) throw new Error(`the machine stopped answering after ${c.id}`)
    if (c.vdp && present & HW_BITS.video) await type('SCREEN 0')
    if (c.hw) await type(`POKE ${HW_PRESENT},${present}`)
    if (c.storage) await type('DISK 0')
  }
  await type('NEW')
} catch (error) {
  failed.push('the run')
  console.log(`\nSTOPPED: ${error.message}`)
} finally {
  await m.close()
}

const skipped = cases.filter((c) => c.skip)
if (skipped.length) console.log(`\nskipped:\n${skipped.map((c) => `  ${c.id}: ${c.skip}`).join('\n')}`)
const seconds = ((Date.now() - started) / 1000).toFixed(0)
const summary = `${passed} passed, ${failed.length} failed, ${checks} self-check, ${skipped.length} skipped in ${seconds}s`
console.log(`\n${summary}`)
log({ at: new Date().toISOString(), summary, failed })
process.exit(failed.length ? 1 : 0)
