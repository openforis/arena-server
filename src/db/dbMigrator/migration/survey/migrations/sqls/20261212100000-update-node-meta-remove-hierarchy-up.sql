-- Remove the ancestor uuids hierarchy (h) from node meta: no longer stored (the app rebuilds it from parent_uuid
-- when reading the nodes), but still in the rows not updated since then, often about half of the row.
-- Note: the updated rows leave dead tuples behind; VACUUM makes their space reusable,
-- VACUUM FULL (or pg_repack) is needed to give it back to the operating system.

UPDATE node
SET meta = meta - 'h'
WHERE meta -> 'h' IS NOT NULL;
