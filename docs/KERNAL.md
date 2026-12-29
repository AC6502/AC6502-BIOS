# The Kernal

How BIOS 2.x starts the machine, how it drives each card, how memory is laid out, and every routine a program or
a cartridge can call. [The assembly chapters of the docs](https://docs.ac6502.org/assembly) teach the same from the
start. BASIC is in [BASIC.md](BASIC.md).

## Boot Sequence

The AC6502 family of computer systems is a modular design where every I/O card is optional. On reset, the Kernal probes each I/O slot to discover which hardware is installed and records the results in a single bitmask byte at `HW_PRESENT` (`$030D`). Only detected hardware is initialized — missing cards are silently skipped and never cause a hang.

The probe-and-boot sequence is:

1. **Clear `HW_PRESENT`** — all bits start at zero
2. **Probe each I/O slot** — RAM (read-back), RTC (NVRAM read-back), CompactFlash (an empty slot in two reads; otherwise BSY/RDY, polled for up to 3.0 s and timed: `CF_PROBE_POLLS`), Serial (TDRE after reset), GPIO/VIA (DDR read-back), SID (voice 3's noise must change between reads), Video (`STAT4` reads `$AC` and `STAT6` b7, the built-in font, is set — see [Video](#video))
3. **Conditionally initialize** — each subsystem is only initialized if its probe succeeded. The video card is only put back in its reset-time state (the legacy submode, unscrolled); the Text console comes up the first time something is printed
4. **Console auto-detection** — if video is present, `IO_MODE` is set to video; if only serial is present, output is routed to the serial port; if neither is found, `IO_MODE` is left unchanged (no halt — allows cartridges with their own display hardware to boot). Either way the serial mirror is off after a boot
5. **Beep** — a short tone on the SID (skipped silently if SID absent; provides audible feedback that the system is alive)
6. **Boot vector check** — if `BOOT_VECTOR` (`$035B`) is non-zero, jump to the address stored there (cartridge or external program takes over). Otherwise continue to normal boot
7. **Console check** — verify that at least video or serial is present. If neither is found and no boot vector was set, the CPU halts (interactive boot requires a console)
8. **BASIC** — every reset is a cold BASIC start: the header prints, variables are cleared, and a program at `$0800` is kept. On video the screen is cleared and a color "AC6502" logo is drawn above the header; a serial console gets the text alone, left aligned:

```
AC6502 BIOS v2.2
BASIC v2.0 30718 BYTES FREE
RAM RTC CF SER VIA SID VDP

OK
```

   The third line names the cards the probe found, in `HW_PRESENT`'s bit order.

### Hardware Presence Flags

The `HW_PRESENT` byte at `$030D` can be read from user code, or from BASIC with `PEEK(781)`. Each bit corresponds to an I/O slot:

| Bit | Mask | Card |
|-----|------|------|
| 0 | `$01` | RAM card low (IO 1) |
| 1 | `$02` | RAM card high (IO 2) |
| 2 | `$04` | RTC DS1511Y or DS1501 (IO 3) |
| 3 | `$08` | CompactFlash (IO 4) |
| 4 | `$10` | Serial R6551AP (IO 5) |
| 5 | `$20` | GPIO/VIA 65C22 (IO 6) |
| 6 | `$40` | SID/ARMSID (IO 7) |
| 7 | `$80` | Video: a PICOVDP with the built-in font (IO 8) |

### Graceful Degradation

All hardware-dependent operations are guarded at every level — Kernal and BASIC:

- **CompactFlash absent** — `LOAD`, `SAVE`, `DIR`, `DEL`, `BLOAD`, `BSAVE`, `FORMAT` in BASIC print `NO DEVICE`; `StWaitReady` returns an error at once when the boot probe found no card, and times out instead of hanging on a card that stops answering
- **Serial absent** — IRQ handler skips serial status polling; the RTS flow control writes that `ReadBuffer` (and so `Chrin`) makes are suppressed; XModem `LOAD`/`SAVE`/`BLOAD`/`BSAVE` return an error
- **GPIO/VIA absent** — `SysDelay` falls back to a calibrated software busy-loop; `JOY()` returns `$FF` (every line reads released, as an untouched stick does); keyboard IRQ check is skipped
- **SID absent** — `Beep`, `SOUND`, `VOL`, `SidPlayNote`, `SidSilence`, `SidSetVolume` silently return
- **Video absent** — `CLS`, `LOCATE`, `COLOR`, `SCREEN`, `VPOKE`, `VREG`, `PALETTE`, `VLOAD`, `SPRITE`, `SCROLL` and `LAYER` silently skip (arguments are still consumed); `VPEEK()` and `VSTAT()` return 0; `VSYNC` waits 2 cs; `VideoClear`, `VideoSetCursor` and `VideoSetColor` skip with them, so a cartridge calling the slot gets the same treatment; the VDP entries (`VdpInfo` through `VdpStatus`) return carry set having written nothing, and `WaitVBlank` waits 2 cs; console auto-switches to serial. An empty slot, a TMS9918A, and a PICOVDP whose firmware lacks the built-in font all count as absent

The two silent rows are silent because a screen and a speaker have nothing to report back — the statement had no answer to return, so there is nothing an error could say. The rows that move *data* (CompactFlash, RTC) raise `NO DEVICE` instead, because there the program asked for something it did not get. Either way the arguments are parsed and range-checked first: `LOCATE 24,0` and `VOL 16` are `ILLEGAL QUANTITY` on a machine with no screen and no sound card, so a program is wrong or right everywhere rather than only where it was written.
- **RTC absent** — `TIME`, `DATE`, `SETTIME`, `SETDATE`, `NVRAM` (write), `NVSAVE`, `NVLOAD` and `NVERASE` in BASIC print `NO DEVICE`; `NVRAM()` (read) and `NVSTAT()` return 0, `NVFIND()` returns -1; the save-slot routines `NvStat` through `NvFormat` set carry without touching the card

## Video

The console is an [AC6502-PICOVDP](https://github.com/AC6502/AC6502-PICOVDP) in its 40×24 Text mode, 6×8 cells, with a color for every cell. The Kernal and BASIC need nothing else from the card than `SPEC.md` describes; the section numbers below are that file's.

**Detection.** The boot probe selects `STAT4` and looks for `$AC`, records `STAT5` (firmware version) in `VDP_FW` and `STAT6` (capabilities) in `VDP_CAPS`, and sets `HW_VID` only if `STAT6` b7 says the card has the built-in font. The ROM carries no character set, so a card without it is not a console. A TMS9918A takes the probe's select as a harmless register 7 write and is left alone.

**The console comes up on first use.** `KernalInit` leaves the card as its own reset leaves it — the legacy submode, where a program that writes `M1`/`M2`/`M3` and its tables itself gets what a TMS9918 gave it. The first `Chrout`, `VideoClear`, `VideoSetCursor`, `VideoGetCursor` or `VideoSetColor` calls `InitVideo` and clears the screen. BASIC's header is that first output.

**`InitVideo`** writes the Text layout with the display off — name table `$0000`, attributes `$0400`, pattern table `$0800`, palette at `$FC00` (`PALBASE` = `$3F`), layer 1 and sprites off — then writes `FONT` (`$30`) for font `$00` and waits for the vertical blank at which the card copies it into `$0800` (§7), restores palette row 0 (the sixteen TMS9918 colors), sets the border to `VID_BORDER` and turns the display on. All of that happens with the display off, and a blanked card shows the border color over the whole screen, so the border written here is the one the console is about to want: a caller with a border of its own sets `VID_BORDER` before the console comes up. It does not clear the screen. It is also the way back to text for a program that changed modes, moved tables or overwrote the glyphs.

**Per-cell color.** Every character is written with an attribute byte, `fg<<4 | bg`, from the pen `VID_PEN`. `COLOR` and `VideoSetColor` set the pen, so text already on screen keeps its colors; `CLS` fills the whole screen with the pen. The pen survives `NEW`, `RUN`, `CLR` and errors; only `KernalInit` resets it, to `$1F` (black on white).

**The border.** Register 7 is write-only, so the Kernal keeps the border it holds in `VID_BORDER` — the pen's background, unless `COLOR fg,bg,border` gave one of its own. `InitVideo` writes it, which is what puts the border back when a program returns to the Text console, and what the console's first use shows while it comes up. The pen and the border are both stored before that bring-up, so `COLOR 2,5,12` on a console that has not been used yet comes up in border 12 over a screen of pen `$25` — one color, not the old one and then the new one.

**Hardware scroll.** Scrolling moves layer 0's origin (`L0SCRY`) down a row and clears the row that becomes the bottom line; nothing is copied. `VID_TOP` is the name-table row shown at the top, so a cell's address is `((row + VID_TOP) mod 24) × 40 + column`. `VideoGetCursor` still returns screen coordinates.

**Ports and the pointer.** The card has two complete port pairs (§4): port A at `$9C00`/`$9C01` and port B at `$9C02`/`$9C03`, each with its own VRAM pointer, command flip-flop and status select.

- The Kernal uses **port A only** and never touches port B. Port B is for interrupt handlers (see [Chaining an IRQ Handler](#chaining-an-irq-handler)), so no VDP work needs `sei`/`cli` around it.
- `VBANK` (register `$08`) and `VINC` (`$09`) are shared by both ports. Every Kernal entry assumes and leaves `VBANK` = 0 and `VINC` = +1. A program or handler that changes either puts it back, or calls `InitVideo`, before anything is printed.
- Outside the boot probe, the Kernal reads `STAT0` only where a caller asks it to (`VdpStatus` with `X` = 0, `VSTAT(0)`). `WaitVBlank` polls `STAT3`, so the `STAT0` flags and `STAT1` latches a program relies on are left alone.

**Back to text.** `VID_MODE` (`$0393`) records whether the Text console is intact. `SCREEN` 1–3, `VREG 13`, `SPRITE`, `SCROLL`, `LAYER` and the matching Kernal entries mark it disturbed; when a BASIC program stops, BASIC then calls `InitVideo` and clears the screen. `VPOKE` and `PALETTE` do not, so glyphs redefined in Text mode survive `END`.

The video variables, after `NV_ID`:

| Address | Name | Meaning |
|---------|------|---------|
| `$0391` | `VID_PEN` | Attribute byte for new output, `fg<<4 \| bg` |
| `$0392` | `VID_TOP` | Name-table row shown at the top (0–23); `L0SCRY` = `VID_TOP` × 8 |
| `$0393` | `VID_MODE` | `$00` console not set up since `KernalInit`; `$01` Text console intact; otherwise the `VMODE` last set, b7 = disturbed |
| `$0394` | `VDP_FW` | `STAT5` at boot, `$00` if no PICOVDP |
| `$0395` | `VDP_CAPS` | `STAT6` at boot, `$00` if no PICOVDP |
| `$0396–$0397` | `VDP_L0CTRL_SHADOW`, `VDP_L1CTRL_SHADOW` | What was last written to the write-only `L0CTRL`/`L1CTRL` |
| `$0398–$039B` | `VDP_P0`–`VDP_P3` | Parameters for `VdpSprite` and `VdpSetScroll` |
| `$039C` | `VID_BORDER` | The border the console shows, register 7's low nibble; `$0F` from `KernalInit` |
| `$039D` | `KB_IER` | The keyboard interrupts `KBDisable` turned off, for `KBEnable` |

## Keyboard

Both a PS/2 keyboard (via CA1 interrupt) and a matrix keyboard (via CB1 interrupt) are supported simultaneously. Key presses are queued in a 256-byte ring buffer at `$0200–$02FF` and read via `Chrin`.

## Joystick

Two joystick ports are supported. `ReadJoystick1` and `ReadJoystick2` each return a bitmask byte in `A`:

```
Bit:  7   6   5   4   3   2   1   0
      R   L   D   U   Y   X   B   A
```

The joysticks share the VIA's two ports with the keyboard encoders, so a read cannot happen until the encoders let go of the lines. Each read therefore runs a fixed sequence:

1. `KBDisable` (`$A099`) turns the keyboard's two interrupts off, raises `CB2`/`CA2` to tell both encoders to release the ports, then busy-waits ~200 µs so they have time to go high-impedance.
2. The 6502 reads the raw port directly — `GPIO_PORTB` for joystick 1, `GPIO_PORTA` for joystick 2.
3. `KBEnable` (`$A09C`) lowers `CB2`/`CA2` to hand the ports back to the encoders, and turns those interrupts on again.

The interrupts are off because on a machine with no encoder nothing drives `CA1` and `CB1`, and moving `CA2` and `CB2` beside them made edges that arrived as keys. A key an encoder sends just as it is asked to let go is still put in the input buffer. A program that polls the interrupt flags with these interrupts off finds them off afterwards.

The keyboard is briefly offline for the duration — roughly 200 µs per read — but the encoders buffer PS/2 and matrix keystrokes across the gap and resume their scan where they left off, so nothing is dropped. Because both ports are released together, both sticks can be read in a single disable/enable window: a caller that wants both at once should bracket two raw reads with its own `KBDisable`/`KBEnable` rather than paying the settle twice. This is exactly what `JOY()` in BASIC does, one stick at a time.

## CompactFlash Storage

A simple flat filesystem is stored on a CompactFlash card (true 8-bit IDE). The card is divided into up to **256 disk banks** of 1 MB each (2048 sectors × 512 bytes), giving a maximum usable capacity of **256 MB**. The current disk bank is selected with `DISK n` in BASIC (or `FsSetDisk`), and resets to 0 (disk 0) on power-on or reset.

Within each disk, the directory lives at the first sector (LBA `n×2048`) and holds up to **16 entries** (8.3 filenames). Data sectors follow contiguously. The filesystem prevents a file on one disk from spilling into the next disk's region.

`LOAD`/`SAVE`/`DIR`/`DEL` in BASIC, and the Kernal's filesystem entries, all operate on the currently selected disk bank. `BLOAD` and `BSAVE` load/save raw binary data to/from any memory address, making it straightforward to load game maps, graphics, or data files while a program is running.

Assembly programs can access disk storage directly through the Kernal jump table (see `FsLoadFileAddr`, `FsSaveFileAddr`, `FsSetDisk`, and `FsFormatDisk` below).

**The boot probe waits for the card, and says how long it waited.** A card starts up when the machine does; cards measured on a KIM took 426 to 545 ms. The probe first checks for an empty slot, which reads `$8C` at `$8C07` and `$8F` at `$8F07` (open bus: nothing drives the bus there), and skips the wait if so. Otherwise it polls the status once every 100 cycles until the card reports ready, for up to 30,000 polls (3.0 s at 1 MHz, 1.5 s at 2 MHz); a card that never comes ready is recorded as absent until the next reset. Two bytes are left for a `PEEK` afterwards: `CF_PROBE_POLLS` (`$0376–$0377`, `PEEK(886)+256*PEEK(887)`) is how many polls found the card not ready, so tenths of a millisecond at 1 MHz; 30,000 means it never answered ready, and 0 with no card found means the slot was empty. `CF_PROBE_STAT` (`$0378`, `PEEK(888)`) is the first status byte it read: `$80` from a busy card, `$8C` from an empty slot.

## Serial I/O & XModem Transfer

A 6551 ACIA provides a serial port at 19200 baud (8-N-1). The `IO_MODE` Kernal variable selects whether `Chrout` routes to video or serial. With a video console, BASIC reads the serial line as well as the keyboard. `LOAD`/`SAVE`, and `BLOAD`/`BSAVE`, without a filename use the standard XModem protocol (128-byte blocks with checksum) to transfer programs and raw bytes over serial. The receiver initiates the transfer by sending NAK; the sender responds with data blocks; each block is acknowledged before the next is sent. The last block is padded with SUB (`$1A`). Compatible with any terminal program that supports XModem (checksum mode).

**The serial mirror.** With a video console, BASIC answers on the screen only, so a terminal or a program on the serial line can type but can't see the reply. `POKE 774,2` sets bit 1 of `IO_MODE` (`IO_MIRROR`), and from then on every character `Chrout` puts on the screen goes to serial as well: BASIC's output, the echo of each line typed (at the keyboard or over serial), the Monitor, error messages and the `BRK` report. `POKE 774,0` turns it off, and so does every boot, cold or warm. A program can do the same with `SetIOMode` (`A` = 2). Bit 1 means nothing when bit 0 is set (the serial console) or there is no serial card.

- **It is a transcript, not a picture of the screen.** What is drawn without `Chrout` doesn't reach the line: `CLS`, `LOCATE`, `COLOR`, `VPOKE` and `VideoChroutRaw`.
- **It costs speed only when the output is continuous.** A character holds the line for about 520 µs at 19200 baud, so with the mirror on the console can't print faster than about 1,900 characters a second. BASIC printing whole lines runs at about 3,300 a second on video alone (1 MHz), so a loop like that slows by about 1.7 times. The mirror writes each byte as soon as the ACIA can take it and doesn't wait for it to go, so a program that prints between other work hardly notices.
- **A stalled line never holds up the screen.** `CTS` high stops the ACIA's transmitter: a terminal holding it, or a card that takes `CTS` from the cable with nothing plugged in. If the ACIA hasn't taken a byte after about 7.6 ms (at 1 MHz), the mirror drops it and sets `MIRROR_STALL` (`$0379`); while that is set, each byte gets one look and is dropped if the line is still stopped. The first byte the line takes again clears it. Over the input buffer's high mark the mirror drops bytes too, as `SerialChrout` does, so a paste still lands.
- **XModem keeps it.** A `LOAD`, `SAVE`, `BLOAD` or `BSAVE` over XModem makes serial the console for the transfer and puts `IO_MODE` back afterwards, mirror bit included.

When an XModem transfer is initiated, the system prints `XMODEM RX READY` (receive) or `XMODEM TX READY` (send) and waits up to ~60 seconds for the terminal program to start the transfer, giving ample time to configure and begin the transfer in your terminal program.

## Real-Time Clock

A DS1511Y RTC, or a DS1501 with its own 6 pF crystal, provides time and date. The boot probe clears Control B's Crystal Select bit, which a DS1501 needs at 0 for that crystal and a DS1511Y ignores. `RtcReadTime` returns hours/minutes/seconds in `A`/`X`/`Y` (binary). `RtcReadDate` returns date/month/year. 256 bytes of battery-backed NVRAM are accessible via `RtcReadNVRAM` / `RtcWriteNVRAM`.

### NVRAM Save Slots

The NVRAM is also a game-save area of **16 slots**, which the Kernal reads and writes by slot number (`NvStat`, `NvRead`, `NvWrite`, `NvErase`, `NvFind`, `NvFormat`, from `$A09F`). Slot `n` occupies NVRAM `n*16` to `n*16+15`:

| Offset | Contents |
|--------|----------|
| `+$0` | Owner ID. `$00` means the slot is free; any other value is an identity byte the game chooses |
| `+$1` | Checksum |
| `+$2–$F` | 14 payload bytes |

The checksum covers the owner ID and the 14 payload bytes, in that order, skipping the checksum byte itself:

```
ck = $A6
for each byte b:  ck = rotate_left_8(ck) EOR b
```

The rotate catches transposed bytes, which a plain sum would miss. The nonzero seed stops an all-`$FF` slot, which is what an erased or unpowered part holds, from passing. Each slot is validated on its own, with no shared directory, so one damaged slot never takes the others with it.

`NvStat` reports a slot as `NV_EMPTY` (0, owner ID `$00`), `NV_VALID` (1, checksum agrees) or `NV_BAD` (2, checksum does not). All six follow the same rules:

- **Carry set means the call did nothing.** That covers no RTC fitted, a slot number of 16 or more, `NvWrite` given `NV_ID` = 0 (use `NvErase`), `NvFind` with no match, and `NvRead` on a slot that is not `NV_VALID`. A failed `NvRead` still returns the status in `A` and the owner ID in `Y`, so a game can tell "no save yet" from "your save is damaged". It never writes the buffer.
- **`X` is preserved** by `NvStat`, `NvRead`, `NvWrite` and `NvErase`, so a loop over the slots needs no reload. `NvRead` and `NvWrite` clobber `STR_PTR` (`$02–$03`), as `PrintStr` does.
- **The caller's decimal and interrupt flags come back unchanged.** A game that keeps its score in decimal mode can save safely. Interrupts are held off for the few hundred microseconds a slot copy takes, because the copy uses the DS1511Y's burst mode, where every access of the data port moves the address. For the same reason, **an NMI handler must not touch NVRAM**, since NMI cannot be masked.
- **Burst mode is off again on return**, so `RtcReadNVRAM` / `RtcWriteNVRAM` keep their one-byte-per-call behavior.
- `NvFind` matches damaged slots as well as valid ones, and returns the lowest-numbered match. A game that finds its ID and then gets carry from `NvRead` knows its save was damaged, rather than starting over as if it had none.

A typical startup and save, where `SAVE_BUF` is the game's own 14 bytes:

```asm
        lda #MY_GAME_ID
        jsr NvFind              ; X = my slot, carry set if none
        bcc @Load
        lda #$00
        jsr NvFind              ; X = first free slot
        bcs @NoRoom
        stx SaveSlot
        ...
@Load:  stx SaveSlot
        lda #<SAVE_BUF
        ldy #>SAVE_BUF
        jsr NvRead              ; carry set, A = NV_BAD: tell the player
        ...
        ; later, to save
        lda #MY_GAME_ID
        sta NV_ID
        ldx SaveSlot
        lda #<SAVE_BUF
        ldy #>SAVE_BUF
        jsr NvWrite
```

From BASIC, see [`SAVEMGR.BAS`](BASIC.md#savemgrbas--save-slots-from-basic).

## Sound

A SID chip provides audio output. The `Beep` Kernal routine plays a ~475 Hz tone on voice 1. Use `SidPlayNote` to play any frequency on any of the three voices, `SidSilence` to stop all voices, and `SidSetVolume` to set the master volume (0–15).

## Memory Map

### ROM (`$8000–$FFFF`, 32KB)

| Range | Size | Contents |
|-------|------|----------|
| `$8000–$9FFF` | 8KB | I/O space (hardware registers) |
| `$A000–$A0FF` | 256B | **Kernal jump table** (public API) |
| `$A100–$BFFF` | ~8KB | Kernal routines |
| `$C000–$FEFF` | ~16KB | BASIC interpreter (5-byte floating-point) |
| `$FF00–$FFF9` | 250B | Wozmon (Apple I machine-code monitor) |
| `$FFFA–$FFFF` | 6B | CPU vectors (NMI / RESET / IRQ) |

### RAM (`$0000–$7FFF`, 32KB)

| Range | Size | Purpose |
|-------|------|---------|
| `$0000–$00FF` | 256B | Zero page (Kernal + BASIC workspace) |
| `$0100–$01FF` | 256B | CPU stack — and therefore BASIC's `GOSUB` and `FOR` frames, which are pushed onto it |
| `$0200–$02FF` | 256B | Keyboard input ring buffer |
| `$0300–$03FF` | 256B | Kernal variables (vectors, cursor, `HW_PRESENT`, `CF_DISK`, `BOOT_VECTOR`, RTC, FS state including `FS_IO_ADDR`, the CF probe's `CF_PROBE_POLLS` and `CF_PROBE_STAT` at `$0376–$0378`, the serial mirror's `MIRROR_STALL` at `$0379`, BASIC runtime, `NV_ID` at `$0390`, the video variables at `$0391–$039C`, `KB_IER` at `$039D`, the cursor's at `$0320–$0323`; `$039E–$03FF` unassigned) |
| `$0400–$04FF` | 256B | `BAS_LINBUF` — the raw input line, as typed |
| `$0500–$05FF` | 256B | `BAS_TOKBUF` — tokenizing scratch |
| `$0600–$07FF` | 512B | `FS_SECTOR_BUF` — CompactFlash sector buffer, overwritten by **any** filesystem call (`LOAD`, `SAVE`, `DIR`, `DEL`, `BLOAD`, `BSAVE`, `FORMAT`) |
| `$0800–$7FFF` | ~31KB | Program text grows up from `$0800`; numeric/string variables follow; arrays then string heap grow down from `$8000` |

> **None of `$0400–$07FF` is free memory**, despite `BIOS.inc` naming `$0400` `USER_VARS` — a legacy name kept only because Wozmon builds its input buffer on it. The free RAM is `$003A–$00FF` in zero page (for a machine-code program that has taken the machine over; not underneath a running BASIC, which uses that space as it interprets) and everything above your program up to `$8000`.

## Kernal Jump Table (`$A000`)

All public Kernal entry points are accessed through stable 3-byte `jmp` slots. Call these addresses from your own code — the implementation behind each slot can change without breaking your program.

The table is a fixed 256 bytes: the 72 published slots below, then 13 reserved slots (`$A0D8–$A0FE`) that return immediately, then one pad byte. New entry points are appended into the reserved space, so no existing address ever moves. Calling a reserved slot on a BIOS that has not filled it in yet returns cleanly rather than crashing.

| Address | Label | Description |
|---------|-------|-------------|
| `$A000` | `Chrout` | Output one character (routed by `IO_MODE`) |
| `$A003` | `Chrin` | Read one character from the input buffer |
| `$A006` | `WriteBuffer` | Push byte into the input buffer |
| `$A009` | `ReadBuffer` | Pop byte from the input buffer |
| `$A00C` | `BufferSize` | Return number of bytes waiting in buffer |
| `$A00F` | `SetIOMode` | Set `IO_MODE`: `A`=0 (video), 1 (serial) or 2 (video, mirrored to serial) |
| `$A012` | `GetIOMode` | Get `IO_MODE` → `A` |
| `$A015` | `InitVideo` | Put the PICOVDP in the Text-mode console — writes the registers (40×24, per-cell color, name table `$0000`, attributes `$0400`), has the card reload its built-in font into the pattern table at `$0800` (`VdpLoadFont`, which waits up to a frame) **and** restores palette row 0, and sets the border to `VID_BORDER`. Does not clear the screen |
| `$A018` | `VideoClear` | Clear the screen to spaces in the current pen and home the cursor |
| `$A01B` | `VideoPutChar` | Write character at current cursor position |
| `$A01E` | `VideoSetCursor` | Set cursor: `X`=column (0–39), `Y`=row (0–23) |
| `$A021` | `VideoGetCursor` | Get cursor: returns column in `X`, row in `Y` |
| `$A024` | `VideoScroll` | Scroll screen up one line |
| `$A027` | `VideoSetColor` | Set the pen for later output, and the border: `A`=`(fg<<4)\|bg`. Cells already on screen keep their colors |
| `$A02A` | `VideoChroutRaw` | Output character glyph at cursor (raw, no control-code handling): `A`=char code |
| `$A02D` | `InitSID` | Initialize SID sound chip |
| `$A030` | `Beep` | Play a short beep tone |
| `$A033` | `SidPlayNote` | Play note: `A`=voice (0–2), `X`=freqLo, `Y`=freqHi |
| `$A036` | `SidSilence` | Silence all SID voices |
| `$A039` | `SidSetVolume` | Set SID master volume: `A`=0–15 |
| `$A03C` | `FsLoadFile` | Load a file from CompactFlash by name |
| `$A03F` | `FsSaveFile` | Save a file to CompactFlash by name |
| `$A042` | `FsDeleteFile` | Delete a file from CompactFlash by name |
| `$A045` | `InitKB` | Initialize VIA keyboard / joystick ports |
| `$A048` | `ReadJoystick1` | Read joystick 1 → bitmask in `A` |
| `$A04B` | `ReadJoystick2` | Read joystick 2 → bitmask in `A` |
| `$A04E` | `InitSC` | Initialize 6551 serial card (19200 8-N-1) |
| `$A051` | `SerialChrout` | Output character directly to serial (bypass `IO_MODE`) |
| `$A054` | `XModemLoad` | Receive data via XModem into memory at `XFER_PTR`; returns total bytes in `XFER_REMAIN` |
| `$A057` | `XModemSave` | Send data via XModem from `XFER_PTR`, `XFER_REMAIN` bytes |
| `$A05A` | `RtcReadTime` | Read time → `A`=hours, `X`=minutes, `Y`=seconds |
| `$A05D` | `RtcReadDate` | Read date → `A`=date, `X`=month, `Y`=year |
| `$A060` | `RtcWriteTime` | Write time ← `A`=hours, `X`=minutes, `Y`=seconds |
| `$A063` | `RtcWriteDate` | Write date ← `A`=date, `X`=month, `Y`=year |
| `$A066` | `RtcReadNVRAM` | Read NVRAM byte: `X`=address → `A`=data |
| `$A069` | `RtcWriteNVRAM` | Write NVRAM byte: `X`=address, `A`=data |
| `$A06C` | `StReadSector` | Read one 512-byte CF sector |
| `$A06F` | `StWriteSector` | Write one 512-byte CF sector |
| `$A072` | `StWaitReady` | Wait for CF ready; carry set on error |
| `$A075` | `SysDelay` | Delay `A`=count\_lo, `X`=count\_hi centiseconds (~10 ms each) using VIA T1 |
| `$A078` | `KernalInit` | Initialize all hardware (caller must reset stack pointer first; no cli, no beep, no header; the video console is not brought up until first used). Returns via `RTS` |
| `$A07B` | `KernalVersion` | Get BIOS version → `A`=major, `X`=minor |
| `$A07E` | `FsLoadFileAddr` | Load named file from current disk to `FS_IO_ADDR` ($037F); returns size in `FS_FILE_SIZE` |
| `$A081` | `FsSaveFileAddr` | Save `FS_FILE_SIZE` bytes from `FS_IO_ADDR` to a named file on the current disk |
| `$A084` | `FsFormatDisk` | Zero the current disk's directory sector (no confirmation — caller decides) |
| `$A087` | `FsSetDisk` | Select current CF disk bank: `A` = 0–255 → `CF_DISK` ($030F) |
| `$A08A` | `FsGetDisk` | Get current CF disk bank: `A` ← `CF_DISK` |
| `$A08D` | `FsPrintDisk` | Print `DISK n` + CRLF via `Chrout` (uses current `CF_DISK`) |
| `$A090` | `PrintStr` | Print a NUL-terminated string via `Chrout`: `A`=lo, `Y`=hi (address) |
| `$A093` | `PrintCRLF` | Print CR+LF via `Chrout` |
| `$A096` | `PrintDecU16` | Print an unsigned 16-bit value as decimal, no leading zeros: `A`=lo, `X`=hi |
| `$A099` | `KBDisable` | Disable both keyboard encoders and wait for them to release the ports (~200 µs). Modifies `A`, flags |
| `$A09C` | `KBEnable` | Re-enable both keyboard encoders. Modifies `A`, flags |
| `$A09F` | `NvStat` | Save-slot status: `X`=slot (0–15) → `A`=`NV_EMPTY`/`NV_VALID`/`NV_BAD`, `Y`=owner ID. `X` preserved; carry set if no RTC or bad slot |
| `$A0A2` | `NvRead` | Copy a valid slot's 14 payload bytes: `X`=slot, `A`/`Y`=destination lo/hi → `A`=status, `Y`=owner ID. Carry set and buffer untouched unless the slot is `NV_VALID`. `X` preserved; clobbers `STR_PTR` |
| `$A0A5` | `NvWrite` | Write a slot: `X`=slot, `A`/`Y`=source lo/hi, `NV_ID` ($0390)=owner ID (1–255). Carry set and nothing written if no RTC, bad slot or `NV_ID`=0. `X` preserved; clobbers `STR_PTR` |
| `$A0A8` | `NvErase` | Zero all 16 bytes of a slot: `X`=slot. Carry set if no RTC or bad slot. `X` preserved |
| `$A0AB` | `NvFind` | Lowest slot whose owner ID is `A` (valid or damaged); `A`=0 finds the lowest free slot → `X`=slot. Carry set if none |
| `$A0AE` | `NvFormat` | Erase all 16 save slots. Carry set if no RTC |
| `$A0B1` | `VdpInfo` | What the boot probe found: → `A`=`VDP_FW` (`STAT5`, firmware version), `X`=`VDP_CAPS` (`STAT6`, capabilities), `Y`=`$AC`. No console card (`HW_VID` clear): carry set, `Y`=0, and `A`/`X` are 0 — or, for a PICOVDP without the built-in font, what it reported |
| `$A0B4` | `VdpWriteReg` | Write a register: `A`=value, `X`=register (0–127). A `VMODE` write updates `VID_MODE`; `L0CTRL`/`L1CTRL` are kept in `VDP_L0CTRL_SHADOW`/`VDP_L1CTRL_SHADOW` (`$0396–$0397`). `X`, `Y` preserved; carry set and nothing written if no card or `X` > 127 |
| `$A0B7` | `VdpSetMode` | Write `VMODE`: `A`=1 Text, 2 Compact, 3 Graphics, 4 Full, and `VID_MODE` with it. The register only — tables, layers and sprites are the caller's; the Text console proper is `InitVideo`. Carry set and nothing written if no card or `A` out of range |
| `$A0BA` | `VdpPoke` | Write one VRAM byte: `A`=value, `X`/`Y`=address lo/hi, anywhere in the 64 KB (`VBANK` is set for the address and put back to 0). Carry set and nothing written if no card |
| `$A0BD` | `VdpPeek` | Read one VRAM byte: `X`/`Y`=address lo/hi → `A`. Carry set if no card |
| `$A0C0` | `VdpSetPalette` | Set a palette entry: `X`=entry (0–255), `A`=`$0R`, `Y`=`$GB`, written at `$FC00 + 2X`, where `InitVideo` puts `PALBASE`. Carry set and nothing written if no card |
| `$A0C3` | `WaitVBlank` | Return at the start of the next vertical blank, by polling `STAT3` b0 on port A; `STAT0`'s flags and the `STAT1` latches are left untouched, and `STATSEL_A` is put back to 0. No card: a 2 cs `SysDelay`, carry set. Modifies `A`, `X`, `Y` |
| `$A0C6` | `VdpLoadFile` | Load a named file from the current disk into VRAM: `STR_PTR`=filename, `FS_IO_ADDR` ($037F)=VRAM address (any of the 64 KB) → `FS_FILE_SIZE`. Writes exactly the file's bytes, never the rest of its last sector. Carry set if no card (nothing read), or not found or read error. Clobbers `XFER_REMAIN` and `FS_SECTOR_BUF` |
| `$A0C9` | `VdpLoadFont` | Load a built-in font from the card into layer 0's pattern table, at `L0PAT` × `$800` as it stands at the call: `A`=font ID, `$00` (CP437 6×8) being the only one. Writes `FONT` (`$30`) and returns at the start of the next vertical blank, when the copy has landed; `STAT0` is not read. Carry set and nothing written if no card or `A` ≠ 0. Modifies `A`, `X`, `Y` |
| `$A0CC` | `VdpSprite` | Write a sprite's attributes: `X`=sprite (0–63), `VDP_P0`–`VDP_P3` (`$0398–$039B`)=Y, X bits 7:0, pattern, attributes (b7 = X bit 8). Assumes the attribute table at VRAM `$2000` (`SPRATTR`=`$40`, where `SCREEN` 1–3 put it); after moving it, use `VdpPoke`. `X` preserved; carry set and nothing written if no card or `X` > 63 |
| `$A0CF` | `VdpSetScroll` | Scroll a layer: `X`=layer (0–1), `A`=x bits 7:0, `Y`=y, `VDP_P0`=x bit 8 (0 or not). Writes `LxSCRX`, `LxSCRY` and `LxCTRL` b6, keeping `LxCTRL`'s other bits. Carry set and nothing written if no card or `X` > 1 |
| `$A0D2` | `VdpLayer` | Show or hide a layer: `X`=layer (0–1), `A`=0 hides, anything else shows. Sets or clears `LxCTRL` b4, keeping its other bits. Carry set and nothing written if no card or `X` > 1 |
| `$A0D5` | `VdpStatus` | Read a status register on port A: `X`=0–15 → `A`=`STATn`, with `STATSEL_A` put back to 0. Reading `STAT0` clears its flags and `STAT1` its latches (SPEC §6). `X`, `Y` preserved; carry set if no card or `X` > 15 |

### Cartridge Support

Cartridges for this system overlay the ROM area from `$C000–$FFFF`. When inserted, the cartridge replaces BASIC, Wozmon, and CPU vectors (NMI/RESET/IRQ) with its own code. The Kernal (`$A000–$BFFF`) remains accessible. There is no character set in ROM: the text font comes from the PICOVDP (`InitVideo`).

Two Kernal facilities support cartridge development:

**`KernalInit` ($A078)** — A callable subroutine that performs the complete hardware initialization sequence (IRQ/BRK/NMI pointers, hardware probing, peripheral init, console auto-detection) and returns via `RTS`. It clears decimal mode and disables interrupts, but does **not** reset the stack pointer (the caller must do `ldx #$ff / txs` before the `JSR`), enable interrupts (`cli`), play the beep, or start BASIC. It leaves the PICOVDP in its legacy submode: a cartridge that programs the card's modes and tables itself finds it as a 1.x ROM left a TMS9918, and the Text console comes up the first time the cartridge prints. This gives the cartridge full control over what happens after hardware init.

**`BOOT_VECTOR` ($035B–$035C)** — A 2-byte RAM address that, if non-zero after `KernalInit`, causes the normal `Reset` flow to jump to the specified address instead of starting BASIC. `KernalInit` zeroes this variable, so a cartridge must write to it *after* calling `KernalInit` but *before* `Reset` checks it — or use Pattern B below.

#### Cart Usage Patterns

**Pattern A — Direct KernalInit call** (cart handles everything after init):

```asm
; Cart reset vector points here
CartReset:
    ldx #$ff
    txs                 ; Reset stack pointer
    jsr $A078           ; KernalInit — all hardware ready, interrupts off
    ; Override IRQ_PTR ($0300) / NMI_PTR ($0304) if needed
    cli
    jmp CartMain         ; Cart's own program entry
```

This is the simplest approach. The cartridge gets fully initialized hardware and takes complete control. No beep, no header — the cart decides what the user sees and hears.

**Pattern B — KernalInit + Beep** (get the audible startup feedback, then take control):

```asm
; Cart reset vector points here
CartReset:
    ldx #$ff
    txs                 ; Reset stack pointer
    jsr $A078           ; KernalInit — all hardware ready, interrupts off
    jsr $A030           ; Beep — audible "system alive" feedback
    ; Override IRQ_PTR ($0300) / NMI_PTR ($0304) if needed
    cli
    jmp CartMain         ; Cart's own program entry
```

This is Pattern A with the addition of the startup beep. The beep provides audible confirmation that hardware initialized successfully, which is useful when the cartridge has its own display that may take time to set up.

> **Note on `BOOT_VECTOR`:** `KernalInit` zeroes `BOOT_VECTOR` during init. A cartridge can write to `BOOT_VECTOR` after calling `KernalInit` if it needs to redirect a later soft-reset back to the cart. However, for the initial boot, Patterns A and B above are the recommended approaches.

In practice, **Pattern A is recommended** for most cartridges.

#### What Cartridges Can Rely On

- **Kernal jump table** (`$A000–$A0FF`) — all entries remain stable across BIOS versions
- **`HW_PRESENT`** (`$030D`) — read after `KernalInit` to discover installed hardware
- **`KernalVersion`** (`$A07B`) — check BIOS compatibility (`A`=major, `X`=minor)
- **RAM vectors** — `IRQ_PTR` (`$0300`), `BRK_PTR` (`$0302`), `NMI_PTR` (`$0304`) can be overwritten to install custom interrupt handlers. **A handler that chains to the Kernal's must not leave anything on the stack** — see below
- **`IO_MODE`** (`$0306`) — set via `SetIOMode` (`$A00F`) to route console output; bit 1 mirrors a video console to serial (see *The serial mirror*)
- **No-console safe** — `KernalInit` does not halt if neither video nor serial is detected, allowing cartridges with their own display hardware to boot normally
- **`BRK_PTR`** — `KernalInit` points it at the Kernal's `BRK` report, which ends by warm-starting BASIC at `$C000`. A cartridge with no BASIC there must point `BRK_PTR` at a handler of its own
- **No character set in ROM** — the whole of `$A000–$BFFF` is Kernal on 2.x. The font is the card's: `InitVideo` or `VdpLoadFont` loads it

#### Chaining an IRQ Handler

`IRQ_PTR` can be pointed at your own handler, which then chains to the Kernal's by jumping to the address it replaced. That works, but it carries a constraint nothing else in this reference implies:

**A chained handler must leave the stack exactly as the CPU left it.**

The Kernal's `Irq` pushes A, Y and X, then decides whether it was entered by `BRK` or by hardware:

```asm
Irq:
  pha
  phy
  phx
  tsx
  lda $104,x            ; the saved P, at a fixed depth past the three pushes
  and #$10              ; B flag — set by BRK, clear by a hardware IRQ
```

That `$104,x` is an absolute offset, not a search. A handler in front of the Kernal's that pushes anything — even one byte it means to pull back after the chain — shifts the read onto the wrong byte, and the Kernal then services a hardware interrupt as a `BRK` or the reverse.

So a chained handler either touches no register at all (`inc`, `dec` and `stz` on absolute addresses do useful work without one), or saves and restores everything it used *before* the `jmp`. The alternative is to replace the vector outright and end in `rti`, taking on the keyboard and serial servicing yourself.

**A PICOVDP handler uses port B.** The Kernal's handler never touches the video card, and the Kernal and BASIC drive it through port A with interrupts enabled. A handler that reads or writes the card on port A could land between the two writes of a foreground command. On port B it cannot, and it acknowledges through `STAT1`, which clears the interrupt latches and leaves `STAT0`'s flags for foreground code. This one counts frames:

```asm
FRAMES   = $0040               ; the cartridge's own RAM: a program running under
OLD_IRQ  = $0041               ;   BASIC puts these where BASIC does not (not zero page)

InstallVblank:
    sei
    lda $0300           ; IRQ_PTR: keep the old handler
    sta OLD_IRQ
    lda $0301
    sta OLD_IRQ+1
    lda #<VblankIrq
    sta $0300
    lda #>VblankIrq
    sta $0301
    lda #$01            ; STATSEL_B = 1: port B's status reads STAT1
    sta $9C03
    lda #$8E            ; register $0E | $80
    sta $9C03
    lda #$01            ; IRQEN b0: vertical blank
    ldx #$0A
    jsr $A0B4           ; VdpWriteReg (port A, from the foreground)
    cli
    rts

VblankIrq:
    pha                 ; pulled again before the jmp, so the stack is as the CPU left it
    lda $9C03           ; STAT1 on port B: reading it acknowledges
    lsr a               ; b0, vertical blank, into carry
    bcc @chain
    inc FRAMES
@chain:
    pla
    jmp (OLD_IRQ)
```

`InitVideo` writes `IRQEN` = 0, so a program installs this after the console is up — after its first `Chrout` — and enables the interrupt again after anything that calls `InitVideo` (`SCREEN 0`, or BASIC going back to text). A handler that writes `VBANK` or `VINC` puts them back before it returns, because both ports share them.

A template project for creating cartridges for the AC6502 is available here: [https://github.com/AC6502/AC6502-CRT](https://github.com/AC6502/AC6502-CRT).
