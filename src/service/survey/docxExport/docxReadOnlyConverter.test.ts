import { describe, expect, test } from '@jest/globals'
import JSZip from 'jszip'

import { convertDocxToReadOnly } from './docxReadOnlyConverter'

const settingsFilePath = 'word/settings.xml'
const xmlDeclaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const documentProtectionTag = '<w:documentProtection w:edit="readOnly" w:enforcement="1"/>'

const buildDocx = async (settingsXml: string): Promise<Buffer> => {
  const zip = new JSZip()
  zip.file(settingsFilePath, settingsXml)
  return zip.generateAsync({ type: 'nodebuffer' })
}

const convertSettings = async (settingsXml: string): Promise<string> => {
  const converted = await convertDocxToReadOnly(await buildDocx(settingsXml))
  const zip = await JSZip.loadAsync(converted)
  return (await zip.file(settingsFilePath)?.async('string')) ?? ''
}

describe('convertDocxToReadOnly', () => {
  test('adds the document protection inside w:settings', async () => {
    const settingsXml = await convertSettings(`${xmlDeclaration}<w:settings xmlns:w="ns"><w:zoom/></w:settings>`)

    expect(settingsXml).toBe(`${xmlDeclaration}<w:settings xmlns:w="ns"><w:zoom/>${documentProtectionTag}</w:settings>`)
  })

  test('expands a self-closing w:settings element', async () => {
    const settingsXml = await convertSettings(`${xmlDeclaration}<w:settings xmlns:w="ns" />`)

    expect(settingsXml).toBe(`${xmlDeclaration}<w:settings xmlns:w="ns">${documentProtectionTag}</w:settings>`)
  })

  test('throws when w:settings is missing', async () => {
    await expect(convertDocxToReadOnly(await buildDocx(`${xmlDeclaration}<other/>`))).rejects.toThrow()
  })
})
