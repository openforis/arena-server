import { describe, expect, test } from '@jest/globals'
import {
  ArenaI18n,
  LanguageCode,
  ArenaNodeDefEntity,
  Objects,
  Records,
  RecordBuilder,
  RecordNodeBuilders,
  SurveyBuilder,
  SurveyObjectBuilders,
  Surveys,
  UserFactory,
  UUIDs,
} from '@openforis/arena-core'

import type { SurveyDocRenderer } from './SurveyDocRenderer'
import { walkSurvey } from './SurveyDocWalker'
import type { PrintOrientation } from './types'

const { entityDef, integerDef } = SurveyObjectBuilders
const { attribute, entity } = RecordNodeBuilders

const cycle = '0'

const i18n: ArenaI18n = {
  t: (key: string) => key,
  exists: () => false,
}

const stringRenderer: SurveyDocRenderer<string> = {
  renderTitle: (text) => [`TITLE:${text}`],
  renderSubtitle: (text) => [`SUB:${text}`],
  renderEntityHeading: (text, _depth, pageBreak) => [`H:${text}${pageBreak ? '|BREAK' : ''}`],
  renderEntityInstanceHeading: (text) => [`IH:${text}`],
  renderAttribute: async ({ nodeDef }) => [`A:${nodeDef.props.name}`],
  renderGridTable: () => [],
  renderEntityTable: () => [],
}

const setOwnPage = (pageNodeDef: ArenaNodeDefEntity, parentNodeDef: ArenaNodeDefEntity): void => {
  const pageUuid = UUIDs.v4()
  Objects.setInPath({ obj: pageNodeDef, path: ['props', 'layout', cycle, 'pageUuid'], value: pageUuid })
  const indexChildren =
    (Objects.path(['props', 'layout', cycle, 'indexChildren'])(parentNodeDef) as string[] | undefined) ?? []
  Objects.setInPath({
    obj: parentNodeDef,
    path: ['props', 'layout', cycle, 'indexChildren'],
    value: [...indexChildren, pageNodeDef.uuid],
  })
}

const setPrintOrientation = (entityDef: ArenaNodeDefEntity, orientation: PrintOrientation): void => {
  Objects.setInPath({ obj: entityDef, path: ['props', 'printOrientation'], value: orientation })
}

const buildSurveyWithOwnPagePlot = async () => {
  const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
  const survey = await new SurveyBuilder(
    user,
    entityDef('cluster', integerDef('cluster_id').key(), entityDef('plot', integerDef('plot_id').key()).multiple())
  ).build()

  const rootDef = Surveys.getNodeDefRoot({ survey }) as ArenaNodeDefEntity
  const plotDef = Surveys.getNodeDefByName({ survey, name: 'plot' }) as ArenaNodeDefEntity
  setOwnPage(plotDef, rootDef)
  setPrintOrientation(plotDef, 'landscape')

  const record = new RecordBuilder(
    user,
    survey,
    entity(
      'cluster',
      attribute('cluster_id', 10),
      entity('plot', attribute('plot_id', 1)),
      entity('plot', attribute('plot_id', 2))
    )
  ).build()

  return { survey, record, rootDef, plotDef }
}

const setPageUuid = (nodeDef: ArenaNodeDefEntity): void => {
  Objects.setInPath({ obj: nodeDef, path: ['props', 'layout', cycle, 'pageUuid'], value: UUIDs.v4() })
}

const setLayoutChildren = (entityDef: ArenaNodeDefEntity, childUuids: string[]): void => {
  const layoutChildren = childUuids.map((uuid, x) => ({ i: uuid, x, y: 0, w: 1, h: 1 }))
  Objects.setInPath({ obj: entityDef, path: ['props', 'layout', cycle, 'layoutChildren'], value: layoutChildren })
}

const gridRenderer: SurveyDocRenderer<string> = {
  ...stringRenderer,
  renderGridTable: (rows) => [`GRID[${rows.flatMap((row) => row.flatMap((cell) => cell.content)).join(',')}]`],
}

