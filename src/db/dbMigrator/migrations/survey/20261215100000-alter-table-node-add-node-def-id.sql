-- node_def_id (bigint, 8 bytes) next to node_def_uuid (uuid, 16 bytes): first step to replace node_def_uuid
-- (expand phase: both columns are kept, so the previous app version still works).

ALTER TABLE node ADD COLUMN node_def_id bigint;

UPDATE node n
SET node_def_id = nd.id
FROM node_def nd
WHERE nd.uuid = n.node_def_uuid;

ALTER TABLE node ALTER COLUMN node_def_id SET NOT NULL;

ALTER TABLE node
  ADD CONSTRAINT node_node_def_id_fk FOREIGN KEY (node_def_id) REFERENCES node_def (id) ON DELETE CASCADE;

CREATE INDEX node_node_def_id_idx ON node (node_def_id);

-- fills node_def_id in the rows inserted with node_def_uuid only (e.g. by the previous app version);
-- node_def is qualified with the survey schema: a trigger runs with the search_path of the session
DO $$
BEGIN
  EXECUTE format(
    'CREATE FUNCTION node_set_node_def_id() RETURNS trigger LANGUAGE plpgsql AS $body$
    BEGIN
      SELECT nd.id INTO NEW.node_def_id FROM %I.node_def nd WHERE nd.uuid = NEW.node_def_uuid;
      RETURN NEW;
    END
    $body$',
    current_schema()
  );
END
$$;

CREATE TRIGGER node_set_node_def_id_trigger
  BEFORE INSERT ON node
  FOR EACH ROW
  WHEN (NEW.node_def_id IS NULL)
  EXECUTE FUNCTION node_set_node_def_id();
