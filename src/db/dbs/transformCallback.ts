import { Objects } from '@openforis/arena-core'

// JSON columns whose keys must be preserved
const columnsNotCamelized = ['validation', 'props', 'props_draft']

const setDraftProps = (options: { result: any; row: any; draft: boolean; backup: boolean }): void => {
  const { result, row, draft, backup } = options
  const { props, props_draft: propsDraft } = row
  if (backup) {
    result.propsDraft = propsDraft
  } else if (draft) {
    result.props = { ...props, ...propsDraft }
  } else if (props === undefined) {
    result.props = {}
  }
}

/**
 * Transforms a DB row into an object with camel case keys. The row is read only once and never copied or modified
 * (its JSON values can be): it runs on every row fetched, e.g. on thousands of node definitions in big surveys.
 *
 * @param options
 * @param options.row - The DB row.
 * @param options.draft - When true, `props_draft` is merged into `props`.
 * @param options.assocPublishedDraft - When true, `published` and `draft` are set according to `props` and `props_draft`.
 * @param options.backup - When true, `props` and `props_draft` are kept separate (as `props` and `propsDraft`).
 * @param options.skip - Other columns to leave as they are (neither their name nor their value are camelized).
 * @param options.omit - Columns not to include in the result.
 */
export const transformCallback = (options: {
  row: any
  draft?: boolean
  assocPublishedDraft?: boolean
  backup?: boolean
  skip?: string[]
  omit?: string[]
}): any => {
  const { row, draft = false, assocPublishedDraft = false, backup = false, skip: skipOption, omit } = options
  if (row == null) {
    return null
  }
  const skip = skipOption ? [...columnsNotCamelized, ...skipOption] : columnsNotCamelized

  const result: any = {}
  for (const column of Object.keys(row)) {
    if (column === 'props_draft' || omit?.includes(column)) continue
    const value = row[column]
    if (skip.includes(column)) {
      result[column] = value
    } else {
      // only objects: camelize would transform the contents of a string (e.g. a UUID)
      result[Objects.camelize(column)] =
        typeof value === 'object' ? Objects.camelize(value, { skip, sideEffect: true }) : value
    }
  }

  const { props, props_draft: propsDraft } = row
  if (backup || assocPublishedDraft) {
    result.published = !Objects.isEmpty(props)
    result.draft = !Objects.isEmpty(propsDraft)
  }
  if (Object.hasOwn(row, 'props_draft')) {
    setDraftProps({ result, row, draft, backup })
  }
  return result
}

export const transformCallbackCount = (row: any): number => Number(row?.count)
