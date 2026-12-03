import { db } from './index.js';

export type AccessRole = 'owner' | 'editor' | 'commenter' | 'viewer';
export type ItemAccess = {
  id: string;
  title: string;
  kind: 'document' | 'whiteboard';
  workspace_id: string | null;
  active_generation: number;
  created_by: string;
  role: AccessRole;
};

/** Central access precedence: creator/workspace owner, then item ACL, then workspace membership. */
export async function resolveItemAccess(itemId: string, userId: string): Promise<ItemAccess | null> {
  const result = await db.query(
    `SELECT i.id,i.title,i.kind,i.workspace_id,i.active_generation,i.created_by,
      CASE
        WHEN i.created_by=$2 OR wm.role='owner' THEN 'owner'::access_role
        WHEN acl.user_id IS NOT NULL THEN acl.role
        ELSE wm.role
      END AS role
     FROM items i
     LEFT JOIN workspace_members wm ON wm.workspace_id=i.workspace_id AND wm.user_id=$2
     LEFT JOIN item_acl acl ON acl.item_id=i.id AND acl.user_id=$2
     WHERE i.id=$1 AND i.deleted_at IS NULL
       AND (i.created_by=$2 OR wm.user_id=$2 OR acl.user_id=$2)`,
    [itemId, userId],
  );
  return (result.rows[0] as ItemAccess | undefined) ?? null;
}
