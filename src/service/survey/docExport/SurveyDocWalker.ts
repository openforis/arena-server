import type {
  ArenaRecord,
  ArenaRecordNode,
  ArenaNodeDefEntity,
  ArenaNodeDefEntityChildPosition,
  ArenaAnyNodeDef,
  ArenaUuid,
} from '@openforis/arena-core'
import { NodeDefs, Records, Surveys } from '@openforis/arena-core'

import { createConcurrencyLimiter } from '../../../utils/promises'
import { formatNodeValue, getChildDefsSorted, getIsTableLayout, label, memoize } from './common'
import { DEFAULT_PRINT_ORIENTATION, resolvePrintOrientation } from './printOrientation'
import type { GridCellContent, SurveyDocRenderer } from './SurveyDocRenderer'
import type { PrintOrientation, RenderContext, RenderLimits, SurveyDocOptions, SurveyDocSection } from './types'

// a promise awaited later: its rejection must not be reported as unhandled if an earlier await throws
const startEarly = <R>(promise: Promise<R>): Promise<R> => {
  promise.catch(() => undefined)
  return promise
}

// at most these files (e.g. images) are fetched at the same time
const FILE_FETCH_CONCURRENCY = 4

const limitFileProvider = (fileProvider: RenderContext['fileProvider']): RenderContext['fileProvider'] | undefined => {
  if (!fileProvider) return undefined
  const limit = createConcurrencyLimiter(FILE_FETCH_CONCURRENCY)
  return (fileUuid: ArenaUuid) => limit(() => fileProvider(fileUuid))
}

// ─── Output ───────────────────────────────────────────────────────────────────

/** Collects the rendered elements, split in sections by print orientation. */
class SectionBuilder<T> {
  private readonly sections: SurveyDocSection<T>[] = []
  private current: SurveyDocSection<T>

  constructor(initial: PrintOrientation) {
    this.current = { orientation: initial, elements: [] }
  }

  push(elements: T[]): void {
    // not spread: a large array would exceed the maximum number of arguments
    for (const element of elements) this.current.elements.push(element)
  }

  get orientation(): PrintOrientation {
    return this.current.orientation
  }

  /** Elements of the section being written. */
  get elements(): T[] {
    return this.current.elements
  }

  ensureOrientation(next: PrintOrientation): void {
    if (next === this.current.orientation) return
    if (this.current.elements.length > 0) this.sections.push(this.current)
    this.current = { orientation: next, elements: [] }
  }

  finish(): SurveyDocSection<T>[] {
    if (this.current.elements.length > 0) this.sections.push(this.current)
    return this.sections
  }
}

interface OwnPageEntity {
  entityDef: ArenaNodeDefEntity
  parentEntityNode?: ArenaRecordNode
  depth: number
}

/** State of a walk: every function writes the elements it renders to `output`, in document order. */
interface Walk<T> {
  readonly renderer: SurveyDocRenderer<T>
  readonly context: RenderContext
  readonly documentDefault: PrintOrientation
  /** When false, the entities with their own page are skipped. */
  readonly includeOwnPageEntities: boolean
  /** Written sequentially; grid cells have their own one, so that they can be rendered in parallel. */
  readonly output: SectionBuilder<T>
  /** Set inside grid cells: collects the own page entities found there, rendered after the outermost grid table. */
  readonly gridCellOwnPageEntities?: OwnPageEntity[]
}

// ─── Relevance / Visibility Helper ───────────────────────────────────────────

const isNodeRelevantAndVisible = (record: ArenaRecord, node: ArenaRecordNode): boolean =>
  Records.isNodeApplicable(node)(record) && Records.isNodeVisible(node)(record)

const isChildEntityOnOwnPage = (
  cycle: string,
  parentEntityDef: ArenaNodeDefEntity,
  childEntityDef: ArenaNodeDefEntity
): boolean => {
  const parentPageUuid = NodeDefs.getPageUuid(cycle)(parentEntityDef)
  const childPageUuid = NodeDefs.getPageUuid(cycle)(childEntityDef)
  return Boolean(childPageUuid && childPageUuid !== parentPageUuid)
}

const getFirstChildNode = (
  context: RenderContext,
  parentEntityNode: ArenaRecordNode | undefined,
  childDef: ArenaAnyNodeDef
): ArenaRecordNode | undefined => {
  const { record } = context
  return record && parentEntityNode ? Records.getChildren(parentEntityNode, childDef.uuid)(record)[0] : undefined
}

// ─── Attributes ──────────────────────────────────────────────────────────────

