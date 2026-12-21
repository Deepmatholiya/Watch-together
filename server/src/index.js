import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { RoomStore, CAPABILITIES, PERM_MODES, currentPosition } from './room.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV = process.argv.includes('--dev');
// In dev we always use 3001 (the Vite proxy points there). Hosts like Render set PORT in production.
const PORT = DEV ? 3001 : Number(process.env.PORT) || 3001;
// Comma-separated list of allowed client origins. Unset = allow any origin (fine for dev / same-origin deploys).
const ORIGINS = process.env.CLIENT_ORIGIN
  ? process.env.CLIENT_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : true;

const LEAVE_GRACE_MS = 20_000; // keep a user (and host role) this long after they drop, so refreshes don't lose it
const EMPTY_ROOM_TTL_MS = 10 * 60_000;
const SCHEDULED_START_MS = 1_500; // new videos start this long after being set, so everyone has time to load
const REACTIONS = ['❤️', '😂', '😮', '👏', '🔥', '😢'];

const store = new RoomStore();
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGINS } });

app.get('/health', (_req, res) => res.json({ ok: true, rooms: store.count() }));

// If the client has been built, serve it too, so one free service can host everything.
const clientDist = path.resolve(__dirname, '../../client/dist');
if (!DEV && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// ---------- validation helpers ----------
const ROOM_ID_RE = /^[a-z0-9-]{3,48}$/;
const cleanName = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 24) : '');
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

function sanitizeMedia(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.type === 'youtube' && typeof m.videoId === 'string' && /^[\w-]{11}$/.test(m.videoId)) {
    return {
      type: 'youtube',
      videoId: m.videoId,
      url: `https://www.youtube.com/watch?v=${m.videoId}`,
      thumbnail: `https://i.ytimg.com/vi/${m.videoId}/hqdefault.jpg`,
    };
  }
  if (m.type === 'url' && typeof m.url === 'string' && m.url.length < 2048) {
    try {
      const u = new URL(m.url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      const file = decodeURIComponent(u.pathname.split('/').pop() || '') || u.hostname;
      return { type: 'url', url: u.toString(), title: file.slice(0, 120) };
    } catch {
      return null;
    }
  }
  if (m.type === 'file' && typeof m.name === 'string' && isFiniteNum(m.size)) {
    const name = m.name.slice(0, 200);
    return { type: 'file', name, size: Math.max(0, Math.floor(m.size)), title: name };
  }
  return null;
}

async function fetchYouTubeTitle(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.title === 'string' ? data.title.slice(0, 200) : null;
  } catch {
    return null;
  }
}

