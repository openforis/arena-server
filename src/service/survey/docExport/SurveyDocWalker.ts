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
import { formatNodeValue, getChildDefsSorted, getIsTableLayout, label } from './common'
import { DEFAULT_PRINT_ORIENTATION, resolvePrintOrientation } from './printOrientation'
import type { GridRow, SurveyDocRenderer } from './SurveyDocRenderer'
import type { PrintOrientation, RenderContext, SurveyDocOptions, SurveyDocSection } from './types'

// spread arguments are limited in number: a large array would throw a RangeError
const pushAll = <T>(target: T[], items: T[]): void => {
  for (const item of items) target.push(item)
}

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

// ─── Section Builder ───────────────────────────────────────────────────────────

class SectionBuilder<T> {
  private readonly sections: SurveyDocSection<T>[] = []
  private current: SurveyDocSection<T>

  constructor(initial: PrintOrientation) {
    this.current = { orientation: initial, elements: [] }
  }

  push(els: T[]): void {
    pushAll(this.current.elements, els)
  }

  get orientation(): PrintOrientation {
    return this.current.orientation
  }

  ensureOrientation(next: PrintOrientation): void {
    if (next === this.current.orientation) return
    if (this.current.elements.length > 0) this.sections.push(this.current)
    this.current = { orientation: next, elements: [] }
  }

