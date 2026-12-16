import type { MovableAggregate } from "@server/groups/movable.ts"

/**
 * Import records in "move all of a group's data": every import of the source moves to the target,
 * whatever its status. The record is the group's history, and the undo of a saved import runs in
 * the group of the rows it saved, so it needs the record there. `import_records` points at
 * `imports.id` only and follows without a write.
 */
export const importMovable: MovableAggregate = {
  kind: "imports",
  moveAll: async (transaction, context) =>
    (await transaction`
      UPDATE imports SET group_id = ${context.toGroupId} WHERE group_id = ${context.fromGroupId}
    `).count,
}
