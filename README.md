# WatchTogether 🎬

Watch YouTube videos, direct video links or local files with friends, perfectly in sync.
The host (and anyone the host gives access to) can play, pause, seek and change speed, and it happens for everyone.

**Phase 1 features**

- Rooms with shareable invite links (no sign-up, just a name)
- **YouTube** links (watch, youtu.be, shorts, embed, live)
- **Direct video links**: `.mp4`, `.webm`, `.m3u8` (HLS)
- **Local files**: everyone picks their own copy; nothing is uploaded
- Synced play / pause / seek / ±10s / playback speed, with automatic drift correction
- **Host-granted permissions**: only the host has control at first, and grants *playback* and *changing the video* separately, per person or to everyone. People without access don't see those controls.
- **Link checks**: a video link is tested before the room switches to it, so a bad link shows a clear message and never interrupts what's playing
- **Mobile layout**: touch controls, native share sheet for invites, and a fullscreen fallback for iPhone
- Host tools: make someone else host, remove someone
- Live chat, emoji reactions floating over the video, "Sam paused" activity labels
- Keyboard shortcuts: `Space`/`K` play-pause · `←`/`→` 5s · `M` mute · `F` fullscreen
- Refresh-safe: you keep your place (and host role) if you reload within 20s

## Run it locally

Requires Node.js 20+.

```bash
npm run install:all   # installs root, server and client
npm run dev           # server on :3001, app on http://localhost:5173
```

Open http://localhost:5173, create a room, then open the invite link in **another tab** (each tab counts as a different person) or on another device on your network.

## Project structure

```
watch-together/
├── server/                 Node + Express + Socket.IO (no database)
│   └── src/
│       ├── index.js        socket events, validation, permission checks
│       └── room.js         room state: users, host, permissions, playback, chat
└── client/                 React + Vite + TypeScript + Tailwind
    └── src/
        ├── player/
        │   ├── SyncEngine.ts       keeps the local player matching the room
        │   ├── YouTubePlayer.tsx   YouTube IFrame API adapter
        │   └── HtmlVideoPlayer.tsx <video> adapter (+ hls.js for .m3u8)
        ├── lib/useRoom.ts          socket connection and room state
        ├── lib/clock.ts            server clock offset (NTP-style)
        ├── components/             VideoStage, SourcePicker, Chat, People, Permissions…
        └── pages/                  Home, Room
```

## How sync works

The server never touches video. It only stores a tiny state per room:

```js
{ isPlaying, position, rate, updatedAt /* server time */ }
```

- Every client measures its clock offset to the server, so it can compute where the video **should** be right now: `position + (serverNow - updatedAt) × rate`.
- Every 400 ms the `SyncEngine` compares that with the real player:
  - wrong play/pause state → fix it
  - far off (>0.6 s, or >1 s for YouTube) → seek
  - slightly off (HTML5 only) → nudge the playback rate by a few % until it catches up, which you can't notice
- Users control playback only through **our own controls**, never the player's built-in UI, so remote changes never echo back as new actions.
- New videos are scheduled to start 1.5 s after being chosen, so everyone has time to load.
- The server checks permissions on every action; the UI just mirrors them.
- Each browser tab keeps a secret token. The server derives the public user id from it (a hash), so seeing someone's id doesn't let you pose as them.

## Deploy for free

### Option A: one service (simplest)

The server also serves the built client, so one free web service hosts everything.
On **Render** (or Koyeb, Fly.io, etc.), create a *Web Service* from this folder:

| Setting | Value |
|---|---|
| Build command | `npm run install:all && npm run build` |
| Start command | `npm start` |

That's it: the app and the WebSocket run on the same URL. (Render's free tier sleeps when idle, so the first visit after a while takes ~30–50 s to wake up.)

### Option B: client and server separately

- **Server** → Render, with start command `npm start` in `server/`. Set `CLIENT_ORIGIN=https://your-app.vercel.app`.
- **Client** → Vercel / Netlify / Cloudflare Pages from `client/`. Set `VITE_SERVER_URL=https://your-server.onrender.com`. `client/vercel.json` already handles page routing.

## Known limitations

- Netflix, Prime and other DRM services can't be embedded.
- Some YouTube videos block embedding (the player shows a clear message).
- Direct links must point at an actual video file, and the host site must allow playback from other sites.
- YouTube ads may play for one person and not another; sync catches up once the ad ends.
- Rooms live in memory: restarting the server clears them (links still work and start a fresh room).

## Next (Phase 2/3 ideas)

Wait for everyone to finish buffering, a video queue, streaming a local file from the host over WebRTC, then voice and video calls (WebRTC peer-to-peer for small rooms, LiveKit for bigger ones).
