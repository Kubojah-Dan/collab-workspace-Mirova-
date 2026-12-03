export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';
export type ItemKind = 'document' | 'whiteboard';
export const canEdit = (role: Role) => role === 'owner' || role === 'editor';
export const roomName = (itemId: string, generation: number) =>
  `item:${itemId}:g:${generation}`;
