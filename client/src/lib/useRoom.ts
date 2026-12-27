import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { Capability, ChatMessage, Media, MediaInput, PermMode, Playback, PlayerActionType, RoomMeta, Snapshot } from '../types';
import { syncClock } from './clock';
import { getUserToken } from './identity';
import { createSocket } from './socket';
import { toast } from './toast';

export type RoomStatus = 'connecting' | 'joined' | 'reconnecting' | 'error' | 'kicked';

interface State {
  status: RoomStatus;
  error: string | null;
  /** Our public id in this room, given by the server. */
  userId: string;
  meta: RoomMeta | null;
  media: Media | null;
  playback: Playback;
  messages: ChatMessage[];
}

type ActionT =
  | { type: 'status'; status: RoomStatus; error?: string }
  | { type: 'snapshot'; userId: string; snapshot: Snapshot }
  | { type: 'meta'; meta: RoomMeta }
  | { type: 'playback'; playback: Playback }
  | { type: 'media'; media: Media | null; playback: Playback }
  | { type: 'message'; message: ChatMessage };

const initial: State = {
  status: 'connecting',
  error: null,
  userId: '',
  meta: null,
  media: null,
  playback: { isPlaying: false, position: 0, rate: 1, updatedAt: 0, seq: -1 },
  messages: [],
};

function reducer(state: State, a: ActionT): State {
  switch (a.type) {
    case 'status':
      return { ...state, status: a.status, error: a.error ?? null };
    case 'snapshot':
      return { ...state, status: 'joined', error: null, userId: a.userId, ...a.snapshot };
    case 'meta':
      return { ...state, meta: a.meta };
    case 'playback':
      return a.playback.seq < state.playback.seq ? state : { ...state, playback: a.playback };
    case 'media':
      return { ...state, media: a.media, playback: a.playback };
    case 'message':
      return { ...state, messages: [...state.messages.slice(-199), a.message] };
  }
}

export interface Reaction {
  id: number;
  emoji: string;
  x: number;
  name: string;
}
export interface Activity {
  id: number;
  text: string;
}

let fxId = 1;

export function useRoom(roomId: string, name: string) {
  const [state, dispatch] = useReducer(reducer, initial);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [activity, setActivity] = useState<Activity | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const nameRef = useRef(name);
  nameRef.current = name;
  const metaRef = useRef<RoomMeta | null>(null);
  metaRef.current = state.meta;
  const userIdRef = useRef('');
  userIdRef.current = state.userId;

  useEffect(() => {
    const socket = createSocket();
    socketRef.current = socket;
    let alive = true;
    const nameOf = (id: string) => (id === userIdRef.current ? 'You' : (metaRef.current?.users.find((u) => u.id === id)?.name ?? 'Someone'));

    const join = async () => {
      await syncClock(socket);
      if (!alive) return;
      try {
        const res = await socket.timeout(8000).emitWithAck('room:join', { roomId, token: getUserToken(), name: nameRef.current });
        if (!alive) return;
        if (res?.ok) dispatch({ type: 'snapshot', userId: res.you, snapshot: res.snapshot });
        else dispatch({ type: 'status', status: 'error', error: res?.error ?? 'Could not join the room.' });
      } catch {
        if (alive) dispatch({ type: 'status', status: 'error', error: 'The server did not respond. Is it running?' });
      }
    };

    socket.on('connect', join);
    socket.on('disconnect', () => alive && dispatch({ type: 'status', status: 'reconnecting' }));
    socket.on('connect_error', () => alive && dispatch({ type: 'status', status: 'reconnecting' }));
    socket.on('room:meta', (meta: RoomMeta) => dispatch({ type: 'meta', meta }));
    socket.on('player:state', (p: { playback: Playback; by: string; action: PlayerActionType }) => {
      dispatch({ type: 'playback', playback: p.playback });
      const verb = { play: 'pressed play', pause: 'paused', seek: 'skipped', rate: `set speed to ${p.playback.rate}×` }[p.action];
      setActivity({ id: fxId++, text: `${nameOf(p.by)} ${verb}` });
    });
    socket.on('media:changed', (p: { media: Media; playback: Playback; by: string }) => {
      dispatch({ type: 'media', media: p.media, playback: p.playback });
    });
    socket.on('chat:message', (message: ChatMessage) => dispatch({ type: 'message', message }));
    socket.on('reaction', (p: { emoji: string; userId: string }) => {
      const r: Reaction = { id: fxId++, emoji: p.emoji, x: 10 + Math.random() * 80, name: nameOf(p.userId) };
      setReactions((list) => [...list.slice(-30), r]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), 3200);
    });
    socket.on('toast', (t: { type: 'info' | 'error'; text: string }) => toast(t.text, t.type));
    socket.on('room:kicked', () => {
      dispatch({ type: 'status', status: 'kicked' });
      socket.disconnect();
    });

    // Re-measure clock offset now and then; clocks drift and networks change.
    const clockTimer = setInterval(() => socket.connected && syncClock(socket, 3), 30_000);

    return () => {
      alive = false;
      clearInterval(clockTimer);
      socket.emit('room:leave');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId]);

  useEffect(() => {
    if (!activity) return;
    const t = setTimeout(() => setActivity(null), 2500);
    return () => clearTimeout(t);
  }, [activity]);

  const emit = useCallback((event: string, payload?: unknown) => {
    socketRef.current?.emit(event, payload);
  }, []);

  const actions = {
    play: (position: number) => emit('player:action', { type: 'play', position }),
    pause: (position: number) => emit('player:action', { type: 'pause', position }),
    seek: (position: number) => emit('player:action', { type: 'seek', position }),
    rate: (rate: number) => emit('player:action', { type: 'rate', rate }),
    /** Resolves to an error message, or null when the room accepted the video. */
    setMedia: async (media: MediaInput): Promise<string | null> => {
      const socket = socketRef.current;
      if (!socket?.connected) return 'You are offline right now. Try again once you are reconnected.';
      try {
        const res = await socket.timeout(10_000).emitWithAck('media:set', media);
        return res?.ok ? null : (res?.error ?? 'Something went wrong. Please try again.');
      } catch {
        return 'The server took too long to answer. Please try again.';
      }
    },
    sendChat: (text: string) => emit('chat:send', { text }),
    react: (emoji: string) => emit('reaction', { emoji }),
    rename: (newName: string) => emit('user:rename', { name: newName }),
    setPermMode: (cap: Capability, mode: PermMode) => emit('perm:mode', { cap, mode }),
    setGrant: (targetId: string, cap: Capability, value: boolean) => emit('perm:grant', { userId: targetId, cap, value }),
    transferHost: (targetId: string) => emit('host:transfer', { userId: targetId }),
    kick: (targetId: string) => emit('user:kick', { userId: targetId }),
  };

  return { ...state, reactions, activity, actions };
}

export type RoomActions = ReturnType<typeof useRoom>['actions'];
