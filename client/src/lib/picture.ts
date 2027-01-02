import { PICTURE_MAX, PICTURE_SIZE } from '@singularity/shared'

const QUALITIES = [0.85, 0.7, 0.55, 0.4, 0.25]

/** Cuts the middle square out of a picture and makes it small enough to send, in base64. Returns null if it can't be read. */
export async function shrink(file: File): Promise<string | null> {
  const image = await createImageBitmap(file).catch(() => null)
  const canvas = document.createElement('canvas')
  const pen = canvas.getContext('2d')

  if (!image || !pen) return null

  const side = Math.min(image.width, image.height)

  canvas.width = canvas.height = PICTURE_SIZE
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, PICTURE_SIZE, PICTURE_SIZE)
  image.close()

  for (const quality of QUALITIES) {
    const jpeg = canvas.toDataURL('image/jpeg', quality).split(',')[1]!

    if ((jpeg.length * 3) / 4 <= PICTURE_MAX) return jpeg
  }

  return null
}
