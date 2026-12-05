import { Column, ColumnType } from '../../column'
import { TableSchemaPublic } from './tableSchemaPublic'

export class TableUserSignIn extends TableSchemaPublic {
  readonly id: Column = new Column(this, 'id', ColumnType.bigint)
  readonly userUuid: Column = new Column(this, 'user_uuid', ColumnType.uuid)
  readonly dateCreated: Column = new Column(this, 'date_created', ColumnType.timeStamp)
  readonly authProvider: Column = new Column(this, 'auth_provider', ColumnType.varchar)
  readonly appInfo: Column = new Column(this, 'app_info', ColumnType.jsonb)
  readonly ipAddress: Column = new Column(this, 'ip_address', ColumnType.varchar)
  readonly country: Column = new Column(this, 'country', ColumnType.varchar)
  readonly userAgent: Column = new Column(this, 'user_agent', ColumnType.varchar)

  constructor() {
    super('user_sign_in')
  }

  get columns() {
    return [
      this.id,
      this.userUuid,
      this.dateCreated,
      this.authProvider,
      this.appInfo,
      this.ipAddress,
      this.country,
      this.userAgent,
    ]
  }
}