/** Renders an attribute without writing it to the output, so that more attributes can be rendered in parallel. */
const renderAttribute = async <T>(
  walk: Walk<T>,
  nodeDef: ArenaAnyNodeDef,
  depth: number,
  parentEntityNode?: ArenaRecordNode,
  limits?: RenderLimits
): Promise<T[]> => {
  if (NodeDefs.isHidden(nodeDef)) return []
  const { renderer, context } = walk
  const { record } = context
  const node = getFirstChildNode(context, parentEntityNode, nodeDef)
  if (record && node && !isNodeRelevantAndVisible(record, node)) return []
  return renderer.renderAttribute({ nodeDef, context, depth, node, limits })
}

// ─── Grid Walker ─────────────────────────────────────────────────────────────

interface GridCell {
  item: ArenaNodeDefEntityChildPosition
  nodeDef: ArenaAnyNodeDef
}

interface Grid {
  rows: Array<Array<GridCell | null>>
  columnCount: number
}

const getColSpan = (item: ArenaNodeDefEntityChildPosition): number => item.w ?? 1
const getRowSpan = (item: ArenaNodeDefEntityChildPosition): number => item.h ?? 1

/**
 * Returns the cells of a grid by row: null when empty. The cells covered by the span of another one are left out.
 */
const buildGrid = (layoutChildren: ArenaNodeDefEntityChildPosition[], childDefs: ArenaAnyNodeDef[]): Grid => {
  const columnCount = layoutChildren.reduce((max, item) => Math.max(max, item.x + getColSpan(item)), 0)
  const rowCount = layoutChildren.reduce((max, item) => Math.max(max, item.y + getRowSpan(item)), 0)
  const cellIndex = (x: number, y: number): number => y * columnCount + x

  const childDefByUuid = new Map(childDefs.map((childDef) => [childDef.uuid, childDef]))
  const cells = new Map<number, GridCell>()
  for (const item of layoutChildren) {
    const nodeDef = childDefByUuid.get(item.i)
    if (nodeDef) cells.set(cellIndex(item.x, item.y), { item, nodeDef })
  }

  const covered = new Set<number>()
  const addCoveredCells = ({ item }: GridCell): void => {
    for (let y = item.y; y < item.y + getRowSpan(item); y++) {
      for (let x = item.x; x < item.x + getColSpan(item); x++) covered.add(cellIndex(x, y))
    }
  }
  const rows: Array<Array<GridCell | null>> = []
  for (let y = 0; y < rowCount; y++) {
    const row: Array<GridCell | null> = []
    for (let x = 0; x < columnCount; x++) {
      if (covered.has(cellIndex(x, y))) continue
      const cell = cells.get(cellIndex(x, y)) ?? null
      row.push(cell)
      if (cell) addCoveredCells(cell)
    }
    rows.push(row)
  }
  return { rows, columnCount }
}

const renderGridCell = async <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  { item, nodeDef }: GridCell,
  columnCount: number,
  depth: number,
  parentEntityNode: ArenaRecordNode | undefined,
  ownPageEntities: OwnPageEntity[]
): Promise<T[]> => {
  const { renderer, context, output } = walk
  if (!NodeDefs.isEntity(nodeDef)) {
    const limits = renderer.getGridCellLimits?.(columnCount, getColSpan(item), output.orientation)
    return renderAttribute(walk, nodeDef, depth, parentEntityNode, limits)
  }
  const childEntityDef = nodeDef as ArenaNodeDefEntity
  // rendered after the grid table by walkEntityChildren
  if (isChildEntityOnOwnPage(context.cycle, entityDef, childEntityDef)) return []

  const cellOutput = new SectionBuilder<T>(output.orientation)
  const cellWalk: Walk<T> = { ...walk, output: cellOutput, gridCellOwnPageEntities: ownPageEntities }
  await walkEntityDef(cellWalk, childEntityDef, depth + 1, parentEntityNode)
  return cellOutput.elements
}

/** Writes the grid table of an entity; returns the own page entities found in its cells. */
const walkEntityChildrenGrid = async <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  layoutChildren: ArenaNodeDefEntityChildPosition[],
  depth: number,
  parentEntityNode?: ArenaRecordNode
): Promise<OwnPageEntity[]> => {
  const { renderer, context, output } = walk
  // the same for all the instances of the entity
  const { rows, columnCount } = memoize(context, `grid:${entityDef.uuid}`, () =>
    buildGrid(layoutChildren, getChildDefsSorted(context, entityDef))
  )
  // by cell: the cells are rendered in parallel, but the order of their own page entities must not depend on it
  const ownPageEntitiesByCell: OwnPageEntity[][] = []

  const renderCell = async (cell: GridCell | null): Promise<GridCellContent<T>> => {
    if (!cell) return { content: [] }
    const ownPageEntities: OwnPageEntity[] = []
    ownPageEntitiesByCell.push(ownPageEntities)
    const content = await renderGridCell(walk, entityDef, cell, columnCount, depth, parentEntityNode, ownPageEntities)
    const colSpan = getColSpan(cell.item)
    const rowSpan = getRowSpan(cell.item)
    return { content, colSpan: colSpan > 1 ? colSpan : undefined, rowSpan: rowSpan > 1 ? rowSpan : undefined }
  }
  const gridRows = await Promise.all(rows.map((row) => Promise.all(row.map(renderCell))))

  output.push(renderer.renderGridTable(gridRows, columnCount))
  return ownPageEntitiesByCell.flat()
}

