import { Objects, Strings } from '@openforis/arena-core'
import type { ArenaNodeDefPropsAdvanced } from '@openforis/arena-core'
import { BaseProtocol, DB, DBs, TableNodeDef } from '../../db'

const nodeDefSelectFields = `id, uuid, parent_uuid, type, deleted, analysis, virtual, 
  ${DBs.selectDate('date_created')}, ${DBs.selectDate('date_modified')}, 
  props, props_advanced, props_draft, props_advanced_draft, meta`

// advanced properties to track as draft (to be used when publishing record)
const advancedPropKeysDraftToTrack = [
  'applicable',
  'defaultValues',
  'fileNameExpression',
  'validations',
] as const satisfies ReadonlyArray<keyof ArenaNodeDefPropsAdvanced>

const draftAdvancedFlagByPropKey = Object.fromEntries(
  advancedPropKeysDraftToTrack.map((propKey) => [propKey, Strings.camelCase(`draftAdvanced_${propKey}`)])
)

export type NodeDefRowTransformOptions = {
  draft?: boolean
  advanced?: boolean
  backup?: boolean
}

const advancedColumns = ['props_advanced', 'props_advanced_draft']
const advancedDraftColumns = ['props_advanced_draft']

export const rowTransformCallback =
  ({ draft, advanced = false, backup = false }: NodeDefRowTransformOptions) =>
  (row: any): any => {
    const transformOptions = { draft, assocPublishedDraft: true, backup }

    if (!advanced && !backup) {
      return DBs.transformCallback({ ...transformOptions, row, omit: advancedColumns })
    }
    const { props_advanced: propsAdvanced, props_advanced_draft: propsAdvancedDraft } = row
    if (Objects.isEmpty(propsAdvancedDraft)) {
      return DBs.transformCallback({ ...transformOptions, row, omit: advancedDraftColumns })
    }
    const mergeDraft = draft && !backup
    const nodeDef = DBs.transformCallback({
      ...transformOptions,
      row: mergeDraft ? { ...row, props_advanced: { ...propsAdvanced, ...propsAdvancedDraft } } : row,
      // the draft advanced props are kept separate only in the backup
      omit: backup ? undefined : advancedDraftColumns,
    })
    // track the advanced props changed in the draft
    nodeDef.draftAdvanced = true
    for (const advancedPropKey of advancedPropKeysDraftToTrack) {
      if (propsAdvancedDraft[advancedPropKey]) {
        nodeDef[draftAdvancedFlagByPropKey[advancedPropKey]] = true
      }
    }
    return nodeDef
  }

export type NodeDefinitionFetchParams = NodeDefRowTransformOptions & {
  surveyId: number
  cycle?: string
  includeDeleted?: boolean
  includeAnalysis?: boolean
}

export const getNodeDefsBySurveyId = (params: NodeDefinitionFetchParams, client: BaseProtocol = DB) => {
  const { surveyId, cycle, draft, includeDeleted = false, backup = false, includeAnalysis = true } = params

  return client.map(
    `
    SELECT ${nodeDefSelectFields}
    FROM ${new TableNodeDef(surveyId).nameQualified} 
    WHERE TRUE
      ${
        cycle
          ? `--filter by cycle
          AND ${DBs.getPropColCombined('cycles', { draft, asText: false })} @> $1`
          : ''
      } 
      ${!backup && !draft ? " AND props <> '{}'::jsonb" : ''}
      ${includeDeleted ? '' : ' AND deleted IS NOT TRUE'}
      ${includeAnalysis ? '' : ' AND analysis IS NOT TRUE'}
    ORDER BY id`,
    [JSON.stringify(cycle || null)],
    rowTransformCallback(params)
  )
}
