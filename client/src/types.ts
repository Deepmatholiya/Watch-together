export type Capability = 'playback' | 'media';
export type PermMode = 'everyone' | 'host' | 'custom';

export interface User {
  id: string;
  name: string;
  color: string;
  online: boolean;
  joinedAt: number;
  grants: Record<Capability, boolean>;
}

export interface RoomMeta {
  id: string;
  hostId: string | null;
  users: User[];
  permissions: Record<Capability, PermMode>;
}

interface MediaBase {
  title?: string;
  setBy?: string;
  setAt?: number;
}

export type Media =
  | (MediaBase & { type: 'youtube'; videoId: string; url: string; thumbnail?: string })
  | (MediaBase & { type: 'url'; url: string })
  | (MediaBase & { type: 'file'; name: string; size: number });

/** What the client sends when choosing a video (the server fills in the rest). */
export type MediaInput =
  | { type: 'youtube'; videoId: string }
  | { type: 'url'; url: string }
  | { type: 'file'; name: string; size: number };

export interface Playback {
  isPlaying: boolean;
  /** Position in seconds at `updatedAt`. */
  position: number;
  rate: number;
  /** Server time (ms) when this state took effect. May be slightly in the future for scheduled starts. */
  updatedAt: number;
  seq: number;
}

export interface ChatMessage {
  id: string;
  kind: 'user' | 'system';
  userId?: string;
  name?: string;
  color?: string;
  text: string;
  ts: number;
}

export interface Snapshot {
  meta: RoomMeta;
  media: Media | null;
  playback: Playback;
  messages: ChatMessage[];
}

export type PlayerActionType = 'play' | 'pause' | 'seek' | 'rate';
