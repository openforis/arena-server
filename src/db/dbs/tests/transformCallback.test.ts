import { transformCallback } from '../transformCallback'

const uuid = '0a1b2c3d-0000-4000-8000-000000000001'

describe('DBs.transformCallback', () => {
  test('camelizes the column names and the keys of the JSON values, not the values', () => {
    const dateCreated = new Date()
    const row = { parent_uuid: uuid, date_created: dateCreated, meta: { some_key: ['a_b'] }, instance_id: null }

    expect(transformCallback({ row })).toEqual({
      parentUuid: uuid,
      dateCreated,
      meta: { someKey: ['a_b'] },
      instanceId: null,
    })
  })

  test('preserves the keys of props, validation and skipped columns', () => {
    const row = { props: { a_b: 1 }, validation: { c_d: 1 }, some_content: { e_f: 1 } }

    expect(transformCallback({ row, skip: ['some_content'] })).toEqual(row)
  })

  test('returns null without a row', () => {
    expect(transformCallback({ row: null })).toBeNull()
  })

  test.each([
    { draft: true, expected: { props: { name: 'b', key: true } } },
    { draft: false, expected: { props: { name: 'a', key: true } } },
    {
      backup: true,
      expected: { props: { name: 'a', key: true }, propsDraft: { name: 'b' }, published: true, draft: true },
    },
  ])('draft props: $expected', ({ expected, ...options }) => {
    const row = { props: { name: 'a', key: true }, props_draft: { name: 'b' } }

    expect(transformCallback({ ...options, row })).toEqual(expected)
  })

  test('sets published and draft according to the props', () => {
    const row = { props: {}, props_draft: { name: 'a' } }

    expect(transformCallback({ row, assocPublishedDraft: true, draft: true })).toEqual({
      props: { name: 'a' },
      published: false,
      draft: true,
    })
  })

  test('omits columns', () => {
    expect(transformCallback({ row: { id: 1, props_advanced: {} }, omit: ['props_advanced'] })).toEqual({ id: 1 })
  })
})
