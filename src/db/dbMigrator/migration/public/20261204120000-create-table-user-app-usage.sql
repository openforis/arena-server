-- one row per user, day (UTC) and app (id, version, platform): when and with which app the user signed in,
-- refreshed their session or connected (WebSocket)
CREATE TABLE user_app_usage
(
  user_uuid         uuid        NOT NULL,
  date              DATE        NOT NULL,
  app_id            VARCHAR(64) NOT NULL,
  app_version       VARCHAR(64) NOT NULL,
  platform          VARCHAR(64) NOT NULL,
  logins_count      INTEGER     NOT NULL DEFAULT 0,
  refreshes_count   INTEGER     NOT NULL DEFAULT 0,
  connections_count INTEGER     NOT NULL DEFAULT 0,
  first_seen_at     TIMESTAMP   NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
  last_seen_at      TIMESTAMP   NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
  user_agent        TEXT        NULL,
  CONSTRAINT user_app_usage_pkey PRIMARY KEY (user_uuid, date, app_id, app_version, platform),
  CONSTRAINT user_app_usage_user_fk FOREIGN KEY (user_uuid) REFERENCES "user" (uuid) ON DELETE CASCADE
);

CREATE INDEX user_app_usage_date_idx ON user_app_usage (date);
