import type { PhotoMeta } from '@/domain/types'
import { sha256Hex } from '@/shared/bytes'
import { createId } from '@/shared/id'
import { UserFacingError } from '@/storage/errors'
import type { NewPhoto } from '@/storage/ledgerRepository'

/**
 * Turns a picked picture into the two versions the app keeps: an optimised JPEG and a thumbnail.
 * The original file is not retained, which the interface says explicitly.
 */

export const MAX_IMAGE_EDGE = 2048
export const MAX_THUMBNAIL_EDGE = 640
const IMAGE_QUALITY = 0.86
const THUMBNAIL_QUALITY = 0.8
const MAX_SOURCE_BYTES = 80 * 1024 * 1024

export interface Size {
  width: number
  height: number
}

/** Scales down to the given edge length, keeps the aspect ratio and never enlarges. */
export function fitWithin({ width, height }: Size, maxEdge: number): Size {
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

interface DecodedImage extends Size {
  source: CanvasImageSource
  release: () => void
}

/** Browsers apply the EXIF orientation while decoding, so width and height are the visible ones. */
async function decode(blob: Blob): Promise<DecodedImage> {
  const url = URL.createObjectURL(blob)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    if (image.naturalWidth === 0 || image.naturalHeight === 0) throw new Error('empty image')
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch {
    URL.revokeObjectURL(url)
    throw new UserFacingError('无法读取这张图片，格式可能不受支持。请换用 JPEG、PNG 或系统相册中的照片。')
  }
}

async function render(source: CanvasImageSource, size: Size, quality: number): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  try {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no canvas context')
    // JPEG has no transparency; without this, transparent areas would turn black.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size.width, size.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, size.width, size.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob || blob.type !== 'image/jpeg') throw new Error('encoding failed')
    return await blob.arrayBuffer()
  } catch {
    throw new UserFacingError('处理照片时内存不足或图片过大，请换一张较小的图片重试。')
  } finally {
    // iOS keeps canvas memory until it is explicitly shrunk.
    canvas.width = 0
    canvas.height = 0
  }
}

export async function processImage(file: Blob): Promise<NewPhoto> {
  if (file.size > MAX_SOURCE_BYTES) throw new UserFacingError('图片超过 80 MB，请换一张较小的图片。')
  const image = await decode(file)
  try {
    const size = fitWithin(image, MAX_IMAGE_EDGE)
    const bytes = await render(image.source, size, IMAGE_QUALITY)
    const thumbnail = await render(image.source, fitWithin(image, MAX_THUMBNAIL_EDGE), THUMBNAIL_QUALITY)
    const meta: Omit<PhotoMeta, 'revision'> = {
      id: createId(),
      type: 'image/jpeg',
      width: size.width,
      height: size.height,
      byteSize: bytes.byteLength,
      sha256: await sha256Hex(bytes),
      createdAt: new Date().toISOString(),
    }
    return { meta, bytes, thumbnail }
  } finally {
    image.release()
  }
}

export async function createThumbnail(blob: Blob): Promise<ArrayBuffer> {
  const image = await decode(blob)
  try {
    return await render(image.source, fitWithin(image, MAX_THUMBNAIL_EDGE), THUMBNAIL_QUALITY)
  } finally {
    image.release()
  }
}
