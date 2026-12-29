# BASIC

The BASIC in BIOS 2.x, keyword by keyword: every statement and function, the files it loads and saves, and how
machine code is loaded and run from it. For a guided tour, start with
[the BASIC chapters of the docs](https://docs.ac6502.org/basic). How the Kernal, the cards and memory behind it work
is in [KERNAL.md](KERNAL.md).

A full interactive floating-point BASIC interpreter is included, with a feature surface comparable to Microsoft 6502 BASIC. Programs are typed line-numbered and executed with `RUN`. Numeric variables hold 5-byte (40-bit) floating-point values; a `$` suffix makes the name a string variable. Each name can additionally be dimensioned as a 1-D array via `DIM`. Multiple statements per line are separated by `:`.

> **Variable names:** any length, letters and digits, but **only the first two characters are significant** — the usual Microsoft BASIC rule. `COUNT` and `COURSE` are the same variable (`CO`), and `PRINT COUNT` after `COUNT = 7 : COURSE = 9` prints `9`. A name may not contain a keyword: `SCORE` will not parse, because it contains `OR`. 2.0's keywords count too, so a 1.x listing whose names begin `VREG`, `LAYER`, `SCROLL`, `SCREEN`, `SPRITE`, `PALETTE`, `VSYNC`, `VLOAD`, `VPOKE`, `VPEEK`, `VSTAT` or `NV` followed by `SAVE`, `LOAD`, `ERASE`, `STAT` or `FIND` crunches differently on 2.0. A tokenized 1.x program loads unchanged, except that a 1.x `BRK` statement (token `$B4`) is now `SCREEN` with no argument, a `?SYNTAX ERROR`.

> **Numeric range:** ~±1.7 × 10³⁸, **nine significant digits** (`PRINT 1 / 3` gives ` .333333333`, `PRINT SQR(2)` gives ` 1.41421356`). Numbers print with a leading-space sign convention (positive numbers prefixed by a space, negative by `-`). Boolean expressions evaluate to `-1` (true) or `0` (false).

## The cursor

While BASIC waits for you to type, at the prompt or at `INPUT`, a block blinks where the next character will go: that cell, with its two colors exchanged. The video card's pictures time it, so it blinks once a second at any clock. It shows on the Text console only: not on a serial console, and not in `SCREEN 1`–`3`. There is no screen editor: to change a line, type it again.

## Statements and functions

### Core Statements

| Command | Syntax | Effect |
|---------|--------|--------|
| `PRINT` | `PRINT [item [sep item ...]]` | Output items to console. Items may be string or numeric expressions. `;` = no separator (trailing `;` suppresses CRLF); `,` = advance to next 14-column print zone. Bare `PRINT` prints only CRLF |
| `INPUT` | `INPUT ["prompt"{;`&#124;`,}] var [, var ...]` | Read value(s) from the user. Numeric or string vars supported. Re-prompts with `?REDO FROM START` on bad numeric input; `?EXTRA IGNORED` if too many comma-separated values |
| `LET` | `[LET] var = expr` | Assign expression to variable. `LET` keyword is optional |
| `GOTO` | `GOTO linenum` | Jump unconditionally to line `linenum` |
| `GOSUB` | `GOSUB linenum` | Push current position and jump. Nesting is bounded by the 6502 stack, which the frames share with the interpreter's own working space — at least 20 levels are available whatever the subroutine does, and about 27 for a simple one. Exceeding the space raises `OUT OF MEMORY` |
| `RETURN` | `RETURN` | Pop the GOSUB stack and resume after the calling `GOSUB` |
| `IF` | `IF expr THEN stmt [ELSE stmt]` | Execute THEN branch if `expr` non-zero, else (if present) the ELSE branch. `THEN linenum` is shorthand for `THEN GOTO linenum`, and `ELSE linenum` for `ELSE GOTO linenum` |
| `FOR` | `FOR var = init TO limit [STEP step]` | Counted loop. Default step is `1`. Nests 14 deep — see **Stack limits** below. The limit is tested at `NEXT`, as in Microsoft 6502 BASIC, so the body always runs at least once — `FOR I = 5 TO 1` runs once and leaves `I` at 6 |
| `NEXT` | `NEXT [var]` | Increment loop variable and branch back to matching `FOR` if condition holds. **One variable only** — the comma form `NEXT J, I` is not accepted and fails at runtime with `?NEXT WITHOUT FOR ERROR` at the comma |
| `REM` | `REM [text]` | Comment — rest of line is ignored |
| `END` | `END` | Stop execution and return to `OK`. Variables preserved |
| `STOP` | `STOP` | Stop and print `BREAK IN nnnn`. Resume with `CONT` |
| `CONT` | `CONT` | Continue after `STOP`, `END` or a Ctrl+C break (immediate mode only), including from inside a `FOR` loop or a subroutine — the loop and `GOSUB` frames survive the break, so `NEXT` and `RETURN` still find them. `CAN'T CONTINUE` after an error, a `NEW`, a `CLR` or a `RUN`, all of which reset the stack those frames live on |
| `ON` | `ON expr GOTO l1,l2,...` / `ON expr GOSUB l1,l2,...` | Evaluate `expr`, branch to nth target. Out-of-range index silently continues |
| `DATA` | `DATA v1,v2,...` | Inline data for `READ` (numeric or string literals). Skipped during normal execution |
| `READ` | `READ var [,var ...]` | Read next value(s) from `DATA` into variables. `OUT OF DATA` if exhausted |
| `RESTORE` | `RESTORE` | Reset `DATA` pointer to start of program |
| `LIST` | `LIST` | Print the program in detokenized form. Ctrl+C interrupts |
| `RUN` | `RUN [linenum]` | Clear variables and run the program (optionally from `linenum`) |
| `NEW` | `NEW` | Erase the program and clear variables |
| `CLR` | `CLR` | Clear variables and arrays; reset GOSUB/FOR stacks. Program is kept |
| `DIM` | `DIM var(size) [, var(size) ...]` | Dimension a 1-D array (numeric or string), valid indices `0..size`. `REDIM'D ARRAY` if already dimensioned. Only one dimension is supported |
| `DEF FN` | `DEF FN A(X) = expr` | Define a single-argument numeric user function. Call with `FN A(value)` |
| `POKE` | `POKE addr, value` | Write byte `value` to memory address `addr` |

### Storage & System

| Command | Effect |
|---------|--------|
| `SYS <addr>[,a[,x[,y]]]` | Call a machine-code routine with `A`, `X` and `Y` set (0 if omitted), decimal mode and the interrupt mask clear; `RTS` returns to BASIC. Afterwards `PEEK(787)`, `PEEK(788)`, `PEEK(789)` and `PEEK(784)` are the `A`, `X`, `Y` and `P` it returned |
| `LOAD "name"` | Load a named file from CompactFlash to `$0800` |
| `SAVE "name"` | Save the current program to CompactFlash |
| `LOAD` (no arg) | Receive a program via XModem on the serial port |
| `SAVE` (no arg) | Transmit the current program via XModem |
| `DIR` | List current disk's directory (prints `DISK n` header) |
| `DEL "name"` | Delete a named file from the current disk |
| `DISK <n>` | Select CF disk bank `n` (0–255); resets to 0 on boot. Each disk is 1 MB (2048 sectors) — 256 disks = 256 MB total |
| `BLOAD <addr>[,"name"]` | Load a file's raw bytes from the current disk to address `addr`; with no name, receive them via XModem |
| `BSAVE <addr>,<len>[,"name"]` | Save `len` bytes from address `addr` to a named file on the current disk; with no name, send them via XModem |
| `FORMAT` | Erase the current disk's file directory (prompts `ERASE DISK n? (Y/N)`) |
| `BANK <n>` | Select 1KB RAM bank `n` at `$8000–$83FE` |
| `MEM` | Print free bytes, `HW=$xx`, and `DISK n` |

### Program Files (`.bas` and `.prg`)

Both extensions name the same thing: the bytes of a program, ready to sit at
`$0800`. A `.prg` is one of these whose BASIC part is a single `10 SYS 2060` line
with machine code attached behind it. The extension is a label for your benefit —
nothing in the BIOS reads it, so name files whatever helps you.

What decides the behavior is the command, not the filename:

| Command | Use it for |
|---------|------------|
| `LOAD "name"` / `SAVE "name"` | Programs. Loads at `$0800` and readies BASIC to `RUN` it |
| `BLOAD <addr>,"name"` / `BSAVE <addr>,<len>,"name"` | Raw bytes at an address you choose — data, graphics, code |

Both accept any filename, so `BLOAD 32768,"GUESS.BAS"` will happily drop a BASIC
program at `$8000` as raw data.

`LOAD` and `SAVE` round-trip a `.prg` intact, machine code included, and `MEM`
accounts for the whole thing.

Two rules for `.prg` files:

- **Don't edit the BASIC line.** Inserting or deleting a line shifts the attached
  machine code, whose addresses were fixed when it was built. `LIST`, `RUN` and
  `SAVE` are all fine. (The C64 works the same way.)
- **Load them with `LOAD`.** A Wozmon upload does not work — it has no way to
  tell BASIC how long the image is, so the machine code is lost as soon as you
  assign a variable. A loader of your own can say, through `PRG_IMAGE_END`
  (`$038E`); `ProgramEnd` in `Kernal.asm` describes the handover.

### Video & Display

| Command | Effect |
|---------|--------|
| `CLS` | Clear the screen and reset cursor to (0, 0) |
| `LOCATE <row>, <col>` | Move cursor to row 0–23, column 0–39 |
| `COLOR <fg>[, <bg>[, <border>]]` | Set the pen for text printed next (0–15 each); `bg` defaults to the current background. The border follows `bg` unless `border` is given, and is written once — the border asked for is the only one shown, even when the `COLOR` is what brings the console up |
| `SCREEN <n>` | `0` the Text console (`InitVideo` + `CLS`); `1` Compact, `2` Graphics, `3` Full. `1`–`3` share one layout: layer 0 names `$0000`, attributes `$0800`, patterns `$4000` (4bpp, per-cell attributes, on); layer 1 names `$1000`, attributes `$1800`, patterns `$8000` (4bpp, off); sprite attributes `$2000`, patterns `$C000` (64 sprites, 4bpp, all at Y = 240). The tables at `$0000–$1FFF` are cleared |
| `VPOKE <addr>, <value>` | Write a byte to VRAM, `addr` 0–65535 |
| `VREG <reg>, <value>` | Write VDP register `reg` 0–127 (through `VdpWriteReg`) |
| `PALETTE <index>, <r>, <g>, <b>` | Set palette entry 0–255 (at `$FC00 + 2*index`) to `r`, `g`, `b`, 0–15 each |
| `VSYNC` | Wait for the start of the next vertical blank |
| `VLOAD "name", <addr>` | Copy a file from the current disk into VRAM at `addr`, exactly its length. `?LOAD ERROR` if it is not there |
| `SPRITE <n>, <x>, <y>, <pattern>[, <attr>]` | Place sprite 0–63 at `x` 0–511 (384–511 are −128…−1) and `y` 0–255, with `pattern` 0–255 and attributes 0–127 (default 0: b6 priority, b5–b4 flips, b3–b0 sub-palette). Writes the table at `$2000`, where `SCREEN 1`–`3` put it; a program that moves `SPRATTR` uses `VPOKE` |
| `SCROLL <layer>, <x>, <y>` | Scroll layer 0–1 to `x` 0–319, `y` 0–255 |
| `LAYER <layer>, <on>` | Hide layer 0–1 (`on` = 0) or show it |

When a program stops — `END`, `STOP`, an error, Ctrl+C, or running off its last line — and has taken the card out of the Text console with `SCREEN 1`–`3`, `VREG 13`, `SPRITE`, `SCROLL` or `LAYER`, BASIC puts the console back (`InitVideo` + `CLS`) before it prints anything. `VPOKE` and `PALETTE` do not count, so characters a program redefined in Text mode survive `END`. A direct-mode line is the same: `SCREEN 2` typed at the prompt is back to text by the next `OK`.

### Sound

| Command | Effect |
|---------|--------|
| `SOUND <voice>, <freq>, <dur>` | Play a tone on voice 1–3 at `freq` Hz for `dur` centiseconds, then silence. `<dur>` is for a 1 MHz clock: at 2 MHz it is half as long, and the note an octave higher. Numbered from 1 as in Commodore BASIC V3.5; the `SidPlayNote` Kernal slot indexes the same three voices from 0 |
| `VOL <n>` | Set SID master volume (0–15) |

### Timing & I/O

| Command | Effect |
|---------|--------|
| `PAUSE <n>` | Pause for `n` centiseconds (~10 ms each). That is for a 1 MHz clock: at 2 MHz it is half as long |
| `WAIT <addr>, <mask>` | Spin until `(addr) AND mask` is non-zero; Ctrl+C aborts |

### Time & Date

| Command | Effect |
|---------|--------|
| `TIME` | Print current RTC time as `HH:MM:SS` |
| `DATE` | Print current RTC date as `CCYY-MM-DD` |
| `SETTIME <hh>, <mm>, <ss>` | Set the RTC time |
| `SETDATE <cc>, <yy>, <mm>, <dd>` | Set the RTC date. `<cc>` is the century, 0–39, which is all the clock holds: `SETDATE 20, 26, 12, 29` |
| `NVRAM <addr>, <value>` | Write a byte to RTC NVRAM at address 0–255 |
| `NVSAVE <slot>, <id>, <addr>` | Save the 14 bytes at `addr` in save slot 0–15 as owner `id` 1–255 (see [NVRAM Save Slots](KERNAL.md#nvram-save-slots)) |
| `NVLOAD <slot>, <addr>` | Copy a valid slot's 14 bytes to `addr`; `?LOAD ERROR`, copying nothing, if the slot is free or damaged |
| `NVERASE <slot>` | Zero all 16 bytes of a save slot |

#### `SAVEMGR.BAS` — save slots from BASIC

`NVSAVE`, `NVLOAD`, `NVERASE`, `NVSTAT()` and `NVFIND()` are the save slots from BASIC. The format (see [NVRAM Save Slots](KERNAL.md#nvram-save-slots)) is also simple enough to implement with `NVRAM` alone, which is what this program does: it lists the 16 slots. Its subroutines read, write and erase a slot the same way the Kernal does, so a save written from BASIC loads in a machine-code game, and the other way round.

```basic
10 REM SAVEMGR - LIST THE NVRAM SAVE SLOTS
20 DIM D(13)
30 FOR S = 0 TO 15
40 GOSUB 1000
50 PRINT "SLOT";S;": ";
60 IF T = 0 THEN PRINT "FREE"
70 IF T = 1 THEN PRINT "ID";I
80 IF T = 2 THEN PRINT "DAMAGED ID";I
90 NEXT S
100 END
1000 REM STATUS OF SLOT S: T = 0 FREE, 1 VALID, 2 DAMAGED; I = OWNER ID
1010 B = S * 16 : I = NVRAM(B) : T = 0
1020 IF I = 0 THEN RETURN
1030 C = 166 : V = I : GOSUB 1500
1040 FOR K = 2 TO 15 : V = NVRAM(B + K) : GOSUB 1500 : NEXT K
1050 T = 2 : IF C = NVRAM(B + 1) THEN T = 1
1060 RETURN
1500 REM CHECKSUM STEP: C = ROTATE-LEFT(C) EOR V
1510 C = C * 2 : IF C > 255 THEN C = C - 255
1520 C = (C OR V) - (C AND V)
1530 RETURN
2000 REM WRITE D(0)-D(13) TO SLOT S AS OWNER I (1-255)
2010 B = S * 16 : C = 166 : V = I : GOSUB 1500
2020 FOR K = 0 TO 13 : V = D(K) : GOSUB 1500 : NEXT K
2030 NVRAM B, I : NVRAM B + 1, C
2040 FOR K = 0 TO 13 : NVRAM B + 2 + K, D(K) : NEXT K
2050 RETURN
3000 REM READ SLOT S INTO D(0)-D(13), ONLY IF T = 1
3010 GOSUB 1000 : IF T <> 1 THEN RETURN
3020 FOR K = 0 TO 13 : D(K) = NVRAM(B + 2 + K) : NEXT K
3030 RETURN
4000 REM ERASE SLOT S
4010 B = S * 16 : FOR K = 0 TO 15 : NVRAM B + K, 0 : NEXT K
4020 RETURN
```

To save, set `S`, `I` and `D(0)`–`D(13)` and `GOSUB 2000`. To load, set `S` and `GOSUB 3000`, then check `T`. BASIC has no `XOR`, so line 1520 builds it from `OR` and `AND`, and line 1510 is the rotate: doubling a byte and subtracting 255 when it overflows moves bit 7 round to bit 0.

### Functions & Expressions

| Function | Returns |
|----------|---------|
| `ABS(x)` | Absolute value of `x` |
| `SGN(x)` | Sign of `x`: `1`, `0`, or `-1` |
| `INT(x)` | Largest integer ≤ `x` (floor) |
| `SQR(x)` | Square root of `x` (error if negative) |
| `EXP(x)` | e raised to `x` |
| `LOG(x)` | Natural logarithm (error if `x ≤ 0`) |
| `SIN(x)` / `COS(x)` / `TAN(x)` | Trig functions, radians |
| `ATN(x)` | Arctangent, radians |
| `RND(x)` | Pseudo-random float in `[0, 1)` for `x > 0`; repeats last value for `x = 0`; reseeds for `x < 0` |
| `PEEK(addr)` | Byte value at memory address `addr` |
| `FRE(x)` | Free bytes between top of variable space and bottom of string heap (argument ignored) |
| `POS(x)` | Current print column (argument ignored) |
| `LEN(s$)` | String length |
| `VAL(s$)` | Parse `s$` as a number; returns 0 if not numeric |
| `ASC(s$)` | ASCII code of first character of `s$` |
| `CHR$(n)` | One-character string with ASCII code `n` |
| `STR$(n)` | Numeric value `n` formatted as a string |
| `LEFT$(s$,n)` / `RIGHT$(s$,n)` | First / last `n` chars of `s$` |
| `MID$(s$,start[,len])` | Substring of `s$` starting at 1-based index `start` |
| `TAB(n)` | In `PRINT`, advance cursor to column `n` (no-op if already past) |
| `SPC(n)` | In `PRINT`, emit `n` spaces |
| `INKEY` | Non-blocking key read: ASCII code or `0`. No parentheses |
| `JOY(1)` / `JOY(2)` | Joystick port 1 or 2 bitmask (R-L-D-U-Y-X-B-A). The port is **active low** — each line is pulled up and grounded by its switch — and the value is the port read raw, so a held button is a `0` bit and an untouched stick reads `$FF`. Test a direction with `IF (JOY(1) AND 16) = 0` |
| `NVRAM(addr)` | Read byte from RTC NVRAM (returns 0 if RTC absent) |
| `NVSTAT(slot)` | Save slot 0–15's state: `0` free, `1` valid, `2` damaged (0 if RTC absent). Its owner ID is `NVRAM(slot*16)` |
| `NVFIND(id)` | The lowest save slot owned by `id` (`0` finds the lowest free slot), or `-1` if there is none (or no RTC) |
| `VPEEK(addr)` | Byte at VRAM address `addr`, 0–65535 (0 if no video card) |
| `VSTAT(n)` | Status register `n`, 0–15 (0 if no video card). `VSTAT(4)` is 172 on a PICOVDP. Reading `VSTAT(0)` clears its flags, as reading `STAT0` does |
| `HEX(n)` | In `PRINT`, output `n` as `$xxxx` hex; in expressions, returns `n` unchanged |
| `MIN(a,b)` / `MAX(a,b)` | Smaller / larger of `a` and `b` |
| `var(index)` | Array element access. Array must be `DIM`-med first |

### Operators

`+ - * /` — standard arithmetic. `^` — exponentiation. `+` between strings — concatenation. Comparisons `= <> < > <= >=` work on numbers and strings. Logical `AND`, `OR`, `NOT` operate bitwise on the integer parts of operands; relational comparisons return `-1` (true) or `0` (false).

**Operator Precedence** (high to low)

| Level | Operators |
|-------|-----------|
| Power | `^` |
| Unary | `-` (negate), `+` |
| Multiplicative | `*`, `/` |
| Additive | `+`, `-` |
| Relational | `=`, `<>`, `<`, `>`, `<=`, `>=` |
| Logical NOT | `NOT` |
| Logical AND | `AND` |
| Logical OR | `OR` |

> **Stack limits:** GOSUB and FOR/NEXT frames both live on the 6502 stack, which they share with the interpreter's own working space. At least 20 GOSUB levels are available whatever the subroutine does, and about 27 for a simple one; exceeding that raises `OUT OF MEMORY`, because `BasCmdGosub` checks the stack pointer against `GOSUB_STACK_MIN` before it pushes.
>
> **`FOR` has no such guard, and fails differently.** A `FOR` frame is 18 bytes (`TXTPTR`, `CURLIN`, the 5-byte limit, the step sign, the 5-byte step, the variable address, and the `$81` tag), so 14 of them fill page 1. `BasCmdFor` pushes without testing the stack pointer, so the 15th frame overwrites the bottom of the stack instead of raising an error — and the failure surfaces later, at the matching `NEXT`, as **`?NEXT WITHOUT FOR ERROR`**. Fourteen levels of nesting is the working ceiling at the top level of a program, and less inside a `GOSUB`, which shares the same 256 bytes.

> **Memory layout:** Programs grow up from `$0800`. Numeric/string scalar variables follow the program, then arrays, then the string heap which grows down from `$8000`. `MEM` and the cold-boot banner report `MEMSIZ - VARTAB` (free bytes for variables, arrays, and strings combined).

## Machine Code from BASIC

There is no machine-code monitor in 2.x. Machine code is loaded, run and debugged from BASIC:

- **`SYS addr[,a[,x[,y]]]`** — calls a routine with those registers (0 if omitted). What it returns in `A`, `X`, `Y` and `P` is left in `BRK_A`, `BRK_X`, `BRK_Y` and `BRK_P`: `PEEK(787)`, `PEEK(788)`, `PEEK(789)` and `PEEK(784)`.
- **`BLOAD addr[,"name"]` / `BSAVE addr,len[,"name"]`** — raw bytes to and from memory. With a filename they use the CompactFlash card; without one they transfer over XModem on the serial port, as `LOAD` and `SAVE` do. A received file ends on a 128-byte block boundary, padded with `$1A`.
- **`BRK` report** — a `BRK` instruction anywhere prints where it happened and the registers, then returns to the `OK` prompt with the program kept:

  ```
  BREAK $42 AT $0900
  A=09 X=00 Y=00 P=31 S=FD
  ```

  `$0900` is the address of the `BRK` opcode itself, `$42` the byte after it (free for a program to use as a break number), and `S` the stack pointer before the `BRK`. The registers stay in `BRK_A`/`BRK_X`/`BRK_Y`/`BRK_P`/`BRK_SP` (`$0313`/`$0314`/`$0315`/`$0310`/`$0316`), and `BRK_PCL`/`BRK_PCH` (`$0311–$0312`) hold the pushed return address, `BRK` + 2. If a program had taken the video card out of the Text console, the console is put back first. `CONT` cannot continue after a `BRK`. The report is the default handler behind `BRK_PTR` (`$0302`); a program can point `BRK_PTR` at its own, and a cartridge with no BASIC at `$C000` must.
- **Wozmon** — the original Apple I monitor is at `$FF00`. Enter it with `SYS 65280` (`SYS $FF00`); `C000R` returns to BASIC with the program kept.