// ─── Default (flat) Walker ────────────────────────────────────────────────────

const walkEntityChildrenDefault = async <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  depth: number,
  parentEntityNode?: ArenaRecordNode
): Promise<void> => {
  const { context, output } = walk
  // attributes are all rendered at once (e.g. fetching their images), then written in order
  const children = getChildDefsSorted(context, entityDef).map((childDef) => ({
    childDef,
    attributeElements: NodeDefs.isEntity(childDef)
      ? undefined
      : startEarly(renderAttribute(walk, childDef, depth, parentEntityNode)),
  }))
  for (const { childDef, attributeElements } of children) {
    // sequential: the children write to the same output, so their order must be preserved
    if (attributeElements) {
      output.push(await attributeElements) // NOSONAR
    } else if (!isChildEntityOnOwnPage(context.cycle, entityDef, childDef as ArenaNodeDefEntity)) {
      await walkEntityDef(walk, childDef as ArenaNodeDefEntity, depth + 1, parentEntityNode) // NOSONAR
    }
  }
}

// ─── Entity Table Walker ─────────────────────────────────────────────────────

const walkEntityAsTable = <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  visibleEntityNodes: ArenaRecordNode[]
): void => {
  const { renderer, context, output } = walk
  const { lang, record } = context
  const attrDefs = getChildDefsSorted(context, entityDef).filter(
    (def) => NodeDefs.isAttribute(def) && !NodeDefs.isHidden(def)
  )
  const headers = attrDefs.map((attrDef) => label(attrDef, lang))
  const rows = visibleEntityNodes.map((entityNode) =>
    attrDefs.map((attrDef) => {
      const attrNode = getFirstChildNode(context, entityNode, attrDef)
      return record && attrNode && isNodeRelevantAndVisible(record, attrNode)
        ? formatNodeValue(attrDef, context, attrNode)
        : ''
    })
  )
  output.push(renderer.renderEntityTable(headers, rows))
}

// ─── Children Dispatcher ─────────────────────────────────────────────────────

const walkEntityChildren = async <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  depth: number,
  parentEntityNode?: ArenaRecordNode
): Promise<void> => {
  const { context, output, documentDefault, includeOwnPageEntities, gridCellOwnPageEntities } = walk
  const { cycle } = context

  const layoutChildren = NodeDefs.getLayoutChildren(cycle)(entityDef) as ArenaNodeDefEntityChildPosition[]
  let ownPageEntities: OwnPageEntity[] = []
  if (layoutChildren.length > 0) {
    ownPageEntities = await walkEntityChildrenGrid(walk, entityDef, layoutChildren, depth, parentEntityNode)
  } else {
    await walkEntityChildrenDefault(walk, entityDef, depth, parentEntityNode)
  }

  if (!includeOwnPageEntities) return

  for (const childDef of getChildDefsSorted(context, entityDef)) {
    if (NodeDefs.isEntity(childDef) && isChildEntityOnOwnPage(cycle, entityDef, childDef as ArenaNodeDefEntity)) {
      ownPageEntities.push({ entityDef: childDef as ArenaNodeDefEntity, parentEntityNode, depth: depth + 1 })
    }
  }
  if (gridCellOwnPageEntities) {
    gridCellOwnPageEntities.push(...ownPageEntities)
    return
  }
  for (const ownPageEntity of ownPageEntities) {
    output.ensureOrientation(resolvePrintOrientation(ownPageEntity.entityDef, documentDefault))
    // sequential: the entities write to the same output, so their order must be preserved
    await walkEntityDef(walk, ownPageEntity.entityDef, ownPageEntity.depth, ownPageEntity.parentEntityNode, true) // NOSONAR
  }
}

// ─── Main Entity Def Walker ───────────────────────────────────────────────────

const walkEntityNodes = async <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  visibleEntityNodes: ArenaRecordNode[],
  depth: number
): Promise<void> => {
  const { renderer, context, output } = walk
  for (const [index, entityNode] of visibleEntityNodes.entries()) {
    if (visibleEntityNodes.length > 1) {
      const heading = `${label(entityDef, context.lang)} #${index + 1}`
      output.push(renderer.renderEntityInstanceHeading(heading, depth))
    }
    // sequential: the entity instances write to the same output, so their order must be preserved
    await walkEntityChildren(walk, entityDef, depth + 1, entityNode) // NOSONAR
  }
}

