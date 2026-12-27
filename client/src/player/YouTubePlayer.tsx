import { useEffect, useRef } from 'react';
import type { PlayerAdapter } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<any> | null = null;

function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error('YouTube API failed to load'));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

const YT_ERRORS: Record<number, string> = {
  2: 'That YouTube link looks invalid.',
  5: "This video can't be played in an embedded player.",
  100: 'This YouTube video was removed or is private.',
  101: "The owner of this video doesn't allow it to be played on other websites.",
  150: "The owner of this video doesn't allow it to be played on other websites.",
};

/**
 * `isAlive` guards every command: when the room switches video, the sync engine can still hold this
 * adapter for a moment after the player is destroyed, and YouTube's API throws if you call it then.
 */
function makeAdapter(p: any, isAlive: () => boolean): PlayerAdapter {
  const state = () => (isAlive() ? (p.getPlayerState?.() ?? -1) : -1);
  const run = (command: () => void) => {
    if (isAlive()) command();
  };
  return {
    kind: 'youtube',
    fineRate: false,
    getTime: () => p.getCurrentTime?.() ?? 0,
    getDuration: () => p.getDuration?.() || 0,
    isPaused: () => state() !== 1 && state() !== 3, // 1 = playing, 3 = buffering
    isBuffering: () => state() === 3,
    play: async () => run(() => p.playVideo()),
    pause: () => run(() => p.pauseVideo()),
    seek: (t) => run(() => p.seekTo(t, true)),
    getRate: () => p.getPlaybackRate?.() ?? 1,
    setRate: (r) => run(() => p.setPlaybackRate(r)),
    getVolume: () => p.getVolume?.() ?? 100,
    setVolume: (v) => run(() => p.setVolume(v)),
    isMuted: () => p.isMuted?.() ?? false,
    setMuted: (m) => run(() => (m ? p.mute() : p.unMute())),
  };
}

interface Props {
  videoId: string;
  onReady: (adapter: PlayerAdapter) => void;
  onError: (message: string) => void;
}

export function YouTubePlayer({ videoId, onReady, onError }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };

  useEffect(() => {
    const host = hostRef.current!;
    const mount = document.createElement('div');
    host.appendChild(mount);
    let player: any = null;
    let destroyed = false;

    loadYouTubeApi()
      .then((YT) => {
        if (destroyed) return;
        player = new YT.Player(mount, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            controls: 0, // we draw our own controls so every action goes through the sync server
            disablekb: 1,
            fs: 0,
            rel: 0,
            playsinline: 1,
            iv_load_policy: 3,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => !destroyed && callbacks.current.onReady(makeAdapter(player, () => !destroyed)),
            onError: (e: { data: number }) =>
              callbacks.current.onError(YT_ERRORS[e.data] ?? 'YouTube could not play this video.'),
          },
        });
      })
      .catch(() => callbacks.current.onError('Could not load the YouTube player. Check your connection or ad-blocker.'));

    return () => {
      destroyed = true;
      try {
        player?.destroy();
      } catch {
        /* already gone */
      }
      host.innerHTML = '';
    };
  }, [videoId]);

  return <div ref={hostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />;
}
