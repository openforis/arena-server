import { NodeDefRowTransformOptions, rowTransformCallback } from '../read'

const applicable = [{ expression: 'a > 1' }]
const applicableDraft = [{ expression: 'a > 2' }]
const validations = { required: true }

const createRow = () => ({
  uuid: 'node-def-uuid',
  props: { name: 'a' },
  props_draft: { name: 'b' },
  props_advanced: { applicable, validations },
  props_advanced_draft: { applicable: applicableDraft } as any,
})

const transform = (options: NodeDefRowTransformOptions, row: any = createRow()) => rowTransformCallback(options)(row)

const base = { uuid: 'node-def-uuid', published: true, draft: true }
const draftFlags = { draftAdvanced: true, draftAdvancedApplicable: true }

describe('NodeDefRepository.rowTransformCallback', () => {
  test('leaves out the advanced props when not requested', () => {
    expect(transform({ draft: true })).toEqual({ ...base, props: { name: 'b' } })
  })

  test('draft: merges the draft advanced props and flags the changed ones', () => {
    expect(transform({ draft: true, advanced: true })).toEqual({
      ...base,
      ...draftFlags,
      props: { name: 'b' },
      propsAdvanced: { applicable: applicableDraft, validations },
    })
  })

  test('published: ignores the draft advanced props, but flags the changed ones', () => {
    expect(transform({ draft: false, advanced: true })).toEqual({
      ...base,
      ...draftFlags,
      props: { name: 'a' },
      propsAdvanced: { applicable, validations },
    })
  })

  test('backup: keeps published and draft props separate', () => {
    expect(transform({ draft: true, backup: true })).toEqual({
      ...base,
      ...draftFlags,
      props: { name: 'a' },
      propsDraft: { name: 'b' },
      propsAdvanced: { applicable, validations },
      propsAdvancedDraft: { applicable: applicableDraft },
    })
  })

  test('no draft advanced props: no flags', () => {
    expect(transform({ draft: true, backup: true }, { ...createRow(), props_advanced_draft: {} })).toEqual({
      ...base,
      props: { name: 'a' },
      propsDraft: { name: 'b' },
      propsAdvanced: { applicable, validations },
    })
  })
})
