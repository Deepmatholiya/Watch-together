import type { Media, Playback } from '../types';

const YT_ID = /^[\w-]{11}$/;

/** Extracts a YouTube video id from a link (watch, youtu.be, shorts, embed, live) or a bare id. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (YT_ID.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      return YT_ID.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && YT_ID.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* not a URL */
  }
  return null;
}

export function isHttpUrl(input: string): boolean {
  try {
    const u = new URL(input.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const isHlsUrl = (url: string) => /\.m3u8($|[?#])/i.test(url);

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatBytes(n: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

/** Stable identity for "which video is loaded", used to reset players. */
export function mediaKey(m: Media | null): string {
  if (!m) return 'none';
  if (m.type === 'youtube') return `yt:${m.videoId}:${m.setAt ?? 0}`;
  if (m.type === 'url') return `url:${m.url}:${m.setAt ?? 0}`;
  return `file:${m.name}:${m.size}:${m.setAt ?? 0}`;
}

export function mediaTitle(m: Media | null): string {
  if (!m) return 'Nothing playing';
  if (m.title) return m.title;
  if (m.type === 'youtube') return 'YouTube video';
  if (m.type === 'file') return m.name;
  return m.url;
}

/**
 * Where playback should be at server time `now`.
 * Handles scheduled starts (updatedAt in the future) and the end of the video.
 */
export function expectedState(pb: Playback, now: number, duration: number): { position: number; playing: boolean } {
  let position = pb.position;
  let playing = pb.isPlaying;
  if (playing) {
    const elapsed = (now - pb.updatedAt) / 1000;
    if (elapsed < 0) playing = false; // waiting for the scheduled start
    else position = pb.position + elapsed * pb.rate;
  }
  if (duration > 0 && position >= duration - 0.25) {
    position = duration;
    playing = false;
  }
  return { position: Math.max(0, position), playing };
}
