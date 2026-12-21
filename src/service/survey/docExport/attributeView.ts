import type {
  ArenaNodeDefBoolean,
  ArenaNodeDefCode,
  ArenaNodeDefCoordinate,
  ArenaNodeDefFile,
  ArenaNodeDefTaxon,
  ArenaRecordNode,
} from '@openforis/arena-core'
import { NodeDefFileType, NodeDefs, NodeDefType, RecordNodeValues, Taxa } from '@openforis/arena-core'

import {
  EMPTY_FIELD,
  EMPTY_SHORT,
  formatNodeValue,
  getBooleanValueLabel,
  getCategoryItemLabel,
  getCodeAttributeItems,
  getCoordinateLabelByField,
  getValueFields,
  isCodeCheckboxLayout,
  isNodeBlank,
  isNodeFilled,
  label,
} from './common'
import { type DocImageType, MAX_IMAGE_HEIGHT, MAX_IMAGE_WIDTH, readImageInfo, scaleImageToFit } from './imageUtils'
import type { AttributeRendererArgs, RenderContext } from './types'

/** Part of the placeholder of an empty field: a line to fill in, plain text, or a hint about the expected value. */
export interface PlaceholderPart {
  text: string
  style: 'blank' | 'text' | 'hint'
}

/** A label with its value or, when empty, its placeholder. */
export interface AttributeViewField {
  label: string
  value?: string
  placeholder?: PlaceholderPart[]
}

/**
 * Format-neutral content of an attribute: the DOCX and PDF renderers only map it to their own output.
 */
export type AttributeView =
  | { kind: 'formHeader'; text: string }
  | ({ kind: 'field' } & AttributeViewField)
  | { kind: 'checkboxes'; label: string; options: Array<{ text: string; checked: boolean }> }
  | { kind: 'composite'; label: string; subFields: AttributeViewField[] }
  | {
      kind: 'image'
      label: string
      fileName: string
      buffer: Buffer
      type: DocImageType
      width: number
      height: number
    }

type AttributeViewBuilder = (args: AttributeRendererArgs) => AttributeView | Promise<AttributeView>

const CODE_CHECKBOXES_MAX_ITEMS = 8
const ATTACHED_FILE = '[attached file]'

const blank = (text = EMPTY_FIELD): PlaceholderPart[] => [{ text, style: 'blank' }]
const hint = (text: string): PlaceholderPart[] => [{ text, style: 'hint' }]

const buildFieldView = (
  fieldLabel: string,
  value: string | undefined,
  placeholder: PlaceholderPart[]
): AttributeView =>
  value === undefined ? { kind: 'field', label: fieldLabel, placeholder } : { kind: 'field', label: fieldLabel, value }

const formattedValueOrPlaceholder =
  (placeholder: PlaceholderPart[]): AttributeViewBuilder =>
  ({ nodeDef, context, node }) =>
    buildFieldView(
      label(nodeDef, context.lang),
      isNodeFilled(node) ? formatNodeValue(nodeDef, context, node) : undefined,
      placeholder
    )

const DATE_PLACEHOLDER: PlaceholderPart[] = [
  { text: 'DD', style: 'blank' },
  { text: ' / ', style: 'text' },
  { text: 'MM', style: 'blank' },
  { text: ' / ', style: 'text' },
  { text: 'YYYY', style: 'blank' },
]

const TIME_PLACEHOLDER: PlaceholderPart[] = [
  { text: 'HH', style: 'blank' },
  { text: ' : ', style: 'text' },
  { text: 'MM', style: 'blank' },
]

const buildBooleanView: AttributeViewBuilder = ({ nodeDef, context, node }) => {
  const booleanDef = nodeDef as ArenaNodeDefBoolean
  const hasValue = isNodeFilled(node)
  const isTrue = hasValue && (node.value === true || node.value === 'true')
  return {
    kind: 'checkboxes',
    label: label(booleanDef, context.lang),
    options: [
      { text: getBooleanValueLabel(context, booleanDef, true), checked: hasValue && isTrue },
      { text: getBooleanValueLabel(context, booleanDef, false), checked: hasValue && !isTrue },
    ],
  }
}

const buildCodeView: AttributeViewBuilder = ({ nodeDef, context, node }) => {
  const codeDef = nodeDef as ArenaNodeDefCode
  const { lang, cycle } = context
  const lbl = label(codeDef, lang)
  const items = getCodeAttributeItems(codeDef, context, node)
  const selectedItemUuid = node ? RecordNodeValues.getItemUuid(node) : undefined

  const showAsCheckboxes =
    items.length > 0 && (isCodeCheckboxLayout(codeDef, cycle) || items.length <= CODE_CHECKBOXES_MAX_ITEMS)
  if (showAsCheckboxes) {
    return {
      kind: 'checkboxes',
      label: lbl,
      options: items.map((item) => ({
        text: getCategoryItemLabel(item, lang),
        checked: selectedItemUuid !== undefined && item.uuid === selectedItemUuid,
      })),
    }
  }
  if (selectedItemUuid !== undefined) {
    const selectedItem = node?.refData?.categoryItem
    const displayValue = selectedItem
      ? getCategoryItemLabel(selectedItem, lang)
      : (node?.value?.code ?? selectedItemUuid)
    return { kind: 'field', label: lbl, value: String(displayValue) }
  }
  const sizeLabel = items.length > 0 ? ` (${items.length} options)` : ''
  return { kind: 'field', label: lbl, placeholder: blank(`[select${sizeLabel}]`) }
}

