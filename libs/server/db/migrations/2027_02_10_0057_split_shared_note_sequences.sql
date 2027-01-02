-- At most 25 live notes of a group share a change sequence, as every write now keeps it, so a page of
-- changes, which never splits one, stays small. Notes of a sequence with more take new ones after the
-- group's current one, 25 each, in their old order. A second run finds none.
WITH crowded AS (
  SELECT group_id, change_sequence FROM notes
  WHERE deleted_at IS NULL
  GROUP BY group_id, change_sequence
  HAVING count(*) > 25
), batched AS (
  SELECT notes.id, notes.group_id,
    (row_number() OVER (
      PARTITION BY notes.group_id ORDER BY notes.change_sequence, notes.id
    ) - 1) / 25 AS batch
  FROM notes
  INNER JOIN crowded USING (group_id, change_sequence)
  WHERE notes.deleted_at IS NULL
), raised AS (
  UPDATE groups SET next_change_sequence = groups.next_change_sequence + taken.batches
  FROM (SELECT group_id, max(batch) + 1 AS batches FROM batched GROUP BY group_id) AS taken
  WHERE groups.id = taken.group_id
  RETURNING groups.id, groups.next_change_sequence - taken.batches AS first
)
UPDATE notes SET change_sequence = raised.first + batched.batch
FROM batched
INNER JOIN raised ON raised.id = batched.group_id
WHERE notes.id = batched.id;
