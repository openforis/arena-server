import { type AttributeView, type AttributeViewField, buildAttributeView } from '../docExport/attributeView'
import { EMPTY_FIELD } from '../docExport/common'
import { type DocImageType, MAX_IMAGE_HEIGHT, MAX_IMAGE_WIDTH } from '../docExport/imageUtils'
import type { GridRow, SurveyDocRenderer } from '../docExport/SurveyDocRenderer'
import type { AttributeRendererArgs, RenderLimits } from '../docExport/types'
import type { PdfElement } from './PdfElement'

const PDF_IMAGE_TYPES: ReadonlySet<DocImageType> = new Set(['png', 'jpg'])

const toPdfField = ({
  label,
  value,
  placeholder,
}: AttributeViewField): { label: string; value?: string; placeholder?: string } =>
  value === undefined
    ? { label, placeholder: placeholder?.map((part) => part.text).join('') ?? EMPTY_FIELD }
    : { label, value }

const toPdfElements = (view: AttributeView, depth: number): PdfElement[] => {
  switch (view.kind) {
    case 'formHeader':
      return [{ kind: 'heading', text: view.text, level: Math.min(depth + 2, 6) }]
    case 'field':
      return [{ kind: 'fieldRow', ...toPdfField(view) }]
    case 'checkboxes':
      return [{ kind: 'checkboxRow', label: view.label, options: view.options }]
    case 'composite':
      return [{ kind: 'compositeBlock', label: view.label, subFields: view.subFields.map(toPdfField) }]
    case 'image': {
      const { label, fileName, buffer, type, width, height } = view
      // pdfkit embeds only png and jpg images
      return PDF_IMAGE_TYPES.has(type)
        ? [{ kind: 'image', label, buffer, width, height }]
        : [{ kind: 'fieldRow', label, value: fileName }]
    }
  }
}

export class PdfSurveyDocRenderer implements SurveyDocRenderer<PdfElement> {
  // ─── Document-level ───────────────────────────────────────────────────────

  renderTitle(text: string, hasSubtitle: boolean): PdfElement[] {
    return hasSubtitle ? [{ kind: 'title', text, hasSubtitle: true }] : [{ kind: 'title', text }, { kind: 'spacer' }]
  }

  renderSubtitle(text: string): PdfElement[] {
    return [{ kind: 'subtitle', text }]
  }

  renderEntityHeading(text: string, level: number, pageBreak: boolean): PdfElement[] {
    return [{ kind: 'heading', text, level, pageBreak }]
  }

  renderEntityInstanceHeading(text: string, level: number): PdfElement[] {
    return [{ kind: 'heading', text, level: level + 1 }]
  }

  // ─── Layout ───────────────────────────────────────────────────────────────

  renderGridTable(rows: Array<GridRow<PdfElement>>, columnCount: number): PdfElement[] {
    // occupied[c] = remaining rows column c is blocked by a rowSpan from a previous row
    const occupied = new Array<number>(columnCount).fill(0)
    const result: PdfElement[] = []

    for (const row of rows) {
      let col = 0
      const cells = row.map((cell) => {
        while (col < columnCount && occupied[col] > 0) col++
        const colSpan = cell.colSpan ?? 1
        const rowSpan = cell.rowSpan ?? 1
        if (rowSpan > 1) {
          for (let s = 0; s < colSpan; s++) occupied[col + s] = rowSpan
        }
        const columnIndex = col
        col += colSpan
        return { content: cell.content, colSpan, columnIndex }
      })
      result.push({ kind: 'gridRow' as const, columnCount, cells })
      for (let c = 0; c < columnCount; c++) if (occupied[c] > 0) occupied[c]--
    }

    return result
  }

  renderEntityTable(headers: string[], rows: string[][]): PdfElement[] {
    return [{ kind: 'table', headers, rows }]
  }

  getGridCellLimits(columnCount: number, columnSpan: number): RenderLimits {
    const columns = Math.max(columnCount, 1)
    const span = Math.max(columnSpan, 1)
    const cellWidth = Math.floor((MAX_IMAGE_WIDTH / columns) * span)
    return { maxImageWidth: Math.max(80, cellWidth), maxImageHeight: MAX_IMAGE_HEIGHT }
  }

  // ─── Attribute rendering ──────────────────────────────────────────────────

  async renderAttribute(args: AttributeRendererArgs): Promise<PdfElement[]> {
    return toPdfElements(await buildAttributeView(args), args.depth)
  }
}
