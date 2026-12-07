import { Column, ColumnType } from '../../column'
import { TableSchemaPublic } from './tableSchemaPublic'

export class TableJobWorker extends TableSchemaPublic {
  readonly instanceId: Column = new Column(this, 'instance_id', ColumnType.varchar)
  readonly concurrency: Column = new Column(this, 'concurrency', ColumnType.integer)
  readonly runningJobs: Column = new Column(this, 'running_jobs', ColumnType.integer)
  readonly dateCreated: Column = new Column(this, 'date_created', ColumnType.timeStamp)
  readonly dateHeartbeat: Column = new Column(this, 'date_heartbeat', ColumnType.timeStamp)

  constructor() {
    super('job_worker')
  }

  get columns() {
    return [this.instanceId, this.concurrency, this.runningJobs, this.dateCreated, this.dateHeartbeat]
  }
}
