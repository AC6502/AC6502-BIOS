// `HW_VID` means a PICOVDP **with the built-in font**, because the ROM has no
// character set of its own to fall back on. A card that answers `STAT4` = `$AC`
// but lacks `STAT6` b7 is not video.
//
// The `video-no-font` profile fits such a card (`--no-vdp-font`). The other half,
// a card with the font taken as the console, is a-picovdp-is-identified and
// a-video-card-is-probed-and-becomes-the-console, on the `video` profile.

export const name = 'a PICOVDP without the built-in font is not taken as a console'
export const profile = 'video-no-font'

const KernalInit = 0xa078
const IO_MODE = 0x0306
const IO_MODE_SERIAL = 0x01
const HW_PRESENT = 0x030d
const HW_VID = 0x80
const VDP_FW = 0x0394
const VDP_CAPS = 0x0395

const VDP_ID = 0xac
const CAPS_WITHOUT_FONT = 0x3f

export async function run(m) {
  // The card first: there is one, it is a PICOVDP, and it has no font.
  const info = await m.videoInfo()
  m.assertByte(info.status[4], VDP_ID, 'the card this profile fits reads STAT4')
  m.assertByte(info.status[6], CAPS_WITHOUT_FONT, 'the card this profile fits reads STAT6')

  // What the boot made of it, then a fresh probe over poisoned records, so the
  // second answer is the probe's and not what the boot left behind.
  for (const when of ['after the boot', 'after KernalInit']) {
    if (when === 'after KernalInit') {
      await m.write(VDP_FW, [0x55, 0xaa])
      await m.write(HW_PRESENT, [(await m.peek(HW_PRESENT)) | HW_VID])
      await m.call6502(KernalInit)
    }
    m.assertEqual((await m.peek(HW_PRESENT)) & HW_VID, 0, `HW_VID ${when}`)
    m.assertByte(await m.peek(VDP_FW), info.status[5], `VDP_FW ${when}: the card was found`)
    m.assertByte(await m.peek(VDP_CAPS), CAPS_WITHOUT_FONT, `VDP_CAPS ${when}`)
    m.assertByte(await m.peek(IO_MODE), IO_MODE_SERIAL, `IO_MODE ${when}: the console is serial`)
  }
}
