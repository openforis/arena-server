import { ArenaSurveyService } from '@openforis/arena-core'

import { getAllIds } from './getAllIds'
import { get } from './get'

export type { SurveyDocOptions, RenderContext, SurveyDocRenderer } from './docExport'
export { walkSurvey, walkEntityDef, walkEntityChildren } from './docExport'

export type { SurveyDocxOptions } from './docxExport'
export { DocxSurveyDocRenderer, SurveyDocxGenerator } from './docxExport'

export type { SurveyPdfOptions, SurveyPdfResult, PdfElement } from './pdfExport'
export { SurveyPdfGenerator, PdfSurveyDocRenderer } from './pdfExport'

// only the methods used by the server; the app registers its own complete service
export const SurveyServiceServer: Pick<ArenaSurveyService, 'get' | 'getAllIds'> = {
  get,
  getAllIds,
}
