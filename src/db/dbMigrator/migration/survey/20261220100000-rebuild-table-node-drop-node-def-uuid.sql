-- node_def_uuid replaced by node_def_id (contract phase): the table is rebuilt without node_def_uuid and with
-- node_def_id right after id, so rows get smaller and no dead rows are left (no VACUUM FULL needed).
-- Views depending on the node table (in the survey RDB schema) are dropped: the app recreates them.

DROP TRIGGER IF EXISTS node_set_node_def_id_trigger ON node;
DROP FUNCTION IF EXISTS node_set_node_def_id();

CREATE TABLE
  node_new
(
  id            bigint    NOT NULL GENERATED ALWAYS AS IDENTITY,
  node_def_id   bigint    NOT NULL,
  uuid          uuid      NOT NULL DEFAULT uuid_generate_v4(),
  record_uuid   uuid      NOT NULL,
  parent_uuid   uuid          NULL,
  value         jsonb         NULL DEFAULT '{}'::jsonb,
  meta          jsonb     NOT NULL DEFAULT '{}'::jsonb,
  date_created  TIMESTAMP NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
  date_modified TIMESTAMP NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
);

INSERT INTO node_new (id, node_def_id, uuid, record_uuid, parent_uuid, value, meta, date_created, date_modified)
  OVERRIDING SYSTEM VALUE
SELECT id, node_def_id, uuid, record_uuid, parent_uuid, value, meta, date_created, date_modified
FROM node
ORDER BY id;

SELECT setval(pg_get_serial_sequence('node_new', 'id'), coalesce(max(id), 0) + 1, false) FROM node_new;

DROP TABLE node CASCADE;

ALTER TABLE node_new RENAME TO node;
ALTER SEQUENCE node_new_id_seq RENAME TO node_id_seq;

ALTER TABLE node ADD CONSTRAINT node_pkey PRIMARY KEY (uuid);
ALTER TABLE node ADD CONSTRAINT node_id_unique_idx UNIQUE (id);
ALTER TABLE node
  ADD CONSTRAINT node_record_fk FOREIGN KEY (record_uuid) REFERENCES record (uuid) ON DELETE CASCADE;
ALTER TABLE node
  ADD CONSTRAINT node_parent_fk FOREIGN KEY (parent_uuid) REFERENCES node (uuid) ON DELETE CASCADE;
ALTER TABLE node
  ADD CONSTRAINT node_node_def_id_fk FOREIGN KEY (node_def_id) REFERENCES node_def (id) ON DELETE CASCADE;

CREATE INDEX node_record_idx ON node (record_uuid);
CREATE INDEX node_parent_uuid_idx ON node (parent_uuid);
CREATE INDEX node_node_def_id_idx ON node (node_def_id);
CREATE INDEX node_file_uuid_idx ON node (((value ->> 'fileUuid')::uuid)) WHERE (value ->> 'fileUuid') IS NOT NULL;
CREATE INDEX node_item_uuid_idx ON node (((value ->> 'itemUuid')::uuid)) WHERE (value ->> 'itemUuid') IS NOT NULL;
CREATE INDEX node_taxon_uuid_idx ON node (((value ->> 'taxonUuid')::uuid)) WHERE (value ->> 'taxonUuid') IS NOT NULL;
CREATE INDEX node_vernacular_name_uuid_idx
  ON node (((value ->> 'vernacularNameUuid')::uuid)) WHERE (value ->> 'vernacularNameUuid') IS NOT NULL;

ANALYZE node;