  /** A section break already starts a page, so a leading element must not break again. */
  isCurrentSectionEmpty(): boolean {
    return this.current.elements.length === 0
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

interface WalkOptions<T> {
  includeOwnPageEntities?: boolean
  sectionBuilder?: SectionBuilder<T>
  documentDefault?: PrintOrientation
  /** Orientation of the section being written, when there is no section builder (grid cells, current page export). */
  orientation?: PrintOrientation
  /** Set inside grid cells: collects the own page entities found there, rendered after the outermost grid table. */
  gridCellOwnPageEntities?: OwnPageEntity[]
}

const appendElements = <T>(target: T[], elements: T[], walkOptions?: WalkOptions<T>): void => {
  if (elements.length === 0) return
  if (walkOptions?.sectionBuilder) {
    walkOptions.sectionBuilder.push(elements)
  } else {
    pushAll(target, elements)
  }
}

const getSectionOrientation = <T>(walkOptions?: WalkOptions<T>): PrintOrientation =>
  walkOptions?.sectionBuilder?.orientation ??
  walkOptions?.orientation ??
  walkOptions?.documentDefault ??
  DEFAULT_PRINT_ORIENTATION

/** Grid cells must accumulate content locally; only the finished table joins sectionBuilder. */
const buildGridCellWalkOptions = <T>(
  gridCellOwnPageEntities: OwnPageEntity[],
  walkOptions?: WalkOptions<T>
): WalkOptions<T> => {
  const { sectionBuilder: _sectionBuilder, ...rest } = walkOptions ?? {}
  return { ...rest, orientation: getSectionOrientation(walkOptions), gridCellOwnPageEntities }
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

// ─── Grid Helpers (shared with docx) ────────────────────────────────────────

type GridCell = { item: ArenaNodeDefEntityChildPosition; nodeDef: ArenaAnyNodeDef | undefined }

const buildGrid = (
  layoutChildren: ArenaNodeDefEntityChildPosition[],
  childDefByUuid: Record<ArenaUuid, ArenaAnyNodeDef>,
  maxX: number,
  maxY: number
): Array<Array<GridCell | null>> => {
  const grid: Array<Array<GridCell | null>> = Array.from({ length: maxY }, () => new Array(maxX).fill(null))
  for (const item of layoutChildren) {
    const nodeDef = childDefByUuid[item.i]
    if (!nodeDef) continue
    grid[item.y][item.x] = { item, nodeDef }
  }
  return grid
}

const markSpannedCells = (skip: boolean[][], x: number, y: number, w: number, h: number): void => {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (dy !== 0 || dx !== 0) skip[y + dy][x + dx] = true
    }
  }
}

// ─── Grid Walker ─────────────────────────────────────────────────────────────

const computeGridDimensions = (layoutChildren: ArenaNodeDefEntityChildPosition[]): { maxX: number; maxY: number } => {
  let maxX = 0
  let maxY = 0
  for (const item of layoutChildren) {
    maxX = Math.max(maxX, item.x + (item.w ?? 1))
    maxY = Math.max(maxY, item.y + (item.h ?? 1))
  }
  return { maxX, maxY }
}

const renderGridCellContent = async <T>(params: {
  renderer: SurveyDocRenderer<T>
  entityDef: ArenaNodeDefEntity
  nodeDef: ArenaAnyNodeDef
  item: ArenaNodeDefEntityChildPosition
  context: RenderContext
  depth: number
  parentEntityNode: ArenaRecordNode | undefined
  maxX: number
  walkOptions?: WalkOptions<T>
}): Promise<T[]> => {
  const { renderer, entityDef, nodeDef, item, context, depth, parentEntityNode, maxX, walkOptions } = params
  if (NodeDefs.isEntity(nodeDef)) {
    // rendered after the grid table by walkEntityChildren
    if (isChildEntityOnOwnPage(context.cycle, entityDef, nodeDef as ArenaNodeDefEntity)) return []
    return walkEntityDef(
      renderer,
      nodeDef as ArenaNodeDefEntity,
      context,
      depth + 1,
      parentEntityNode,
      undefined,
      walkOptions
    )
  }
  if (NodeDefs.isHidden(nodeDef)) return []
  const { record } = context
  const limits = renderer.getGridCellLimits?.(maxX, item.w ?? 1, getSectionOrientation(walkOptions))
  const childNode =
    record && parentEntityNode ? Records.getChildren(parentEntityNode, nodeDef.uuid)(record)[0] : undefined
  if (record && childNode && !isNodeRelevantAndVisible(record, childNode)) return []
  return renderer.renderAttribute({ nodeDef, context, depth, node: childNode, limits })
}

const walkEntityChildrenGrid = async <T>(
  renderer: SurveyDocRenderer<T>,
  entityDef: ArenaNodeDefEntity,
  context: RenderContext,
  depth: number,
  gridCellOwnPageEntities: OwnPageEntity[],
  parentEntityNode?: ArenaRecordNode,
  walkOptions?: WalkOptions<T>
): Promise<T[]> => {
  const { cycle } = context
  const layoutChildren = NodeDefs.getLayoutChildren(cycle)(entityDef) as ArenaNodeDefEntityChildPosition[]

  const childDefByUuid = Object.fromEntries(getChildDefsSorted(context, entityDef).map((def) => [def.uuid, def]))

  const { maxX, maxY } = computeGridDimensions(layoutChildren)
  const grid = buildGrid(layoutChildren, childDefByUuid, maxX, maxY)
  const skip: boolean[][] = Array.from({ length: maxY }, () => new Array(maxX).fill(false))

  type PendingCell = { promise: Promise<T[]>; colSpan?: number; rowSpan?: number }

  // grid cells are rendered without the section builder, so all of them can be rendered in parallel
  const gridCellWalkOptions = buildGridCellWalkOptions(gridCellOwnPageEntities, walkOptions)
  const pendingRows: PendingCell[][] = []
  for (let y = 0; y < maxY; y++) {
    const pending: PendingCell[] = []
    for (let x = 0; x < maxX; x++) {
      if (skip[y][x]) continue
      const cell = grid[y][x]
      if (!cell?.nodeDef) {
        pending.push({ promise: Promise.resolve([]) })
        continue
      }
      const { item, nodeDef } = cell
      const w = item.w ?? 1
      const h = item.h ?? 1
      markSpannedCells(skip, x, y, w, h)
      pending.push({
        promise: renderGridCellContent({
          renderer,
          entityDef,
          nodeDef,
          item,
          context,
          depth,
          parentEntityNode,
          maxX,
          walkOptions: gridCellWalkOptions,
        }),
        colSpan: w > 1 ? w : undefined,
        rowSpan: h > 1 ? h : undefined,
      })
    }
    pendingRows.push(pending)
  }
  const gridRows: Array<GridRow<T>> = await Promise.all(
    pendingRows.map(async (pending) => {
      const contents = await Promise.all(pending.map((p) => p.promise))
      return contents.map((content, i) => ({ content, colSpan: pending[i].colSpan, rowSpan: pending[i].rowSpan }))
    })
  )

  return renderer.renderGridTable(gridRows, maxX)
}

// ─── Default (flat) Walker ────────────────────────────────────────────────────

const walkEntityChildrenDefault = async <T>(
  renderer: SurveyDocRenderer<T>,
  entityDef: ArenaAnyNodeDef,
  context: RenderContext,
  depth: number,
  parentEntityNode?: ArenaRecordNode,
  walkOptions?: WalkOptions<T>
): Promise<T[]> => {
  const parentEntity = entityDef as ArenaNodeDefEntity
  const children = getChildDefsSorted(context, entityDef)
  const walkChild = (child: ArenaAnyNodeDef) =>
    walkDefaultChild(renderer, parentEntity, child, context, depth, parentEntityNode, walkOptions)
  // attributes don't use the section builder: they are all rendered at once (e.g. fetching their images)
  const attributeElementsByUuid = new Map(
    children.filter((child) => !NodeDefs.isEntity(child)).map((child) => [child.uuid, startEarly(walkChild(child))])
  )
  const result: T[] = []
  for (const child of children) {
    // sequential: entities can push elements to the shared section builder, so their order must be preserved
    const childElements = await (attributeElementsByUuid.get(child.uuid) ?? walkChild(child)) // NOSONAR
    appendElements(result, childElements, walkOptions)
  }
  return result
}

const walkDefaultChild = async <T>(
  renderer: SurveyDocRenderer<T>,
  parentEntity: ArenaNodeDefEntity,
  child: ArenaAnyNodeDef,
  context: RenderContext,
  depth: number,
  parentEntityNode?: ArenaRecordNode,
  walkOptions?: WalkOptions<T>
): Promise<T[]> => {
  const { cycle, record } = context
  if (NodeDefs.isEntity(child)) {
    if (isChildEntityOnOwnPage(cycle, parentEntity, child as ArenaNodeDefEntity)) return []
    return walkEntityDef(
      renderer,
      child as ArenaNodeDefEntity,
      context,
      depth + 1,
      parentEntityNode,
      undefined,
      walkOptions
    )
  }
  if (NodeDefs.isHidden(child)) return []
  const childNode =
    record && parentEntityNode ? Records.getChildren(parentEntityNode, child.uuid)(record)[0] : undefined
  if (record && childNode && !isNodeRelevantAndVisible(record, childNode)) return []
  return renderer.renderAttribute({ nodeDef: child, context, depth, node: childNode })
}

// ─── Entity Table Walker ─────────────────────────────────────────────────────

const walkEntityAsTable = <T>(
  renderer: SurveyDocRenderer<T>,
  entityDef: ArenaNodeDefEntity,
  context: RenderContext,
  parentEntityNode?: ArenaRecordNode
): T[] => {
  const { lang, record } = context
  const attrDefs = getChildDefsSorted(context, entityDef).filter(
    (def) => NodeDefs.isAttribute(def) && !NodeDefs.isHidden(def)
  )

  const headers = attrDefs.map((attr) => label(attr, lang))

  let rows: string[][] = []
  if (record && parentEntityNode) {
    const entityNodes = Records.getChildren(
      parentEntityNode,
      entityDef.uuid
    )(record).filter((node) => isNodeRelevantAndVisible(record, node))
    if (entityNodes.length > 0) {
      rows = entityNodes.map((entityNode) =>
        attrDefs.map((attrDef) => {
          const attrNode = Records.getChildren(entityNode, attrDef.uuid)(record)[0]
          return attrNode && isNodeRelevantAndVisible(record, attrNode)
            ? formatNodeValue(attrDef, context, attrNode)
            : ''
        })
      )
    }
  }

  return renderer.renderEntityTable(headers, rows)
}

// ─── Children Dispatcher ─────────────────────────────────────────────────────

const walkEntityChildren = async <T>(
  renderer: SurveyDocRenderer<T>,
  entityDef: ArenaNodeDefEntity,
  context: RenderContext,
  depth: number,
  parentEntityNode?: ArenaRecordNode,
  walkOptions?: WalkOptions<T>
): Promise<T[]> => {
  const { cycle } = context
  const childDefs = getChildDefsSorted(context, entityDef)
  const ownPageEntities: OwnPageEntity[] = childDefs
    .filter((def) => NodeDefs.isEntity(def) && isChildEntityOnOwnPage(cycle, entityDef, def as ArenaNodeDefEntity))
    .map((def) => ({ entityDef: def as ArenaNodeDefEntity, parentEntityNode, depth: depth + 1 }))

  const inGridCell = !!walkOptions?.gridCellOwnPageEntities
  // shared with nested grids: all of them are rendered after the outermost grid table
  const gridCellOwnPageEntities = walkOptions?.gridCellOwnPageEntities ?? []

  const layoutChildren = NodeDefs.getLayoutChildren(cycle)(entityDef)
  const result =
    layoutChildren.length > 0
      ? await walkEntityChildrenGrid(
          renderer,
          entityDef,
          context,
          depth,
          gridCellOwnPageEntities,
          parentEntityNode,
          walkOptions
        )
      : await walkEntityChildrenDefault(renderer, entityDef, context, depth, parentEntityNode, walkOptions)

  if (walkOptions?.includeOwnPageEntities === false) {
    return result
  }
  if (inGridCell) {
    pushAll(gridCellOwnPageEntities, ownPageEntities)
    return result
  }

  const documentDefault = walkOptions?.documentDefault ?? DEFAULT_PRINT_ORIENTATION
  if (walkOptions?.sectionBuilder) {
    walkOptions.sectionBuilder.push(result)
  }
  const walkOwnPageEntity = ({
    entityDef: childEntityDef,
    parentEntityNode: childNode,
    depth: childDepth,
  }: OwnPageEntity) => walkEntityDef(renderer, childEntityDef, context, childDepth, childNode, true, walkOptions)
  for (const ownPageEntity of [...gridCellOwnPageEntities, ...ownPageEntities]) {
    const childOrientation = resolvePrintOrientation(ownPageEntity.entityDef, documentDefault)
    walkOptions?.sectionBuilder?.ensureOrientation(childOrientation)
    // sequential: each entity is added to the shared section builder, so their order must be preserved
    const childElements = await walkOwnPageEntity(ownPageEntity) // NOSONAR
    if (walkOptions?.sectionBuilder) {
      walkOptions.sectionBuilder.push(childElements)
    } else {
      pushAll(result, childElements)
    }
  }
  if (walkOptions?.sectionBuilder) {
    return []
  }
  return result
}

// ─── Multiple Instance Walker ─────────────────────────────────────────────────

const walkEntityNodes = async <T>(
  renderer: SurveyDocRenderer<T>,
  entityNodes: ArenaRecordNode[],
  entityDef: ArenaNodeDefEntity,
  context: RenderContext,
  depth: number,
  walkOptions?: WalkOptions<T>
): Promise<T[]> => {
  const { record } = context
  const visibleNodes = record ? entityNodes.filter((node) => isNodeRelevantAndVisible(record, node)) : entityNodes
  const walkEntityNodeChildren = (entityNode: ArenaRecordNode) =>
    walkEntityChildren(renderer, entityDef, context, depth + 1, entityNode, walkOptions)
  const result: T[] = []
  for (let index = 0; index < visibleNodes.length; index++) {
    const entityNode = visibleNodes[index]
    if (visibleNodes.length > 1) {
      appendElements(
        result,
        renderer.renderEntityInstanceHeading(`${label(entityDef, context.lang)} #${index + 1}`, depth),
        walkOptions
      )
    }
    // sequential: entity instances can push elements to the shared section builder, so their order must be preserved
    const entityElements = await walkEntityNodeChildren(entityNode) // NOSONAR
    pushAll(result, entityElements)
  }
  return result
}

// ─── Main Entity Def Walker ───────────────────────────────────────────────────

const walkEntityDef = async <T>(
  renderer: SurveyDocRenderer<T>,
  entityDef: ArenaNodeDefEntity,
  context: RenderContext,
  depth: number,
  parentEntityNode?: ArenaRecordNode,
  hasOwnPage?: boolean,
  walkOptions?: WalkOptions<T>
): Promise<T[]> => {
  const { record } = context
  const isRoot = NodeDefs.isRoot(entityDef)
  const isMultiple = NodeDefs.isMultiple(entityDef)
  const isTableLayout = getIsTableLayout(entityDef, context.cycle)

  const entityNodes: ArenaRecordNode[] =
    record && parentEntityNode ? Records.getChildren(parentEntityNode, entityDef.uuid)(record) : []

  if (!isRoot && record && entityNodes.length > 0 && !isMultiple && !isNodeRelevantAndVisible(record, entityNodes[0])) {
    return []
  }

  const result: T[] = []

  if (!isRoot) {
    const startsSection = walkOptions?.sectionBuilder?.isCurrentSectionEmpty() ?? false
    // no page breaks inside table cells
    const inGridCell = !!walkOptions?.gridCellOwnPageEntities
    const pageBreak = !inGridCell && !startsSection && ((isMultiple && depth <= 2) || !!hasOwnPage)
    appendElements(result, renderer.renderEntityHeading(label(entityDef, context.lang), depth, pageBreak), walkOptions)
  }

  if (isMultiple && isTableLayout) {
    appendElements(result, walkEntityAsTable(renderer, entityDef, context, parentEntityNode), walkOptions)
  } else if (isMultiple) {
    if (entityNodes.length > 0) {
      pushAll(result, await walkEntityNodes(renderer, entityNodes, entityDef, context, depth, walkOptions))
    } else {
      // no instances: the definitions are rendered without values
      pushAll(result, await walkEntityChildren(renderer, entityDef, context, depth, undefined, walkOptions))
    }
  } else {
    pushAll(result, await walkEntityChildren(renderer, entityDef, context, depth, entityNodes[0], walkOptions))
  }

  return result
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
  const exportScope = options.exportScope ?? 'full'

  const surveyName = Surveys.getName(survey)

  if (exportScope === 'currentPage') {
    const { entityDef, entityNode } = resolveCurrentPageEntity(options, context)
    const orientation = resolvePrintOrientation(entityDef, documentDefault)
    const entityLabel = label(entityDef, lang)
    const elements: T[] = [
      ...renderer.renderTitle(entityLabel, false),
      ...(await walkEntityChildren(renderer, entityDef, context, 0, entityNode, {
        includeOwnPageEntities: false,
        documentDefault,
        orientation,
      })),
    ]
    return { sections: [{ orientation, elements }], surveyName }
  }

  const surveyLabel = Surveys.getLabel(lang)(survey)
  const surveyDescription = Surveys.getDescription(lang)(survey)
  const rootDef = Surveys.getNodeDefRoot({ survey })
  const rootEntityNode = record ? Records.getRoot(record) : undefined
  const rootOrientation = resolvePrintOrientation(rootDef, documentDefault)
  const sectionBuilder = new SectionBuilder<T>(rootOrientation)
  const walkOptions: WalkOptions<T> = { sectionBuilder, documentDefault }

  sectionBuilder.push(renderer.renderTitle(surveyLabel ?? surveyName, !!surveyDescription))
  if (surveyDescription) {
    sectionBuilder.push(renderer.renderSubtitle(surveyDescription))
  }
  sectionBuilder.push(await walkEntityChildren(renderer, rootDef, context, 0, rootEntityNode, walkOptions))

  return { sections: sectionBuilder.finish(), surveyName }
}
