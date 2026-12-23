import { describe, expect, test } from '@jest/globals'

import {
  ArenaAnyNodeDef,
  ArenaI18n,
  ArenaRecord,
  ArenaSurvey,
  LanguageCode,
  NodeDefFileType,
  Objects,
  RecordBuilder,
  RecordNodeBuilders,
  Records,
  SurveyBuilder,
  SurveyObjectBuilders,
  Surveys,
  UserFactory,
} from '@openforis/arena-core'

import { PdfSurveyDocRenderer } from '../pdfExport/PdfSurveyDocRenderer'
import { buildAttributeView } from './attributeView'
import { EMPTY_SHORT } from './common'
import type { RenderContext } from './types'

const { booleanDef, dateDef, entityDef, fileDef, integerDef } = SurveyObjectBuilders
const { attribute, entity } = RecordNodeBuilders

const cycle = '0'
const i18n: ArenaI18n = { t: (key: string) => key, exists: () => false }

// 1x1 transparent PNG
const pngImage = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)
// 1x1 GIF
const gifImage = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })

const buildSurvey = async (): Promise<ArenaSurvey> => {
  const survey = await new SurveyBuilder(
    user,
    entityDef(
      'cluster',
      integerDef('cluster_id').key(),
      booleanDef('accessible'),
      dateDef('visit_date'),
      fileDef('photo')
    )
  ).build()
  const photoDef = Surveys.getNodeDefByName({ survey, name: 'photo' })
  Objects.setInPath({ obj: photoDef, path: ['props', 'fileType'], value: NodeDefFileType.image })
  return survey
}

const buildRecord = (survey: ArenaSurvey, photoValue?: unknown): ArenaRecord =>
  new RecordBuilder(
    user,
    survey,
    entity(
      'cluster',
      attribute('cluster_id', 10),
      attribute('accessible', 'true'),
      attribute('visit_date', null),
      attribute('photo', photoValue ?? null)
    )
  ).build()

const buildContext = (survey: ArenaSurvey, record?: ArenaRecord, image = pngImage): RenderContext => ({
  survey,
  lang: LanguageCode.en,
  cycle,
  i18n,
  record,
  fileProvider: async () => image,
})

const getArgs = (context: RenderContext, name: string) => {
  const nodeDef = Surveys.getNodeDefByName({ survey: context.survey, name }) as ArenaAnyNodeDef
  const { record } = context
  const node = record ? Records.getNodesByDefUuid(nodeDef.uuid)(record)[0] : undefined
  return { nodeDef, context, depth: 0, node }
}

const photoValue = { fileUuid: 'photo-uuid', fileName: 'photo.png' }

describe('buildAttributeView', () => {
  test('boolean: checked option', async () => {
    const survey = await buildSurvey()
    const view = await buildAttributeView(getArgs(buildContext(survey, buildRecord(survey)), 'accessible'))
    expect(view).toEqual({
      kind: 'checkboxes',
      label: 'accessible',
      options: [
        { text: 'Yes', checked: true },
        { text: 'No', checked: false },
      ],
    })
  })

  test('empty date and integer: their own placeholders', async () => {
    const survey = await buildSurvey()
    const context = buildContext(survey)
    const dateView = await buildAttributeView(getArgs(context, 'visit_date'))
    expect(dateView.kind === 'field' && dateView.placeholder?.map((part) => part.text).join('')).toBe('DD / MM / YYYY')
    const integerView = await buildAttributeView(getArgs(context, 'cluster_id'))
    expect(integerView).toEqual({
      kind: 'field',
      label: 'cluster_id',
      placeholder: [{ text: EMPTY_SHORT, style: 'blank' }],
    })
  })

  test('empty file: a hint in a blank form, an empty value in a record', async () => {
    const survey = await buildSurvey()
    const formView = await buildAttributeView(getArgs(buildContext(survey), 'photo'))
    expect(formView).toEqual({
      kind: 'field',
      label: 'photo',
      placeholder: [{ text: '[file attachment]', style: 'hint' }],
    })
    const recordView = await buildAttributeView(getArgs(buildContext(survey, buildRecord(survey)), 'photo'))
    expect(recordView).toEqual({ kind: 'field', label: 'photo', value: '' })
  })

  test('image file: type read from the contents, not from the file name', async () => {
    const survey = await buildSurvey()
    const record = buildRecord(survey, { ...photoValue, fileName: 'photo' })
    const view = await buildAttributeView(getArgs(buildContext(survey, record), 'photo'))
    expect(view).toMatchObject({ kind: 'image', label: 'photo', type: 'png', width: 1, height: 1 })
  })

  test('file that is not an image: its name', async () => {
    const survey = await buildSurvey()
    const record = buildRecord(survey, photoValue)
    const view = await buildAttributeView(getArgs(buildContext(survey, record, Buffer.from('not an image')), 'photo'))
    expect(view).toEqual({ kind: 'field', label: 'photo', value: 'photo.png' })
  })
})

describe('PdfSurveyDocRenderer.renderAttribute', () => {
  test('image of a type pdfkit cannot embed: its file name', async () => {
    const survey = await buildSurvey()
    const record = buildRecord(survey, { ...photoValue, fileName: 'photo.gif' })
    const elements = await new PdfSurveyDocRenderer().renderAttribute(
      getArgs(buildContext(survey, record, gifImage), 'photo')
    )
    expect(elements).toEqual([{ kind: 'fieldRow', label: 'photo', value: 'photo.gif' }])
  })

  test('empty date: same placeholder as DOCX', async () => {
    const survey = await buildSurvey()
    const elements = await new PdfSurveyDocRenderer().renderAttribute(getArgs(buildContext(survey), 'visit_date'))
    expect(elements).toEqual([{ kind: 'fieldRow', label: 'visit_date', placeholder: 'DD / MM / YYYY' }])
  })
})
