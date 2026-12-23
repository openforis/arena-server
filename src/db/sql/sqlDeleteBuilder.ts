import { Objects } from '@openforis/arena-core'
import { SqlBuilder } from './sqlBuilder'
import type { Table } from '../table'
import type { Column } from '../column'

interface ValuesByColumn {
  [key: string]: any
}

export class SqlDeleteBuilder extends SqlBuilder {
  private _table: Table | null = null
  private _whereRaw: string | null = null
  private _whereValues: ValuesByColumn = {}
  private readonly _returning: Column[] = []

  deleteFrom(table: Table): this {
    this._table = table
    return this
  }

  whereRaw(condition: string): this {
    if (Objects.isNotEmpty(this._whereValues)) {
      throw new Error(`Where clause has already been set with values`)
    }
    this._whereRaw = condition
    return this
  }

  where(values: ValuesByColumn): this {
    if (this._whereRaw) {
      throw new Error(`Where clause has already been set as a raw condition`)
    }
    this._whereValues = values
    return this
  }

  returning(...fields: Array<Column>): this {
    this._returning.push(...fields)
    return this
  }

  build(): string {
    if (Objects.isEmpty(this._table) || (Objects.isEmpty(this._whereValues) && Objects.isEmpty(this._whereRaw)))
      throw new Error(`missingParams, ${this._table}, ${JSON.stringify(this._whereValues)}`)

    const whereCondition =
      this._whereRaw ??
      Object.keys(this._whereValues)
        .map((columnName) => `${columnName} = $/${columnName}/`)
        .join(' AND ')

    let sql = `DELETE FROM ${this._table} WHERE ${whereCondition}`
    if (Objects.isNotEmpty(this._returning)) {
      const returningFields = this._returning.map((col) => col.columnName).join(', ')
      sql += ` RETURNING ${returningFields}`
    }
    return sql
  }
}
