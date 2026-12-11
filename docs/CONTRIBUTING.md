# Contributing

For anyone changing this repository's files. To put the BIOS in a machine, the [README](../README.md) is all you
need.

## What you need

- [cc65](https://cc65.github.io/), newer than the 2.19 release that package managers ship: the ROM needs its
  `W65C02` setting. [BUILDING.md](BUILDING.md#prerequisites) says how to get one.
- [Node.js](https://nodejs.org/) 22 or newer, and the [AC6502 Emulator](https://github.com/AC6502/AC6502-EMULATOR)
  (its `6502` command), for the test suite. [tests/README.md](../tests/README.md) gives the version it needs.
- [minipro](https://gitlab.com/DavidGriffith/minipro) and a TL866 or compatible programmer, only to write an EEPROM.

## Changing the BIOS

There are two lines of the BIOS, on two branches:

- **`main` is BIOS 2.x**, for a machine whose video card runs AC6502-PICOVDP.
- **Branch `v1.x` is BIOS 1.x**, for a TMS9918A. Its routine addresses are frozen: every Kernal routine keeps the
  address 1.6 gave it, so programs written against 1.6's include keep working. `Kernal.asm` there pads the code to
  hold them and checks them at link time, and a new routine goes at the very end of the Kernal.

1. **Choose the line.** A fix goes on each line it applies to: on `main`, on `v1.x`, or on both, as a change on
   each branch. A new feature for the video card is 2.x only.
2. **Keep the jump table's addresses.** The Kernal jump table at `$A000` is a fixed 256 bytes. A new entry point
   takes the next reserved slot, so no existing address ever moves ([KERNAL.md](KERNAL.md#kernal-jump-table-a000)).
3. **Add a test that fails without the change**, then make the change. See [Checks](#checks).
4. **Rebuild** with `make build`, and commit `BIOS.bin` and `BIOS.lst` with the source.
5. **Update the reference** in [BASIC.md](BASIC.md) or [KERNAL.md](KERNAL.md) when the change is one a program or a
   BASIC user can see.

## Files you don't edit by hand

| File | Made by |
|---|---|
| `BIOS.bin`, `BIOS.lst` | `make build` (or `make`); both are committed |
| `BIOS.dbg` | `make build`; not committed |
| The test suite's card image and the `.prg` on it | `tests/fixtures/build.mjs`, run by the suite; not committed |

## Checks

```sh
make test                # build the ROM and run the whole suite on the emulator
make test-one T=gosub    # just the cases matching /gosub/
```

The suite covers every BASIC keyword, the Kernal jump table and the video console. CI runs it on every push and pull
request, against the emulator release `.github/workflows/ci.yml` pins. [tests/README.md](../tests/README.md) is the
suite's own guide: how a run works, the three kinds of case, and how to write one.

- **Every fix adds a case that fails without it**, in the commit that fixes it, and the case is watched failing
  against the ROM from before the fix. tests/README.md shows how.
- **A known bug is an `xfail` case** that names its GitHub issue. The case asserts the right behavior; never loosen
  an assertion to fit a bug.

## Conventions

- **Programs follow the Kernal through an include.** The `6502.inc` include in AC6502-ASM, AC6502-CRT, AC6502-PRG,
  AC6502-BIN and AC6502-C names this ROM's jump table and addresses. A change to them reaches that include, and
  [AC6502-FORGE](https://github.com/AC6502/AC6502-FORGE)'s `bios-include` check compares them with a build of a BIOS tag.
- **The source's style:** routine and data labels in PascalCase, constants in UPPER_SNAKE_CASE, local labels as
  `@camelCase`, opcodes in lowercase. The header of `Kernal.asm` says so.
- **A release** bumps `BIOS_VERSION_MINOR` in `BIOS.inc`, and the version in the README's boot screen and the
  suite's probe cases with it.
- US English, and the names: AC6502 (the family), A.C. Wright (the author), A.C. Wright Design (the copyright holder).

## Sending a change

Open a pull request against the branch of the line it changes, one change to a pull request. A fix for both lines is
a pull request on each. Say what changed and which case shows it.
