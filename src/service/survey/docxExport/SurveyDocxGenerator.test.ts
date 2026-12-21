import { describe, expect, test } from '@jest/globals'
import JSZip from 'jszip'

import { ArenaI18n, SurveyBuilder, SurveyObjectBuilders, UserFactory } from '@openforis/arena-core'

import { SurveyDocxGenerator } from './SurveyDocxGenerator'

const { entityDef, integerDef } = SurveyObjectBuilders

const i18n: ArenaI18n = { t: (key: string) => key, exists: () => false }

// 1x1 transparent PNG
const pngImage = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)

const readDocumentXml = async (buffer: Buffer): Promise<string> => {
  const zip = await JSZip.loadAsync(buffer)
  return (await zip.file('word/document.xml')?.async('string')) ?? ''
}

describe('SurveyDocxGenerator', () => {
  test('header image on all pages with page numbering: page 1 has the image header too', async () => {
    const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
    const survey = await new SurveyBuilder(user, entityDef('cluster', integerDef('cluster_id').key())).build()

    const { buffer } = await SurveyDocxGenerator.generateSurveyDocx({
      survey,
      i18n,
      cycle: '0',
      fileProvider: async () => pngImage,
      headerImageFileUuid: 'header-image',
      headerOnFirstPageOnly: false,
      pageNumbering: true,
    })

    const documentXml = await readDocumentXml(buffer)
    expect(documentXml).toContain('<w:titlePg/>')
    expect(documentXml).toMatch(/<w:headerReference w:type="first"/)
    expect(documentXml).toMatch(/<w:headerReference w:type="default"/)
  })
})
