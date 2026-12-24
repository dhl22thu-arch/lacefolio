import type { Page } from '@playwright/test'

/** A JPEG whose left half is red and whose right half is blue, as a camera sensor would store it. */
export async function drawJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ([width, height]) => {
      const canvas = document.createElement('canvas')
      canvas.width = width as number
      canvas.height = height as number
      const context = canvas.getContext('2d') as CanvasRenderingContext2D
      context.fillStyle = '#d02020'
      context.fillRect(0, 0, canvas.width / 2, canvas.height)
      context.fillStyle = '#2030d0'
      context.fillRect(canvas.width / 2, 0, canvas.width / 2, canvas.height)
      return canvas.toDataURL('image/jpeg', 0.9).split(',')[1] as string
    },
    [width, height],
  )
  return Buffer.from(base64, 'base64')
}

/** Adds the EXIF orientation that phones write instead of rotating the pixels. */
export function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.alloc(26)
  tiff.write('MM', 0, 'latin1')
  tiff.writeUInt16BE(42, 2)
  tiff.writeUInt32BE(8, 4)
  tiff.writeUInt16BE(1, 8)
  tiff.writeUInt16BE(0x0112, 10)
  tiff.writeUInt16BE(3, 12)
  tiff.writeUInt32BE(1, 14)
  tiff.writeUInt16BE(orientation, 18)
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const header = Buffer.from([0xff, 0xe1, 0, 0])
  header.writeUInt16BE(payload.length + 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), header, payload, jpeg.subarray(2)])
}
