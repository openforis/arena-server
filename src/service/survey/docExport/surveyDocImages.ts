import { type DocImageType, readImageInfo, scaleImageToFit } from './imageUtils'
import type { SurveyDocOptions } from './types'
import type { ArenaUuid } from '@openforis/arena-core'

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
  type: DocImageType
}

type SurveyDocImageLimits = { maxWidth?: number; maxHeight?: number; allowedTypes?: DocImageType[] }

const fetchImageBuffer = async (
  fileUuid: ArenaUuid | undefined,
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
  const info = readImageInfo(buffer)
  if (!info || (allowedTypes && !allowedTypes.includes(info.type))) {
    return undefined
  }
  return { buffer, type: info.type, ...scaleImageToFit(info, maxWidth, maxHeight) }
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
