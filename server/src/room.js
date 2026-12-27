import { randomUUID } from 'node:crypto';

export const CAPABILITIES = ['playback', 'media'];
export const PERM_MODES = ['everyone', 'host', 'custom'];

const MAX_MESSAGES = 100;
const COLORS = [
  '#f472b6', '#a78bfa', '#60a5fa', '#34d399', '#fbbf24',
  '#f87171', '#22d3ee', '#fb923c', '#c084fc', '#4ade80',
];

/** Where the video should be right now, according to the room's playback state. */
export function currentPosition(pb, now = Date.now()) {
  if (!pb.isPlaying) return pb.position;
  const elapsed = (now - pb.updatedAt) / 1000;
  if (elapsed < 0) return pb.position; // scheduled start hasn't happened yet
  return Math.max(0, pb.position + elapsed * pb.rate);
}

export class Room {
  constructor(id) {
    this.id = id;
    this.createdAt = Date.now();
    this.hostId = null;
    /** @type {Map<string, {id:string,name:string,color:string,sockets:Set<string>,joinedAt:number,grants:{playback:boolean,media:boolean}}>} */
    this.users = new Map();
    // Nobody but the host has control until the host grants it (or opens it up to everyone).
    this.permissions = { playback: 'custom', media: 'custom' };
    this.media = null;
    this.playback = { isPlaying: false, position: 0, rate: 1, updatedAt: Date.now(), seq: 0 };
    this.messages = [];
    this.banned = new Set();
    this.leaveTimers = new Map();
    this.deleteTimer = null;
    this.colorIndex = 0;
  }

  /** Adds a socket for a user. Returns { user, isNew }. */
  connect(userId, name, socketId) {
    clearTimeout(this.leaveTimers.get(userId));
    this.leaveTimers.delete(userId);
    clearTimeout(this.deleteTimer);
    this.deleteTimer = null;

    let user = this.users.get(userId);
    const isNew = !user;
    if (!user) {
      user = {
        id: userId,
        name,
        color: COLORS[this.colorIndex++ % COLORS.length],
        sockets: new Set(),
        joinedAt: Date.now(),
        grants: { playback: false, media: false },
      };
      this.users.set(userId, user);
    } else {
      user.name = name;
    }
    user.sockets.add(socketId);
    if (!this.hostId || !this.users.has(this.hostId)) this.hostId = userId;
    return { user, isNew };
  }

  /** Removes a socket. Returns true if the user has no sockets left. */
  disconnect(userId, socketId) {
    const user = this.users.get(userId);
    if (!user) return false;
    user.sockets.delete(socketId);
    return user.sockets.size === 0;
  }

  /** Fully removes a user and picks a new host if needed. Returns the removed user. */
  remove(userId) {
    const user = this.users.get(userId);
    if (!user) return null;
    this.users.delete(userId);
    clearTimeout(this.leaveTimers.get(userId));
    this.leaveTimers.delete(userId);
    if (this.hostId === userId) this.hostId = this.pickNextHost();
    return user;
  }

  pickNextHost() {
    const candidates = [...this.users.values()].sort((a, b) => {
      const onlineDiff = Number(b.sockets.size > 0) - Number(a.sockets.size > 0);
      return onlineDiff || a.joinedAt - b.joinedAt;
    });
    return candidates[0]?.id ?? null;
  }

  isEmpty() {
    return this.users.size === 0;
  }

  can(userId, capability) {
    if (!this.users.has(userId)) return false;
    if (userId === this.hostId) return true;
    const mode = this.permissions[capability];
    if (mode === 'everyone') return true;
    if (mode === 'custom') return Boolean(this.users.get(userId).grants[capability]);
    return false;
  }

  addMessage(msg) {
    const full = { id: randomUUID(), ts: Date.now(), ...msg };
    this.messages.push(full);
    if (this.messages.length > MAX_MESSAGES) this.messages.shift();
    return full;
  }

  system(text) {
    return this.addMessage({ kind: 'system', text });
  }

  publicUser(u) {
    return {
      id: u.id,
      name: u.name,
      color: u.color,
      online: u.sockets.size > 0,
      joinedAt: u.joinedAt,
      grants: { ...u.grants },
    };
  }

  meta() {
    return {
      id: this.id,
      hostId: this.hostId,
      permissions: { ...this.permissions },
      users: [...this.users.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((u) => this.publicUser(u)),
    };
  }

  snapshot() {
    return {
      meta: this.meta(),
      media: this.media,
      playback: { ...this.playback },
      messages: this.messages,
    };
  }
}

export class RoomStore {
  constructor() {
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
  }

  getOrCreate(id) {
    let room = this.rooms.get(id);
    if (!room) {
      room = new Room(id);
      this.rooms.set(id, room);
    }
    return room;
  }

  get(id) {
    return this.rooms.get(id);
  }

  delete(id) {
    this.rooms.delete(id);
  }

  count() {
    return this.rooms.size;
  }
}