// ---------- socket handlers ----------
io.on('connection', (socket) => {
  /** @type {import('./room.js').Room | null} */
  let room = null;
  let userId = null;
  let lastChatAt = [];
  let lastReactionAt = 0;

  const toast = (text, type = 'error') => socket.emit('toast', { type, text });
  const broadcastMeta = () => room && io.to(room.id).emit('room:meta', room.meta());
  const say = (text) => room && io.to(room.id).emit('chat:message', room.system(text));
  const nameOf = (id) => room?.users.get(id)?.name ?? 'Someone';
  const requireHost = () => {
    if (!room || room.hostId !== userId) {
      toast('Only the host can do that.');
      return false;
    }
    return true;
  };

  socket.on('time:ping', (cb) => typeof cb === 'function' && cb(Date.now()));

  socket.on('room:join', (payload, cb) => {
    if (typeof cb !== 'function') return;
    const roomId = String(payload?.roomId ?? '').toLowerCase();
    const uid = typeof payload?.userId === 'string' ? payload.userId.slice(0, 64) : '';
    const name = cleanName(payload?.name);
    if (!ROOM_ID_RE.test(roomId)) return cb({ ok: false, error: 'That room code is not valid.' });
    if (!uid) return cb({ ok: false, error: 'Missing user id.' });
    if (!name) return cb({ ok: false, error: 'Please enter a name.' });

    if (room) leaveCurrent(); // switching rooms on the same socket
    const target = store.getOrCreate(roomId);
    if (target.banned.has(uid)) return cb({ ok: false, error: 'You were removed from this room by the host.' });

    room = target;
    userId = uid;
    const { isNew } = room.connect(uid, name, socket.id);
    socket.join(room.id);
    cb({ ok: true, snapshot: room.snapshot(), serverTime: Date.now() });
    if (isNew) say(`${name} joined the room`);
    broadcastMeta();
  });

  socket.on('player:action', (a) => {
    if (!room || !a || typeof a !== 'object') return;
    if (!room.media) return;
    if (!room.can(userId, 'playback')) return toast("You don't have permission to control playback.");
    const pb = room.playback;
    const now = Date.now();
    const current = currentPosition(pb, now);
    const pos = isFiniteNum(a.position) ? Math.max(0, a.position) : current;

    switch (a.type) {
      case 'play':
        pb.isPlaying = true;
        pb.position = pos;
        break;
      case 'pause':
        pb.isPlaying = false;
        pb.position = pos;
        break;
      case 'seek':
        pb.position = pos;
        break;
      case 'rate':
        if (!isFiniteNum(a.rate)) return;
        pb.position = current;
        pb.rate = Math.min(2, Math.max(0.25, a.rate));
        break;
      default:
        return;
    }
    pb.updatedAt = now;
    pb.seq += 1;
    io.to(room.id).emit('player:state', { playback: { ...pb }, by: userId, action: a.type });
  });

  socket.on('media:set', async (m) => {
    if (!room) return;
    if (!room.can(userId, 'media')) return toast("You don't have permission to change the video.");
    const media = sanitizeMedia(m);
    if (!media) return toast("That video source isn't supported.");
    media.setBy = nameOf(userId);
    media.setAt = Date.now();

    const r = room;
    r.media = media;
    // Local files start paused (everyone has to pick their copy first). Links start shortly after loading.
    const autoStart = media.type !== 'file';
    r.playback = {
      isPlaying: autoStart,
      position: 0,
      rate: 1,
      updatedAt: Date.now() + (autoStart ? SCHEDULED_START_MS : 0),
      seq: r.playback.seq + 1,
    };
    io.to(r.id).emit('media:changed', { media, playback: { ...r.playback }, by: userId });
    const label = media.type === 'youtube' ? 'a YouTube video' : media.type === 'file' ? `the local file "${media.name}"` : 'a video link';
    say(`${media.setBy} started ${label}`);

    if (media.type === 'youtube') {
      const title = await fetchYouTubeTitle(media.videoId);
      if (title && r.media === media) {
        media.title = title;
        io.to(r.id).emit('media:meta', { setAt: media.setAt, title });
      }
    }
  });

  socket.on('chat:send', (p) => {
    if (!room) return;
    const text = typeof p?.text === 'string' ? p.text.trim().slice(0, 500) : '';
    if (!text) return;
    const now = Date.now();
    lastChatAt = lastChatAt.filter((t) => now - t < 5000);
    if (lastChatAt.length >= 6) return toast('Slow down a little 🙂');
    lastChatAt.push(now);
    const u = room.users.get(userId);
    const msg = room.addMessage({ kind: 'user', userId, name: u?.name, color: u?.color, text });
    io.to(room.id).emit('chat:message', msg);
  });

  socket.on('reaction', (p) => {
    if (!room || !REACTIONS.includes(p?.emoji)) return;
    const now = Date.now();
    if (now - lastReactionAt < 250) return;
    lastReactionAt = now;
    io.to(room.id).emit('reaction', { emoji: p.emoji, userId });
  });

  socket.on('user:rename', (p) => {
    if (!room) return;
    const name = cleanName(p?.name);
    const u = room.users.get(userId);
    if (!name || !u || u.name === name) return;
    const old = u.name;
    u.name = name;
    say(`${old} is now ${name}`);
    broadcastMeta();
  });

  socket.on('perm:mode', (p) => {
    if (!requireHost()) return;
    if (!CAPABILITIES.includes(p?.cap) || !PERM_MODES.includes(p?.mode)) return;
    if (room.permissions[p.cap] === p.mode) return;
    room.permissions[p.cap] = p.mode;
    const what = p.cap === 'playback' ? 'play, pause and seek' : 'change the video';
    const who = { everyone: 'everyone', host: 'only the host', custom: 'selected people' }[p.mode];
    say(`${nameOf(userId)} set who can ${what}: ${who}`);
    broadcastMeta();
  });

  socket.on('perm:grant', (p) => {
    if (!requireHost()) return;
    const target = room.users.get(p?.userId);
    if (!target || !CAPABILITIES.includes(p?.cap)) return;
    target.grants[p.cap] = Boolean(p.value);
    broadcastMeta();
  });

  socket.on('host:transfer', (p) => {
    if (!requireHost()) return;
    if (!room.users.has(p?.userId) || p.userId === userId) return;
    room.hostId = p.userId;
    say(`${nameOf(p.userId)} is now the host`);
    broadcastMeta();
  });

  socket.on('user:kick', (p) => {
    if (!requireHost()) return;
    const target = room.users.get(p?.userId);
    if (!target || target.id === userId) return;
    room.banned.add(target.id);
    for (const sid of target.sockets) {
      const s = io.sockets.sockets.get(sid);
      s?.emit('room:kicked');
      s?.leave(room.id);
    }
    room.remove(target.id);
    say(`${target.name} was removed by the host`);
    broadcastMeta();
  });

  socket.on('room:leave', () => leaveCurrent(true));
  socket.on('disconnect', () => leaveCurrent(false));

  function leaveCurrent(immediate) {
    if (!room || !userId) return;
    const r = room;
    const uid = userId;
    room = null;
    socket.leave(r.id);
    if (!r.users.has(uid)) return;
    const gone = r.disconnect(uid, socket.id);
    if (!gone) return;

    const finalize = () => {
      const u = r.users.get(uid);
      if (!u || u.sockets.size > 0) return;
      const wasHost = r.hostId === uid;
      r.remove(uid);
      if (r.isEmpty()) {
        r.deleteTimer = setTimeout(() => store.delete(r.id), EMPTY_ROOM_TTL_MS);
        return;
      }
      io.to(r.id).emit('chat:message', r.system(`${u.name} left the room`));
      if (wasHost && r.hostId) io.to(r.id).emit('chat:message', r.system(`${r.users.get(r.hostId).name} is now the host`));
      io.to(r.id).emit('room:meta', r.meta());
    };

    if (immediate) finalize();
    else {
      io.to(r.id).emit('room:meta', r.meta()); // show them as offline meanwhile
      r.leaveTimers.set(uid, setTimeout(finalize, LEAVE_GRACE_MS));
    }
  }
});

server.listen(PORT, () => {
  console.log(`WatchTogether server listening on http://localhost:${PORT}`);
});
