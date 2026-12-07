DROP TABLE IF EXISTS job_worker;

DROP INDEX IF EXISTS job_active_status_date_created_idx;

ALTER TABLE job
    DROP COLUMN IF EXISTS params;
