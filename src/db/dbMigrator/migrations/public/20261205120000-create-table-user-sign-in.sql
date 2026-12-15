-- one row per sign-in, so users can check the sign-ins to their account; deleted after a retention period
CREATE TABLE user_sign_in
(
  id            BIGSERIAL    NOT NULL,
  user_uuid     uuid         NOT NULL,
  date_created  TIMESTAMP    NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
  -- external auth provider id; NULL: email and password
  auth_provider VARCHAR(64)  NULL,
  app_info      jsonb        NULL,
  ip_address    VARCHAR(64)  NULL,
  -- ISO 3166-1 alpha-2 code of the country of the IP address (DB-IP)
  country       VARCHAR(2)   NULL,
  user_agent    TEXT         NULL,
  CONSTRAINT user_sign_in_pkey PRIMARY KEY (id),
  CONSTRAINT user_sign_in_user_fk FOREIGN KEY (user_uuid) REFERENCES "user" (uuid) ON DELETE CASCADE
);

CREATE INDEX user_sign_in_user_date_idx ON user_sign_in (user_uuid, date_created DESC);
CREATE INDEX user_sign_in_date_idx ON user_sign_in (date_created);

-- app (id, version, platform) of the client connected with the socket
ALTER TABLE connected_socket ADD COLUMN app_info jsonb NULL;
