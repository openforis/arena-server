import { CheckBox, HeadingLevel, ImageRun, Paragraph, type ParagraphChild, type Table, TextRun } from 'docx'

import {
  type AttributeView,
  type AttributeViewField,
  buildAttributeView,
  type PlaceholderPart,
} from '../docExport/attributeView'
import type { AttributeRendererArgs } from '../docExport/types'

export type DocChild = Paragraph | Table

const SPACING_FIELD_ROW = { before: 80, after: 80 }
const SPACING_COMPOSITE_LABEL_ROW = { before: 80, after: 40 }
const SUB_FIELD_INDENT = 360
const HINT_COLOR = '888888'

const FORM_HEADER_LEVELS = [HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5]

const labelRun = (text: string, trailingSpace = true): TextRun =>
  new TextRun({ text: `${text}:${trailingSpace ? ' ' : ''}`, bold: true })

const placeholderRun = ({ text, style }: PlaceholderPart): TextRun => {
  if (style === 'blank') return new TextRun({ text, underline: {} })
  if (style === 'hint') return new TextRun({ text, italics: true, color: HINT_COLOR })
  return new TextRun({ text })
}

const valueOrPlaceholderRuns = ({ value, placeholder = [] }: AttributeViewField): TextRun[] =>
  value === undefined ? placeholder.map(placeholderRun) : [new TextRun({ text: value })]

const fieldRow = (field: AttributeViewField, extraProps: { indent?: { left: number } } = {}): Paragraph =>
  new Paragraph({
    spacing: extraProps.indent ? { before: 0, after: 0 } : SPACING_FIELD_ROW,
    keepLines: true,
    ...extraProps,
    children: [labelRun(field.label), ...valueOrPlaceholderRuns(field)],
  })

const checkboxRuns = (text: string, checked: boolean): ParagraphChild[] => [
  new CheckBox({ checked }),
  new TextRun({ text: ` ${text}    ` }),
]

const toDocChildren = (view: AttributeView, depth: number): DocChild[] => {
  switch (view.kind) {
    case 'formHeader':
      return [
        new Paragraph({
          text: view.text,
          heading: FORM_HEADER_LEVELS[Math.min(depth, FORM_HEADER_LEVELS.length - 1)],
          spacing: { before: 200, after: 100 },
        }),
      ]
    case 'field':
      return [fieldRow(view)]
    case 'checkboxes':
      return [
        new Paragraph({
          spacing: SPACING_FIELD_ROW,
          keepLines: true,
          children: [labelRun(view.label), ...view.options.flatMap(({ text, checked }) => checkboxRuns(text, checked))],
        }),
      ]
    case 'composite':
      return [
        new Paragraph({
          spacing: SPACING_COMPOSITE_LABEL_ROW,
          keepNext: true,
          children: [labelRun(view.label, false)],
        }),
        ...view.subFields.map((subField) => fieldRow(subField, { indent: { left: SUB_FIELD_INDENT } })),
      ]
    case 'image':
      return [
        new Paragraph({ spacing: SPACING_FIELD_ROW, keepNext: true, children: [labelRun(view.label)] }),
        new Paragraph({
          spacing: SPACING_FIELD_ROW,
          children: [
            new ImageRun({
              data: view.buffer,
              type: view.type,
              transformation: { width: view.width, height: view.height },
            }),
          ],
        }),
      ]
  }
}

/**
 * Renders an attribute as DOCX paragraphs.
 */
export const renderDocxAttribute = async (args: AttributeRendererArgs): Promise<DocChild[]> =>
  toDocChildren(await buildAttributeView(args), args.depth)
