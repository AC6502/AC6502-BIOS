# Building the BIOS

How to build the ROM image from this source, test it, and write it into an EEPROM. A ready-built `BIOS.bin` is
attached to every [release](https://github.com/AC6502/AC6502-BIOS/releases), so none of this is needed just to run
the BIOS.

The CPU is a **WDC 65C02S**. That is the Rockwell instruction set — including the bit-addressed `RMB`/`SMB`/`BBR`/`BBS` — plus WDC's `WAI` and `STP`. Building the ROM therefore needs cc65's `W65C02` setting, not its narrower `65C02`; `BIOS.asm` asserts this and fails the build with a reason if it is narrowed.

## Prerequisites

### Install cc65 Toolchain

The cc65 toolchain provides the assembler and linker needed to build 6502 assembly code.

It must be **newer than the 2.19 release**, which is still what every package manager ships. The ROM sets `.setcpu "W65C02"`, and cc65 did not gain that CPU until July 2025 — five and a half years after 2.19 — so the packaged toolchain stops on the first directive in `BIOS.asm` rather than producing a subtly wrong ROM.

macOS (using Homebrew):
```bash
brew install --HEAD cc65
```

Linux, and anywhere else the package is 2.19 — from source, which takes about a minute:
```bash
git clone https://github.com/cc65/cc65.git
make -C cc65 -j"$(nproc)" bin  PREFIX=/usr/local
mkdir -p cc65/lib
make -C cc65 -j"$(nproc)" none PREFIX=/usr/local
sudo make -C cc65/src    install PREFIX=/usr/local
sudo make -C cc65/libsrc install PREFIX=/usr/local
```

`bin` builds the tools; `none` builds the single target library that `cl65 -t none` hands to the linker. cc65 has thirty-odd other targets and this ROM is not any of them, so skipping them is what keeps that to about a minute — the `mkdir` is only there because asking cc65 for one target by name skips the pass that would have created that directory. Both halves get installed because the tools alone are not enough: `BASIC.asm` uses `.macpack longbranch`, which is read from cc65's `asminc`. `.github/workflows/ci.yml` pins the exact commit CI builds against.

Other platforms: See [cc65 documentation](https://cc65.github.io/)

### Optional: Install minipro (for EEPROM burning)

Only required if you plan to program an AT28C256 EEPROM chip:
```bash
brew install minipro
```

## Building

Build the ROM image:
```bash
make
```

This generates:
- `BIOS.bin` - 32KB ROM image ($8000-$FFFF)
- `BIOS.lst` - Assembly listing file for debugging

## Verification

View the generated binary as hex dump:
```bash
make view
```

## Testing

The ROM has a regression suite that runs it headless on the [AC6502 emulator](https://github.com/AC6502/AC6502-EMULATOR), covering every BASIC keyword, the Kernal jump table and the video console:

```bash
make test                # build the ROM and run everything
make test-one T=gosub    # just the cases matching /gosub/
```

It needs Node 22 or newer and the AC6502 Emulator (AC6502-EMULATOR 3.6.0 or later), whose `6502` CLI the suite runs with the PICOVDP card and serial flow control; `SIXTY502` points it at another build, such as the release CI pins, and `tests/README.md` says how to make one. `tests/README.md` covers writing a case, and every fix to this ROM is expected to arrive with one that fails without it.

## Programming EEPROM

To burn the ROM to an AT28C256 EEPROM chip using a TL866 programmer:
```bash
make eeprom
```

**Note:** This requires a TL866 (or compatible) programmer and the minipro software.

## Cleaning Build Artifacts

Remove generated files:
```bash
make clean
```
