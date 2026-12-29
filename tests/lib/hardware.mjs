// A real machine over its serial port, with the parts of the Machine client
// (machine.mjs) that the Tier 1 and Tier 2 runners use. tests/hardware.mjs
// drives it.
//
// The machine keeps its own console. With a video card fitted the serial mirror
// (IO_MODE bit 1) copies what it prints to serial, so the case shows on the
// screen as it runs, and what is compared went through the video console too.

import { execFileSync } from 'node:child_process'
import { constants, openSync, readdirSync, writeSync } from 'node:fs'
import { ReadStream } from 'node:tty'
import { AssertionError } from './assert.mjs'
import { stripCR, toWaitPattern } from './machine.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const BAUD = 19200
const PACE_MS = 2 // between typed characters; an echo takes about 1 ms
const RAW_MS = 100 // before a raw byte
const QUIET_MS = 40 // no byte for this long means the machine has stopped printing
export const HW_TIMEOUT_MS = 20000

export function findPort() {
  if (process.env.ACE_PORT) return process.env.ACE_PORT
  const names = readdirSync('/dev').filter((n) => /^(cu\.usbserial|ttyUSB)/.test(n)).sort()
  return names.length ? `/dev/${names[0]}` : null
}

/** Bytes to and from a tty, set raw with stty. */
export class SerialLink {
  constructor(path) {
    this.name = path
    this.fd = openSync(path, constants.O_RDWR | constants.O_NOCTTY | constants.O_NONBLOCK)
    const flag = process.platform === 'darwin' ? '-f' : '-F'
    execFileSync('stty', [flag, path, String(BAUD), 'raw', '-echo', '-crtscts', 'clocal', 'cs8', '-cstopb', '-parenb'])
    this.stream = new ReadStream(this.fd)
    this.stream.on('error', () => {})
  }

  onData(fn) { this.stream.on('data', (chunk) => fn(chunk.toString('latin1'))) }

  write(ch) {
    for (;;) {
      try { writeSync(this.fd, ch, null, 'latin1'); return } catch (error) { if (error.code !== 'EAGAIN') throw error }
    }
  }

  close() { this.stream.destroy() }
}

export class HardwareMachine {
  constructor(link) {
    this.link = link
    this.rx = ''
    this.lastAt = 0
    this.stored = false // the last line typed was a program line, which prints no OK
    link.onData((text) => { this.rx += text; this.lastAt = Date.now() })
  }

  close() { return this.link.close() }

  /** Has the machine finished with the last line, and is it waiting for the next? */
  #ready() {
    if (Date.now() - this.lastAt < QUIET_MS) return false
    return /(?:^|\n)OK\r\n$|\? ?$/.test(this.rx) || (this.stored && this.rx.endsWith('\r\n'))
  }

  async waitReady(timeoutMs = HW_TIMEOUT_MS) {
    const end = Date.now() + timeoutMs
    while (!this.#ready()) {
      if (Date.now() > end) return false
      await sleep(5)
    }
    return true
  }

  // A line is typed only once the machine is waiting for one: BASIC looks for
  // Ctrl+C as it runs, and a character typed ahead can be taken by that look.
  // Raw bytes (`<` in a transcript: Ctrl+C, the answer to FORMAT) wait only as long
  // as a quick hand would: Ctrl+C within a few ms of RUN stops the program before
  // its first line has started, and leaves CONT nothing to resume.
  async serialWrite(text) {
    const line = text.endsWith('\r')
    if (line) await this.waitReady()
    else await sleep(RAW_MS)
    const cursor = this.rx.length
    for (const ch of text) { this.link.write(ch); await sleep(PACE_MS) }
    if (line) { this.stored = /^\s*\d/.test(text); this.lastAt = Date.now() }
    return { cursor }
  }

  async serialRead(since = 0, max) {
    const data = max === 0 ? '' : this.rx.slice(since)
    return { data, cursor: this.rx.length }
  }

  async send(text, pattern, options = {}) {
    const { cursor } = await this.serialWrite(text)
    if (pattern == null) return { cursor, output: '' }
    return this.expectFrom(cursor, pattern, { ...options, sent: text })
  }

  async expectFrom(cursor, pattern, { timeoutMs = HW_TIMEOUT_MS, required = true, sent } = {}) {
    const source = pattern instanceof RegExp ? pattern.source : String(pattern)
    const regex = new RegExp(toWaitPattern(source))
    const end = Date.now() + timeoutMs
    // A pattern may end at the end of what has arrived, so a match counts once
    // the machine has gone quiet or more has come after it.
    for (;;) {
      const seen = this.rx.slice(cursor)
      const m = regex.exec(seen)
      if (m && (m.index + m[0].length < seen.length || Date.now() - this.lastAt >= QUIET_MS)) {
        return { cursor, output: stripCR(seen), matched: true }
      }
      if (Date.now() > end) break
      await sleep(5)
    }
    const output = stripCR(this.rx.slice(cursor))
    if (!required) return { cursor, output, matched: false }
    throw new AssertionError(
      `timed out after ${timeoutMs} ms waiting for /${source}/${sent ? ` after sending ${JSON.stringify(sent)}` : ''}. ` +
        `Console said:\n${output.split('\n').map((l) => '    ' + l).join('\n')}`,
    )
  }

  /** Give the machine the time `cycles` takes at 1 MHz to print something it shouldn't. */
  async settle(cursor, cycles = 200000) {
    await sleep(cycles / 1000)
    return stripCR(this.rx.slice(cursor))
  }

  /** Get back to the prompt from wherever the last case left the machine. */
  async recover() {
    for (let i = 0; i < 3; i++) {
      this.link.write('\x03')
      await sleep(300)
      this.link.write('\r')
      await sleep(300)
      const mark = this.rx.length
      for (const ch of 'POKE 774,PEEK(774)OR2:PRINT "#"\r') { this.link.write(ch); await sleep(PACE_MS) }
      this.stored = false
      this.lastAt = Date.now()
      if ((await this.expectFrom(mark, '^#$', { timeoutMs: 4000, required: false })).matched && (await this.waitReady(2000))) return true
    }
    return false
  }
}
