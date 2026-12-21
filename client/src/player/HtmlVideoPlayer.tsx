import { useEffect, useRef } from 'react';
import { isHlsUrl } from '../lib/media';
import type { PlayerAdapter } from './types';

function makeAdapter(v: HTMLVideoElement): PlayerAdapter {
  return {
    kind: 'html',
    fineRate: true,
    getTime: () => v.currentTime,
    getDuration: () => (Number.isFinite(v.duration) ? v.duration : 0),
    isPaused: () => v.paused,
    isBuffering: () => v.seeking || (!v.paused && v.readyState < 3),
    play: () => v.play(),
    pause: () => v.pause(),
    seek: (t) => {
      v.currentTime = t;
    },
    getRate: () => v.playbackRate,
    setRate: (r) => {
      v.playbackRate = r;
    },
    getVolume: () => Math.round(v.volume * 100),
    setVolume: (val) => {
      v.volume = Math.min(1, Math.max(0, val / 100));
    },
    isMuted: () => v.muted,
    setMuted: (m) => {
      v.muted = m;
    },
  };
}

interface Props {
  src: string;
  onReady: (adapter: PlayerAdapter) => void;
  onError: (message: string) => void;
}

export function HtmlVideoPlayer({ src, onReady, onError }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };

  useEffect(() => {
    const video = videoRef.current!;
    let destroyed = false;
    let hls: { destroy(): void } | null = null;
    let announced = false;

    const ready = () => {
      if (announced || destroyed) return;
      announced = true;
      callbacks.current.onReady(makeAdapter(video));
    };
    const fail = () =>
      !destroyed &&
      callbacks.current.onError(
        "Couldn't load this video. The link must point directly to a video file (.mp4, .webm, .m3u8), and the site must allow playback from other websites.",
      );

    video.addEventListener('loadedmetadata', ready);
    video.addEventListener('error', fail);

    const useHls = isHlsUrl(src) && !video.canPlayType('application/vnd.apple.mpegurl');
    if (useHls) {
      import('hls.js').then(({ default: Hls }) => {
        if (destroyed) return;
        if (!Hls.isSupported()) return fail();
        const instance = new Hls();
        hls = instance;
        instance.on(Hls.Events.ERROR, (_e, data) => data.fatal && fail());
        instance.loadSource(src);
        instance.attachMedia(video);
      });
    } else {
      video.src = src;
    }

    return () => {
      destroyed = true;
      video.removeEventListener('loadedmetadata', ready);
      video.removeEventListener('error', fail);
      hls?.destroy();
      video.removeAttribute('src');
      video.load();
    };
  }, [src]);

  return <video ref={videoRef} className="absolute inset-0 h-full w-full bg-black" playsInline preload="auto" />;
}
