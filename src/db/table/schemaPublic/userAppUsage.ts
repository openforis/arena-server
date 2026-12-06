import { Column, ColumnType } from '../../column'
import { TableSchemaPublic } from './tableSchemaPublic'

export class TableUserAppUsage extends TableSchemaPublic {
  readonly userUuid: Column = new Column(this, 'user_uuid', ColumnType.uuid)
  readonly date: Column = new Column(this, 'date', ColumnType.date)
  readonly appId: Column = new Column(this, 'app_id', ColumnType.varchar)
  readonly appVersion: Column = new Column(this, 'app_version', ColumnType.varchar)
  readonly platform: Column = new Column(this, 'platform', ColumnType.varchar)
  readonly loginsCount: Column = new Column(this, 'logins_count', ColumnType.integer)
  readonly refreshesCount: Column = new Column(this, 'refreshes_count', ColumnType.integer)
  readonly connectionsCount: Column = new Column(this, 'connections_count', ColumnType.integer)
  readonly firstSeenAt: Column = new Column(this, 'first_seen_at', ColumnType.timeStamp)
  readonly lastSeenAt: Column = new Column(this, 'last_seen_at', ColumnType.timeStamp)
  readonly country: Column = new Column(this, 'country', ColumnType.varchar)
  readonly userAgent: Column = new Column(this, 'user_agent', ColumnType.varchar)

  constructor() {
    super('user_app_usage')
  }

  get columns() {
    return [
      this.userUuid,
      this.date,
      this.appId,
      this.appVersion,
      this.platform,
      this.loginsCount,
      this.refreshesCount,
      this.connectionsCount,
      this.firstSeenAt,
      this.lastSeenAt,
      this.country,
      this.userAgent,
    ]
  }
}
