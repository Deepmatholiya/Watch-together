import type { Capability, RoomMeta } from '../types';

/** Mirrors the server's rule; the server is still the one that enforces it. */
export function can(meta: RoomMeta | null, userId: string, cap: Capability): boolean {
  if (!meta) return false;
  const user = meta.users.find((u) => u.id === userId);
  if (!user) return false;
  if (meta.hostId === userId) return true;
  const mode = meta.permissions[cap];
  if (mode === 'everyone') return true;
  if (mode === 'custom') return Boolean(user.grants[cap]);
  return false;
}

export const MODE_LABEL = {
  everyone: 'Everyone',
  host: 'Host only',
  custom: 'Selected people',
} as const;
