AC6502-BIOS
===========

The BIOS is the built-in software of an AC6502 computer: the 32 KB ROM that starts the machine, finds its cards and
puts you in BASIC. It also holds the Kernal, the routines a program calls to print, read the keyboard, load files and
play sound, and Wozmon, the Apple I's machine-code monitor.

**[Website](https://ac6502.org)** · **[Docs](https://docs.ac6502.org/basic/)** · **[Get the ROM](https://github.com/AC6502/AC6502-BIOS/releases/latest)**

## Which BIOS

There are two lines of the BIOS, and the video card decides which one a machine takes:

- **BIOS 2.x**, on this branch (`main`), is for a machine whose video card is an
  [AC6502-PICOVDP](https://github.com/AC6502/AC6502-PICOVDP). It boots straight to BASIC on a 40×24 text screen with
  a color for every character, and its BASIC and Kernal reach the card's modes, palette, layers and sprites. It has
  no machine-code Monitor; Wozmon takes its place.
- **BIOS 1.x**, on the [`v1.x` branch](https://github.com/AC6502/AC6502-BIOS/tree/v1.x), is for a machine with a
  TMS9918A video card.

## Get it

Each [release](https://github.com/AC6502/AC6502-BIOS/releases) carries the ROM image, `BIOS.bin`. The
[latest release](https://github.com/AC6502/AC6502-BIOS/releases/latest) is BIOS 2.x, and
[v1.8](https://github.com/AC6502/AC6502-BIOS/releases/tag/v1.8) is the newest 1.x.

1. **Write `BIOS.bin` into a 32 KB AT28C256 EEPROM** with a TL866 or a compatible programmer. With
   [minipro](https://gitlab.com/DavidGriffith/minipro):

   ```bash
   minipro -p AT28C256 -w BIOS.bin
   ```

   Then read it back three times. A TL866's ZIF socket sometimes misreads a bit as 1 where the chip holds 0, or
   garbles the chip ID, so one good read proves little. Accept the EEPROM only when all three reads match `BIOS.bin`
   exactly; if the write stops on a wrong chip ID, reseat the chip and write it again.

   ```bash
   for i in 1 2 3; do minipro -p AT28C256 -r check.bin && cmp check.bin BIOS.bin; done
   ```

2. **Fit the EEPROM** in the machine's ROM socket and switch on. BIOS 2.x clears the screen, draws the AC6502 logo
   and waits at the BASIC prompt:

   ```
   AC6502 BIOS v2.2
   BASIC v2.0 30718 BYTES FREE
   RAM RTC CF SER VIA SID VDP

   OK
   ```

   The third line names the cards it found.

To try it with no hardware at all, run it in [the emulator](https://emulator.ac6502.org/?vdp=picovdp), which boots
BIOS 2.x on its PICOVDP video card.

## Use it

The docs teach both halves of the BIOS from the start: [BASIC](https://docs.ac6502.org/basic/), and
[assembly and the Kernal](https://docs.ac6502.org/assembly/). The reference for each is in this repository:

- **[docs/BASIC.md](docs/BASIC.md):** every BASIC statement and function, the program files it loads and saves, the
  save slots from BASIC, and loading and running machine code.
- **[docs/KERNAL.md](docs/KERNAL.md):** how the machine boots and finds its cards, how each card is driven, the memory
  map, the Kernal jump table, and writing a cartridge.

## Build it yourself

[![CI](https://github.com/AC6502/AC6502-BIOS/actions/workflows/ci.yml/badge.svg)](https://github.com/AC6502/AC6502-BIOS/actions/workflows/ci.yml)

The BIOS is written in 65C02 assembly for the [cc65](https://cc65.github.io/) toolchain. It needs a cc65 newer than
the 2.19 release that package managers ship. Then:

```bash
make            # builds BIOS.bin
make test       # builds it and runs the regression suite on the AC6502 Emulator
make eeprom     # writes BIOS.bin into an AT28C256 with minipro
```

[docs/BUILDING.md](docs/BUILDING.md) has the toolchain and each step in full, and [tests/README.md](tests/README.md)
explains the regression suite and how to add a case to it.

## More in this repository

- **The source:** [BIOS.asm](BIOS.asm) puts the ROM together from [Kernal.asm](Kernal.asm), [BASIC.asm](BASIC.asm),
  [Wozmon.asm](Wozmon.asm) and [Vectors.asm](Vectors.asm). [BIOS.inc](BIOS.inc) names every address and constant,
  and [BIOS.cfg](BIOS.cfg) is the linker's memory layout.
- **[docs/CONTRIBUTING.md](docs/CONTRIBUTING.md):** changing the BIOS: its two lines, rebuilding, the checks and the
  conventions.
- **[tests/](tests/README.md):** the regression suite. A bug it finds is a GitHub issue on the repository that has to
  fix it: [this one](https://github.com/AC6502/AC6502-BIOS/issues) for the ROM, and
  [AC6502-EMULATOR](https://github.com/AC6502/AC6502-EMULATOR/issues) for the emulator.

## Related

- [AC6502-PICOVDP](https://github.com/AC6502/AC6502-PICOVDP): the video card. Its `SPEC.md` defines the registers,
  modes and built-in font this ROM drives.
- [AC6502-EMULATOR](https://github.com/AC6502/AC6502-EMULATOR): runs this ROM on the desktop, in a browser, or with
  no window; the regression suite drives it.
- [AC6502-PRG](https://github.com/AC6502/AC6502-PRG) and [AC6502-CRT](https://github.com/AC6502/AC6502-CRT):
  templates for programs and cartridges, each with an include file that follows the Kernal's jump table.
- [AC6502-ASM](https://github.com/AC6502/AC6502-ASM) and [AC6502-BAS](https://github.com/AC6502/AC6502-BAS): example
  programs and BASIC listings.
- [AC6502-CFFS](https://github.com/AC6502/AC6502-CFFS) builds CompactFlash images for the BIOS's filesystem,
  [AC6502-BASTOK](https://github.com/AC6502/AC6502-BASTOK) tokenizes BASIC listings into `.prg` images, and
  [bin2woz](https://github.com/acwright/bin2woz) turns a binary into an upload you can paste into Wozmon.

AC6502 is a family of five 65C02 computers: see [ac6502.org](https://ac6502.org) and
[the family in the docs](https://docs.ac6502.org/family/).

## License

MIT License: see [LICENSE](LICENSE).
