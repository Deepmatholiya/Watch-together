import { isHlsUrl } from './media';

export type ProbeResult = 'ok' | 'failed' | 'timeout';

const TIMEOUT_MS = 12_000;

/**
 * Checks that this browser can really open a video link before the whole room is switched to it.
 * It has to run in the browser, not on the server: only the browser knows whether it supports the
 * format and whether the site allows playback from here.
 */
export function probeVideoUrl(url: string): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let hls: { destroy(): void } | null = null;
    let settled = false;

    const finish = (result: ProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      hls?.destroy();
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    const timer = setTimeout(() => finish('timeout'), TIMEOUT_MS);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.addEventListener('loadedmetadata', () => finish('ok'));
    video.addEventListener('error', () => finish('failed'));

    if (isHlsUrl(url) && !video.canPlayType('application/vnd.apple.mpegurl')) {
      import('hls.js')
        .then(({ default: Hls }) => {
          if (settled) return;
          if (!Hls.isSupported()) return finish('failed');
          const instance = new Hls();
          hls = instance;
          instance.on(Hls.Events.MANIFEST_PARSED, () => finish('ok'));
          instance.on(Hls.Events.ERROR, (_e, data) => data.fatal && finish('failed'));
          instance.loadSource(url);
        })
        .catch(() => finish('failed'));
    } else {
      video.src = url;
      video.load();
    }
  });
}