const walkEntityDef = async <T>(
  walk: Walk<T>,
  entityDef: ArenaNodeDefEntity,
  depth: number,
  parentEntityNode?: ArenaRecordNode,
  hasOwnPage = false
): Promise<void> => {
  const { renderer, context, output, gridCellOwnPageEntities } = walk
  const { record, lang, cycle } = context
  const isMultiple = NodeDefs.isMultiple(entityDef)

  const entityNodes = record && parentEntityNode ? Records.getChildren(parentEntityNode, entityDef.uuid)(record) : []
  const visibleEntityNodes = record ? entityNodes.filter((node) => isNodeRelevantAndVisible(record, node)) : []

  if (!isMultiple && entityNodes.length > 0 && visibleEntityNodes[0] !== entityNodes[0]) return

  // no page breaks inside table cells, nor at the beginning of a section (it already starts a new page)
  const pageBreak = !gridCellOwnPageEntities && output.elements.length > 0 && (hasOwnPage || (isMultiple && depth <= 2))
  output.push(renderer.renderEntityHeading(label(entityDef, lang), depth, pageBreak))

  if (isMultiple && getIsTableLayout(entityDef, cycle)) {
    walkEntityAsTable(walk, entityDef, visibleEntityNodes)
  } else if (isMultiple && entityNodes.length > 0) {
    await walkEntityNodes(walk, entityDef, visibleEntityNodes, depth)
  } else {
    // without instances, the definitions are rendered without values
    await walkEntityChildren(walk, entityDef, depth, entityNodes[0])
  }
}

// ─── Top-level Entry Point ────────────────────────────────────────────────────

const resolveCurrentPageEntity = (
  options: SurveyDocOptions,
  context: RenderContext
): { entityDef: ArenaNodeDefEntity; entityNode: ArenaRecordNode } => {
  const { entityDefUuid, entityNodeUuid } = options
  if (!entityDefUuid || !entityNodeUuid) {
    throw new Error('Missing entityDefUuid and entityNodeUuid for current-page export')
  }
  const { survey, record } = context
  if (!record) {
    throw new Error('Record is required for current-page export')
  }
  const entityDef = Surveys.getNodeDefByUuid({ survey, uuid: entityDefUuid })
  const entityNode = Records.getNodeByUuid(entityNodeUuid)(record)
  if (!entityDef || !entityNode || !NodeDefs.isEntity(entityDef)) {
    throw new Error('Entity not found for current-page export')
  }
  if (entityNode.nodeDefUuid !== entityDefUuid) {
    throw new Error('Entity node does not belong to the specified entity definition')
  }
  return { entityDef: entityDef as ArenaNodeDefEntity, entityNode }
}

export const walkSurvey = async <T>(
  options: SurveyDocOptions,
  renderer: SurveyDocRenderer<T>
): Promise<{ sections: SurveyDocSection<T>[]; surveyName: string }> => {
  const { survey, i18n, record, fileProvider } = options
  const lang = options.lang ?? Surveys.getDefaultLanguage(survey)
  const cycle = options.cycle ?? Surveys.getDefaultCycleKey(survey) ?? Surveys.getLastCycleKey(survey)
  const context: RenderContext = {
    survey,
    lang,
    cycle,
    i18n,
    record,
    fileProvider: limitFileProvider(fileProvider),
    cache: new Map(),
  }
  const documentDefault = options.orientation ?? DEFAULT_PRINT_ORIENTATION
  const surveyName = Surveys.getName(survey)

  if (options.exportScope === 'currentPage') {
    const { entityDef, entityNode } = resolveCurrentPageEntity(options, context)
    const output = new SectionBuilder<T>(resolvePrintOrientation(entityDef, documentDefault))
    output.push(renderer.renderTitle(label(entityDef, lang), false))
    const walk: Walk<T> = { renderer, context, documentDefault, includeOwnPageEntities: false, output }
    await walkEntityChildren(walk, entityDef, 0, entityNode)
    return { sections: output.finish(), surveyName }
  }

  const surveyDescription = Surveys.getDescription(lang)(survey)
  const rootDef = Surveys.getNodeDefRoot({ survey })
  const output = new SectionBuilder<T>(resolvePrintOrientation(rootDef, documentDefault))
  output.push(renderer.renderTitle(Surveys.getLabel(lang)(survey) ?? surveyName, !!surveyDescription))
  if (surveyDescription) {
    output.push(renderer.renderSubtitle(surveyDescription))
  }
  const walk: Walk<T> = { renderer, context, documentDefault, includeOwnPageEntities: true, output }
  await walkEntityChildren(walk, rootDef, 0, record ? Records.getRoot(record) : undefined)
  return { sections: output.finish(), surveyName }
}
