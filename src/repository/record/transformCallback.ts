import { Objects, ArenaRecord } from '@openforis/arena-core'

export const dbTransformCallback = (options: { row: any; surveyId: number }): ArenaRecord => {
  const { row, surveyId } = options
  const { validation, ...rest } = row
  return { ...Objects.camelize(rest), surveyId, validation }
}
