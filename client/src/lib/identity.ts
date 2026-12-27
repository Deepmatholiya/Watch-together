const TOKEN_KEY = 'wt:token';
const NAME_KEY = 'wt:name';

function read(key: string, store: 'local' | 'session' = 'local'): string | null {
  try {
    return (store === 'local' ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string, store: 'local' | 'session' = 'local') {
  try {
    (store === 'local' ? localStorage : sessionStorage).setItem(key, value);
  } catch {
    /* storage unavailable (private mode) — fine */
  }
}

let memoryToken: string | null = null;

/**
 * A per-tab secret that proves who you are to the server (never shown to other people).
 * sessionStorage survives a refresh, so you keep your place and host role,
 * while two tabs count as two people — handy for testing on one machine.
 */
export function getUserToken(): string {
  const stored = read(TOKEN_KEY, 'session');
  if (stored) return stored;
  if (!memoryToken) {
    // Not crypto.randomUUID(): that is missing on plain http, e.g. a phone opening the dev server by IP.
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    memoryToken = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  write(TOKEN_KEY, memoryToken, 'session');
  return memoryToken;
}

export const getSavedName = () => read(NAME_KEY) ?? '';
export const saveName = (name: string) => write(NAME_KEY, name);

const ADJECTIVES = ['cozy', 'sunny', 'chill', 'happy', 'lucky', 'cosmic', 'velvet', 'golden', 'misty', 'neon', 'snug', 'breezy', 'jolly', 'mellow', 'starry'];
const NOUNS = ['otter', 'panda', 'fox', 'koala', 'llama', 'owl', 'tiger', 'whale', 'falcon', 'lynx', 'badger', 'dolphin', 'raccoon', 'puffin', 'gecko'];

export function generateRoomId(): string {
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${pick(ADJECTIVES)}-${pick(NOUNS)}-${num}`;
}

/** Accepts a full invite link or a bare room code and returns the code. */
export function parseRoomInput(input: string): string | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  const fromLink = s.match(/\/r\/([a-z0-9-]{3,48})/);
  const code = fromLink ? fromLink[1] : s.replace(/\s+/g, '-');
  return /^[a-z0-9-]{3,48}$/.test(code) ? code : null;
}
