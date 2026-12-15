DROP TRIGGER IF EXISTS node_set_node_def_id_trigger ON node;

DROP FUNCTION IF EXISTS node_set_node_def_id();

ALTER TABLE node DROP COLUMN IF EXISTS node_def_id;
