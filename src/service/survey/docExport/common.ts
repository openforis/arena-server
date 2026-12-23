import {
  ArenaRecordNode,
  ArenaCategoryItem,
  CategoryItems,
  LanguageCode,
  ArenaNodeDefBoolean,
  ArenaNodeDefCode,
  ArenaNodeDefCoordinate,
  ArenaNodeDefEntity,
  NodeDefEntityRenderType,
  NodeDefs,
  NodeDefType,
  RecordNodes,
  RecordNodeValueFormatter,
  RecordNodeValues,
  Records,
  Objects,
  Strings,
  Surveys,
  Taxa,
  ArenaAnyNodeDef,
  ArenaUuid,
} from '@openforis/arena-core'

import type { RenderContext } from './types'

export const EMPTY_FIELD = '________________________________'
export const EMPTY_SHORT = '___________'

/**
 * Returns the value cached in the render context with the given key, computing it if not cached yet.
 */
export const memoize = <V>(context: RenderContext, key: string, compute: () => V): V => {
  const { cache } = context
  if (!cache) return compute()
  if (cache.has(key)) return cache.get(key) as V
  const value = compute()
  cache.set(key, value)
  return value
}

/**
 * Returns the child definitions of an entity, sorted by layout (cached: not to be modified).
 */
export const getChildDefsSorted = (context: RenderContext, entityDef: ArenaAnyNodeDef): ArenaAnyNodeDef[] => {
  const { survey, cycle } = context
  return memoize(context, `childDefsSorted:${entityDef.uuid}`, () =>
    Surveys.getNodeDefChildrenSorted({
      survey,
      nodeDef: entityDef,
      cycle,
      includeAnalysis: false,
      includeLayoutElements: true,
    })
  )
}

export const label = (nodeDef: ArenaAnyNodeDef, lang: LanguageCode): string => NodeDefs.getLabelOrName(nodeDef, lang)

export const getCategoryItemLabel = (item: ArenaCategoryItem, lang: LanguageCode): string => {
  const itemLabel = CategoryItems.getLabel(item, lang)
  return Objects.isEmpty(itemLabel) ? CategoryItems.getCode(item) : itemLabel
}

export const getCommonLabel = (context: RenderContext, key: string, fallback: string): string => {
  const translationKey = `common.${key}`
  return context.i18n?.exists(translationKey) ? context.i18n.t(translationKey) : fallback
}

export const getBooleanValueLabel = (context: RenderContext, nodeDef: ArenaNodeDefBoolean, value: boolean): string => {
  const labelType = nodeDef.props.labelValue
  if (labelType === 'trueFalse') {
    return value ? getCommonLabel(context, 'true', 'True') : getCommonLabel(context, 'false', 'False')
  }
  return value ? getCommonLabel(context, 'yes', 'Yes') : getCommonLabel(context, 'no', 'No')
}

export const formatNodeValue = (nodeDef: ArenaAnyNodeDef, context: RenderContext, node: ArenaRecordNode): string => {
  if (RecordNodes.isValueBlank(node)) return ''
  const { survey, lang, cycle } = context
  switch (nodeDef.type) {
    case NodeDefType.boolean: {
      const boolDef = nodeDef as ArenaNodeDefBoolean
      return getBooleanValueLabel(context, boolDef, node.value === true || node.value === 'true')
    }
    case NodeDefType.taxon: {
      const taxon = node.refData?.taxon
      if (!taxon) return ''
      const code = Taxa.getCode(taxon)
      const sciName = Taxa.getScientificName(taxon)
      return `${sciName} (${code})`
    }
    case NodeDefType.file:
      return RecordNodeValues.getFileName(node) ?? ''
    case NodeDefType.code: {
      const refItem = node.refData?.categoryItem
      if (refItem) return getCategoryItemLabel(refItem, lang)
      return RecordNodeValues.getValueCode(node.value) ?? ''
    }
    default: {
      const formatted = RecordNodeValueFormatter.format({
        survey,
        cycle,
        nodeDef,
        node,
        value: node.value,
        lang,
        showLabel: true,
      })
      return Objects.isNil(formatted) ? '' : String(formatted)
    }
  }
}

export const getValueFields = (nodeDef: ArenaNodeDefCoordinate): string[] => [
  RecordNodeValues.ValuePropsCoordinate.srs,
  RecordNodeValues.ValuePropsCoordinate.x,
  RecordNodeValues.ValuePropsCoordinate.y,
  ...NodeDefs.getCoordinateAdditionalFields(nodeDef),
]

export const getCoordinateLabelByField = (
  nodeDef: ArenaNodeDefCoordinate,
  context: RenderContext
): Record<string, string> => {
  const valueFields = getValueFields(nodeDef)
  const labelByField = valueFields.reduce(
    (acc, field) => {
      const labelKey = `surveyForm:nodeDefCoordinate.${field}`
      const fieldLabel = context.i18n.exists(labelKey) ? context.i18n.t(labelKey) : field
      acc[field] = fieldLabel
      return acc
    },
    {} as Record<string, string>
  )

  const maxLabelLength = Math.max(...valueFields.map((f) => labelByField[f].length))
  for (const field of valueFields) {
    const fieldLabel = labelByField[field]
    if (fieldLabel.length < maxLabelLength) {
      labelByField[field] = Strings.padStart(maxLabelLength, ' ')(fieldLabel)
    }
  }
  return labelByField
}

export const isNodeBlank = (node?: ArenaRecordNode): boolean => !node || RecordNodes.isValueBlank(node)

export const isNodeFilled = (node?: ArenaRecordNode): node is ArenaRecordNode => !isNodeBlank(node)

export const getIsTableLayout = (entityDef: ArenaNodeDefEntity, cycle: string): boolean =>
  NodeDefs.getLayoutRenderType(cycle)(entityDef) === NodeDefEntityRenderType.table

export const isCodeCheckboxLayout = (codeDef: ArenaNodeDefCode, cycle: string): boolean =>
  NodeDefs.getLayoutRenderType(cycle)(codeDef) === 'checkbox'

const getParentCodeItemUuid = (
  codeDef: ArenaNodeDefCode,
  context: RenderContext,
  node?: ArenaRecordNode
): ArenaUuid | undefined => {
  const { record } = context
  if (!record || !node || !NodeDefs.getParentCodeDefUuid(codeDef)) return undefined
  const parentEntity = Records.getParent(node)(record)
  const parentCodeNode = parentEntity ? Records.getParentCodeAttribute(parentEntity, codeDef)(record) : undefined
  return parentCodeNode ? RecordNodeValues.getItemUuid(parentCodeNode) : undefined
}

/**
 * Returns the items of a code attribute: with a record, only the children of the item selected in its parent code
 * attribute; otherwise all the items of its category level.
 */
export const getCodeAttributeItems = (
  codeDef: ArenaNodeDefCode,
  context: RenderContext,
  node?: ArenaRecordNode
): ArenaCategoryItem[] => {
  const { survey } = context
  if (!survey.refData) return []
  const categoryUuid = NodeDefs.getCategoryUuid(codeDef)
  const parentItemUuid = getParentCodeItemUuid(codeDef, context, node)
  if (categoryUuid && parentItemUuid) {
    return memoize(context, `categoryItems:${categoryUuid}:${parentItemUuid}`, () =>
      Surveys.getCategoryItems({ survey, categoryUuid, parentItemUuid })
    )
  }
  return memoize(context, `codeDefItems:${codeDef.uuid}`, () =>
    Surveys.getCategoryItemsByNodeDef({ survey, nodeDef: codeDef })
  )
}