const buildCoordinateView: AttributeViewBuilder = ({ nodeDef, context, node }) => {
  const coordinateDef = nodeDef as ArenaNodeDefCoordinate
  const hasValue = isNodeFilled(node)
  const labelByField = getCoordinateLabelByField(coordinateDef, context)
  return {
    kind: 'composite',
    label: label(coordinateDef, context.lang),
    subFields: getValueFields(coordinateDef).map((field) =>
      hasValue
        ? { label: labelByField[field], value: String(node.value?.[field] ?? '') }
        : { label: labelByField[field], placeholder: blank(EMPTY_SHORT) }
    ),
  }
}

const buildTaxonView: AttributeViewBuilder = ({ nodeDef, context, node }) => {
  const taxonDef = nodeDef as ArenaNodeDefTaxon
  const { i18n } = context
  const taxon = isNodeFilled(node) ? node.refData?.taxon : undefined
  const subFields: AttributeViewField[] = [
    {
      label: i18n.t('surveyForm:nodeDefTaxon.code'),
      ...(taxon ? { value: Taxa.getCode(taxon) ?? '' } : { placeholder: blank(EMPTY_SHORT) }),
    },
    {
      label: i18n.t('surveyForm:nodeDefTaxon.scientificName'),
      ...(taxon ? { value: Taxa.getScientificName(taxon) } : { placeholder: blank() }),
    },
  ]
  if (NodeDefs.isFieldVisible(RecordNodeValues.ValuePropsTaxon.vernacularName)(taxonDef)) {
    const vernacularNameUuid = node ? RecordNodeValues.getVernacularNameUuid(node) : undefined
    const { vernacularName } =
      vernacularNameUuid && taxon ? Taxa.getVernacularNameAndLang(vernacularNameUuid)(taxon) : {}
    subFields.push({
      label: i18n.t('surveyForm:nodeDefTaxon.vernacularName'),
      ...(vernacularName ? { value: vernacularName } : { placeholder: blank() }),
    })
  }
  return { kind: 'composite', label: label(taxonDef, context.lang), subFields }
}

const buildGeoView: AttributeViewBuilder = ({ nodeDef, context, node }) =>
  buildFieldView(label(nodeDef, context.lang), isNodeFilled(node) ? '[geometry data]' : undefined, hint('[geometry]'))

const getFileNameToDisplay = (node: ArenaRecordNode): string =>
  RecordNodeValues.getFileNameCalculated(node) ?? RecordNodeValues.getFileName(node) ?? ATTACHED_FILE

const fetchImage = async (context: RenderContext, node: ArenaRecordNode): Promise<Buffer | null> => {
  const fileUuid = RecordNodeValues.getFileUuid(node)
  if (!context.fileProvider || !fileUuid) return null
  try {
    return await context.fileProvider(fileUuid)
  } catch {
    return null
  }
}

const buildFileView: AttributeViewBuilder = async ({ nodeDef, context, node, limits }) => {
  const fileDef = nodeDef as ArenaNodeDefFile
  const lbl = label(fileDef, context.lang)
  if (isNodeBlank(node)) {
    // a printed record shows an empty value, a blank form a hint
    return context.record
      ? { kind: 'field', label: lbl, value: '' }
      : { kind: 'field', label: lbl, placeholder: hint('[file attachment]') }
  }
  const fileName = getFileNameToDisplay(node!)
  if (fileDef.props?.fileType === NodeDefFileType.image) {
    const buffer = await fetchImage(context, node!)
    const info = buffer ? readImageInfo(buffer) : null
    if (buffer && info) {
      const maxWidth = limits?.maxImageWidth ?? MAX_IMAGE_WIDTH
      const maxHeight = limits?.maxImageHeight ?? MAX_IMAGE_HEIGHT
      return {
        kind: 'image',
        label: lbl,
        fileName,
        buffer,
        type: info.type,
        ...scaleImageToFit(info, maxWidth, maxHeight),
      }
    }
  }
  return { kind: 'field', label: lbl, value: fileName }
}

const buildFormHeaderView: AttributeViewBuilder = ({ nodeDef, context }) => ({
  kind: 'formHeader',
  text: label(nodeDef, context.lang),
})

const buildTextView = formattedValueOrPlaceholder(blank())

const viewBuilderByNodeDefType: Partial<Record<NodeDefType, AttributeViewBuilder>> = {
  [NodeDefType.boolean]: buildBooleanView,
  [NodeDefType.code]: buildCodeView,
  [NodeDefType.coordinate]: buildCoordinateView,
  [NodeDefType.date]: formattedValueOrPlaceholder(DATE_PLACEHOLDER),
  [NodeDefType.decimal]: formattedValueOrPlaceholder(blank(EMPTY_SHORT)),
  [NodeDefType.file]: buildFileView,
  [NodeDefType.formHeader]: buildFormHeaderView,
  [NodeDefType.geo]: buildGeoView,
  [NodeDefType.integer]: formattedValueOrPlaceholder(blank(EMPTY_SHORT)),
  [NodeDefType.taxon]: buildTaxonView,
  [NodeDefType.text]: buildTextView,
  [NodeDefType.time]: formattedValueOrPlaceholder(TIME_PLACEHOLDER),
}

/**
 * Builds the format-neutral view of an attribute (label, value or placeholder, options, sub-fields or image).
 */
export const buildAttributeView = async (args: AttributeRendererArgs): Promise<AttributeView> => {
  const builder = viewBuilderByNodeDefType[args.nodeDef.type] ?? buildTextView
  return builder(args)
}