describe('walkSurvey', () => {
  test('full export: inline child entity of an entity with a page is rendered once', async () => {
    const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
    const survey = await new SurveyBuilder(
      user,
      entityDef('cluster', integerDef('cluster_id').key(), entityDef('tree', integerDef('tree_id')))
    ).build()
    setPageUuid(Surveys.getNodeDefRoot({ survey }) as ArenaNodeDefEntity)

    const { sections } = await walkSurvey({ survey, i18n, cycle }, stringRenderer)

    const elements = sections.flatMap((section) => section.elements)
    expect(elements.filter((el) => el.startsWith('H:tree'))).toHaveLength(1)
    expect(elements.filter((el) => el === 'A:tree_id')).toHaveLength(1)
  })

  test('full export: entities in grid cells have no page breaks and own page descendants follow the grid', async () => {
    const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
    const survey = await new SurveyBuilder(
      user,
      entityDef(
        'cluster',
        integerDef('cluster_id').key(),
        entityDef('plot', integerDef('plot_id').key(), entityDef('tree', integerDef('tree_id'))).multiple()
      )
    ).build()
    const rootDef = Surveys.getNodeDefRoot({ survey }) as ArenaNodeDefEntity
    const clusterIdDef = Surveys.getNodeDefByName({ survey, name: 'cluster_id' })
    const plotDef = Surveys.getNodeDefByName({ survey, name: 'plot' }) as ArenaNodeDefEntity
    const treeDef = Surveys.getNodeDefByName({ survey, name: 'tree' }) as ArenaNodeDefEntity
    setLayoutChildren(rootDef, [clusterIdDef.uuid, plotDef.uuid])
    setOwnPage(treeDef, plotDef)

    const { sections } = await walkSurvey({ survey, i18n, cycle }, gridRenderer)

    const elements = sections.flatMap((section) => section.elements)
    const gridIndex = elements.findIndex((el) => el.startsWith('GRID['))
    const grid = elements[gridIndex]
    expect(grid).toContain('H:plot,')
    expect(grid).not.toContain('BREAK')
    expect(grid).not.toContain('tree')
    expect(elements.slice(gridIndex + 1)).toEqual(['H:tree|BREAK', 'A:tree_id'])
  })

  test('full export: own page entities found in different grid cells follow the grid in the order of its cells', async () => {
    const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
    const survey = await new SurveyBuilder(
      user,
      entityDef(
        'cluster',
        integerDef('cluster_id').key(),
        entityDef('plot', integerDef('slow'), entityDef('tree', integerDef('tree_id'))),
        entityDef('soil', integerDef('fast'), entityDef('layer', integerDef('layer_id')))
      )
    ).build()
    const getEntityDef = (name: string) => Surveys.getNodeDefByName({ survey, name }) as ArenaNodeDefEntity
    const [plotDef, soilDef] = [getEntityDef('plot'), getEntityDef('soil')]
    setLayoutChildren(Surveys.getNodeDefRoot({ survey }) as ArenaNodeDefEntity, [plotDef.uuid, soilDef.uuid])
    setOwnPage(getEntityDef('tree'), plotDef)
    setOwnPage(getEntityDef('layer'), soilDef)
    // e.g. an image that takes long to be fetched
    const renderer: SurveyDocRenderer<string> = {
      ...gridRenderer,
      renderAttribute: async (args) => {
        if (args.nodeDef.props.name === 'slow') await new Promise((resolve) => setTimeout(resolve, 50))
        return gridRenderer.renderAttribute(args)
      },
    }

    const { sections } = await walkSurvey({ survey, i18n, cycle }, renderer)

    const elements = sections.flatMap((section) => section.elements)
    expect(elements.filter((el) => el.startsWith('H:'))).toEqual(['H:tree|BREAK', 'H:layer|BREAK'])
  })

  test('grid cell limits: computed for the orientation of the section', async () => {
    const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
    const survey = await new SurveyBuilder(
      user,
      entityDef('cluster', integerDef('cluster_id').key(), integerDef('cluster_size'))
    ).build()
    const rootDef = Surveys.getNodeDefRoot({ survey }) as ArenaNodeDefEntity
    const childUuids = ['cluster_id', 'cluster_size'].map((name) => Surveys.getNodeDefByName({ survey, name }).uuid)
    setLayoutChildren(rootDef, childUuids)
    const orientations: PrintOrientation[] = []
    const renderer: SurveyDocRenderer<string> = {
      ...gridRenderer,
      getGridCellLimits: (_columnCount, _columnSpan, orientation) => {
        orientations.push(orientation)
        return undefined
      },
    }

    await walkSurvey({ survey, i18n, cycle, orientation: 'landscape' }, renderer)

    expect(orientations.length).toBeGreaterThan(0)
    expect(orientations.every((orientation) => orientation === 'landscape')).toBe(true)
  })

  test('full export default: one portrait section with survey title', async () => {
    const user = UserFactory.createInstance({ email: 'test@example.com', name: 'Test User' })
    const survey = await new SurveyBuilder(user, entityDef('cluster', integerDef('cluster_id').key())).build()
    const record = new RecordBuilder(user, survey, entity('cluster', attribute('cluster_id', 10))).build()
    const surveyLabel = Surveys.getLabel(LanguageCode.en)(survey)

    const { sections, surveyName } = await walkSurvey({ survey, record, i18n, cycle }, stringRenderer)

    expect(surveyName).toBe(Surveys.getName(survey))
    expect(sections).toHaveLength(1)
    expect(sections[0].orientation).toBe('portrait')
    expect(sections[0].elements[0]).toBe(`TITLE:${surveyLabel}`)
    expect(sections[0].elements).toContain('A:cluster_id')
  })

  test('current page: entity title and excludes own-page child content', async () => {
    const { survey, record, rootDef } = await buildSurveyWithOwnPagePlot()
    const clusterNode = Records.getRoot(record)
    if (!clusterNode) throw new Error('Expected root record node')
    const clusterLabel = rootDef.props.name

    const { sections } = await walkSurvey(
      {
        survey,
        record,
        i18n,
        cycle,
        exportScope: 'currentPage',
        entityDefUuid: rootDef.uuid,
        entityNodeUuid: clusterNode.uuid,
      },
      stringRenderer
    )

    expect(sections).toHaveLength(1)
    expect(sections[0].elements[0]).toBe(`TITLE:${clusterLabel}`)
    expect(sections[0].elements).toContain('A:cluster_id')
    expect(sections[0].elements.some((el) => el.includes('plot'))).toBe(false)
  })

  test('full export: own-page child with landscape printOrientation creates second section', async () => {
    const { survey, record } = await buildSurveyWithOwnPagePlot()

    const { sections } = await walkSurvey({ survey, record, i18n, cycle }, stringRenderer)

    expect(sections).toHaveLength(2)
    expect(sections[0].orientation).toBe('portrait')
    expect(sections[1].orientation).toBe('landscape')
    expect(sections[1].elements.some((el) => el.includes('plot'))).toBe(true)
  })

  test('full export: section-opening heading does not request a redundant page break', async () => {
    const { survey, record } = await buildSurveyWithOwnPagePlot()

    const { sections } = await walkSurvey({ survey, record, i18n, cycle }, stringRenderer)

    expect(sections[1].elements[0]).toBe('H:plot')
  })

  test('current page: entity printOrientation overrides document default', async () => {
    const { survey, record, plotDef } = await buildSurveyWithOwnPagePlot()
    const rootNode = Records.getRoot(record)
    if (!rootNode) throw new Error('Expected root record node')
    const plotNode = Records.getChildren(rootNode, plotDef.uuid)(record)[0]
    if (!plotNode) throw new Error('Expected plot record node')

    const { sections } = await walkSurvey(
      {
        survey,
        record,
        i18n,
        cycle,
        orientation: 'portrait',
        exportScope: 'currentPage',
        entityDefUuid: plotDef.uuid,
        entityNodeUuid: plotNode.uuid,
      },
      stringRenderer
    )

    expect(sections).toHaveLength(1)
    expect(sections[0].orientation).toBe('landscape')
  })
})
