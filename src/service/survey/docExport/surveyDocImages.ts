import sizeOf from 'image-size'

import { calculateScaledDimensions } from '../docxExport/ImageUtils'
import type { SurveyDocOptions } from './types'

export type DocxImageType = 'jpg' | 'png' | 'gif' | 'bmp'

const DOCX_IMAGE_TYPE_BY_FORMAT: Record<string, DocxImageType> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  gif: 'gif',
  bmp: 'bmp',
}

export const DOC_CONTENT_MAX_WIDTH = 650
export const DOC_HEADER_FOOTER_MAX_HEIGHT = 120
export const DOC_PAGE_EDGE_MARGIN_PT = 36 // outer gap between page edge and header/footer images (shared by PDF and DOCX)
export const DOC_HEADER_FOOTER_GAP_PT = 6 // gap between header/footer image and body content (shared by PDF and DOCX)

export const PX_TO_TWIPS = 15
export const PT_TO_TWIPS = 20
export const DOCX_BASE_MARGIN_TWIPS = DOC_PAGE_EDGE_MARGIN_PT * PT_TO_TWIPS // 720
export const DOCX_MARGIN_GAP_TWIPS = DOC_HEADER_FOOTER_GAP_PT * PT_TO_TWIPS // 120

export const isHeaderOnFirstPageOnly = (options: Pick<SurveyDocOptions, 'headerOnFirstPageOnly'>): boolean =>
  options.headerOnFirstPageOnly !== false

export const isPageNumberingEnabled = (options: Pick<SurveyDocOptions, 'pageNumbering'>): boolean =>
  options.pageNumbering !== false

export const imageHeightToTwips = (heightPx: number): number => Math.round(heightPx * PX_TO_TWIPS)

export interface SurveyDocImageData {
  buffer: Buffer
  width: number
  height: number
  docxType: DocxImageType
}

type SurveyDocImageLimits = { maxWidth?: number; maxHeight?: number; allowedTypes?: DocxImageType[] }

const fetchImageBuffer = async (
  fileUuid: string | undefined,
  fileProvider: SurveyDocOptions['fileProvider']
): Promise<Buffer | undefined> => {
  if (!fileUuid || !fileProvider) return undefined
  try {
    return await fileProvider(fileUuid)
  } catch {
    return undefined
  }
}

const buildSurveyDocImage = (
  buffer: Buffer | undefined,
  limits: SurveyDocImageLimits
): SurveyDocImageData | undefined => {
  if (!buffer) return undefined
  const { maxWidth = DOC_CONTENT_MAX_WIDTH, maxHeight = DOC_HEADER_FOOTER_MAX_HEIGHT, allowedTypes } = limits
  try {
    // type and size read at once
    const { type, width, height } = sizeOf(buffer)
    const docxType = type ? DOCX_IMAGE_TYPE_BY_FORMAT[type.toLowerCase()] : undefined
    if (!docxType || (allowedTypes && !allowedTypes.includes(docxType))) {
      return undefined
    }
    const transformation =
      width && height
        ? calculateScaledDimensions(width, height, maxWidth, maxHeight)
        : { width: maxWidth, height: maxHeight }
    return { buffer, width: transformation.width, height: transformation.height, docxType }
  } catch {
    return undefined
  }
}

export interface SurveyDocImageBuffers {
  headerImageBuffer?: Buffer
  footerImageBuffer?: Buffer
}

/**
 * Fetches the header and footer image files (never rejects: a file that cannot be fetched is skipped).
 * Can run while the survey is walked; see buildSurveyDocImages.
 */
export const fetchSurveyDocImageBuffers = async (
  options: Pick<SurveyDocOptions, 'fileProvider' | 'headerImageFileUuid' | 'footerImageFileUuid'>
): Promise<SurveyDocImageBuffers> => {
  const { fileProvider, headerImageFileUuid, footerImageFileUuid } = options
  const [headerImageBuffer, footerImageBuffer] = await Promise.all([
    fetchImageBuffer(headerImageFileUuid, fileProvider),
    fetchImageBuffer(footerImageFileUuid, fileProvider),
  ])
  return { headerImageBuffer, footerImageBuffer }
}

/**
 * Builds the header and footer images from their fetched files, scaled to the limits.
 */
export const buildSurveyDocImages = (
  buffers: SurveyDocImageBuffers,
  limits: SurveyDocImageLimits = {}
): { headerImage?: SurveyDocImageData; footerImage?: SurveyDocImageData } => ({
  headerImage: buildSurveyDocImage(buffers.headerImageBuffer, limits),
  footerImage: buildSurveyDocImage(buffers.footerImageBuffer, limits),
})
