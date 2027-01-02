/** The width and height of a JPEG, or null when it isn't one. */
export function sizeOfJpeg(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null

  for (let at = 2; at + 9 <= bytes.length; ) {
    const marker = bytes[at + 1]!

    if (bytes[at] !== 0xff || marker === 0xda) return null
    // Start-of-frame markers hold the size. C4, C8 and CC sit among them but mean other things.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) }

    at += 2 + bytes.readUInt16BE(at + 2)
  }

  return null
}
