-- params of the job, to run it in another process (job worker)
ALTER TABLE job
    ADD COLUMN params jsonb NULL;

-- the queue: next pending job, running jobs by user and survey
CREATE INDEX IF NOT EXISTS job_active_status_date_created_idx
    ON job (status, date_created)
    WHERE status IN ('pending', 'running');

-- job worker processes alive (heartbeat)
CREATE TABLE
  job_worker
(
  instance_id    VARCHAR   NOT NULL PRIMARY KEY,
  concurrency    INTEGER   NOT NULL,
  running_jobs   INTEGER   NOT NULL DEFAULT 0,
  date_created   TIMESTAMP NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
  date_heartbeat TIMESTAMP NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
);
