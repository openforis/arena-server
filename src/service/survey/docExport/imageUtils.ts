import sizeOf from 'image-size'

/** Image types the exports can embed (DOCX supports all of them, PDF only png and jpg). */
export type DocImageType = 'jpg' | 'png' | 'gif' | 'bmp'

export const MAX_IMAGE_WIDTH = 500
export const MAX_IMAGE_HEIGHT = 500

const DOC_IMAGE_TYPE_BY_FORMAT: Record<string, DocImageType> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  gif: 'gif',
  bmp: 'bmp',
}

export interface DocImageInfo {
  type: DocImageType
  width?: number
  height?: number
}

/**
 * Reads type and size of an image from its contents (not from the file name, which can be missing or wrong).
 * Returns null if the buffer is not an image of a supported type.
 */
export const readImageInfo = (buffer: Buffer): DocImageInfo | null => {
  try {
    const { type, width, height } = sizeOf(buffer)
    const docImageType = type ? DOC_IMAGE_TYPE_BY_FORMAT[type.toLowerCase()] : undefined
    return docImageType ? { type: docImageType, width, height } : null
  } catch {
    return null
  }
}

/**
 * Calculates scaled image dimensions maintaining aspect ratio while constraining to max width/height.
 */
export const calculateScaledDimensions = (
  originalWidth: number,
  originalHeight: number,
  maxWidth: number = MAX_IMAGE_WIDTH,
  maxHeight: number = MAX_IMAGE_HEIGHT
): { width: number; height: number } => {
  let width = originalWidth
  let height = originalHeight
  const aspectRatio = originalWidth / originalHeight

  if (width > maxWidth) {
    width = maxWidth
    height = Math.round(maxWidth / aspectRatio)
  }
  if (height > maxHeight) {
    height = maxHeight
    width = Math.round(maxHeight * aspectRatio)
  }
  return { width, height }
}

/**
 * Size of an image scaled to fit the limits; the limits themselves when its size is unknown.
 */
export const scaleImageToFit = (
  info: Pick<DocImageInfo, 'width' | 'height'>,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } =>
  info.width && info.height
    ? calculateScaledDimensions(info.width, info.height, maxWidth, maxHeight)
    : { width: maxWidth, height: maxHeight }
