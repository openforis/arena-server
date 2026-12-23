import type {
  ArenaRecord,
  ArenaI18n,
  LanguageCode,
  ArenaRecordNode,
  ArenaSurvey,
  ArenaAnyNodeDef,
  ArenaUuid,
} from '@openforis/arena-core'

export type PrintOrientation = 'portrait' | 'landscape'
export type SurveyDocExportScope = 'full' | 'currentPage'

export interface SurveyDocOptions {
  survey: ArenaSurvey
  cycle?: string
  lang?: LanguageCode
  i18n: ArenaI18n
  record?: ArenaRecord
  fileProvider?: (fileUuid: ArenaUuid) => Promise<Buffer>
  headerImageFileUuid?: ArenaUuid
  footerImageFileUuid?: ArenaUuid
  /** When true (default), the header image appears only on the first page. */
  headerOnFirstPageOnly?: boolean
  /** When false, page numbers are suppressed; defaults to true. */
  pageNumbering?: boolean
  /** Export scope; defaults to full survey. */
  exportScope?: SurveyDocExportScope
  /** Entity definition UUID for current-page export. */
  entityDefUuid?: ArenaUuid
  /** Entity node UUID for current-page export. */
  entityNodeUuid?: ArenaUuid
  /** Document default print orientation; defaults to portrait. */
  orientation?: PrintOrientation
  /**
   * Optional QR code PNG buffer. When set, drawn on the first page only
   * (top-right, with quiet zone). Used by printable export public links.
   */
  qrCodeImage?: Buffer
}

export interface SurveyDocSection<T> {
  orientation: PrintOrientation
  elements: T[]
}

export interface RenderContext {
  survey: ArenaSurvey
  lang: LanguageCode
  cycle: string
  i18n: ArenaI18n
  record?: ArenaRecord
  fileProvider?: (fileUuid: ArenaUuid) => Promise<Buffer>
  /** Values computed only once in an export (e.g. sorted child definitions, category items). */
  cache?: Map<string, unknown>
}

export interface RenderLimits {
  maxImageWidth?: number
  maxImageHeight?: number
}

export interface AttributeRendererArgs {
  nodeDef: ArenaAnyNodeDef
  context: RenderContext
  depth: number
  node?: ArenaRecordNode
  limits?: RenderLimits
}
