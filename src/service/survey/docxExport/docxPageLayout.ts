import { sectionPageSizeDefaults } from 'docx'

import type { PrintOrientation } from '../docExport/types'

/** Left and right page margin. */
export const DOCX_SIDE_MARGIN_TWIPS = 1080

/** Width of a page: the docx default page size (A4) is used, turned for landscape sections. */
export const docxPageWidthTwips = (orientation: PrintOrientation): number =>
  orientation === 'landscape' ? sectionPageSizeDefaults.HEIGHT : sectionPageSizeDefaults.WIDTH
