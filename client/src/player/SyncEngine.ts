import { serverNow } from '../lib/clock';
import { expectedState } from '../lib/media';
import type { Playback } from '../types';
import type { PlayerAdapter } from './types';

const TICK_MS = 400;
const SEEK_COOLDOWN_MS = 1500;
const BLOCKED_AFTER_MS = 2500;

/**
 * Keeps the local player matching the room's playback state.
 *
 * The server holds one source of truth: { isPlaying, position, rate, updatedAt }.
 * Every tick we work out where the video *should* be and correct the player:
 *  - wrong play/pause state  -> play() / pause()
 *  - far off                  -> seek
 *  - slightly off (HTML5)     -> nudge playbackRate a few % until caught up (invisible to the viewer)
 *
 * Because users only control playback through our own controls (never the player's native UI),
 * events fired by the player itself never get sent back to the server — so there are no echo loops.
 */
export class SyncEngine {
  private adapter: PlayerAdapter | null = null;
  private playback: Playback | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private holdUntil = 0;
  private lastSeekAt = 0;
  private pausedSince = 0;
  private blocked = false;

  /** Called when the browser blocks playback (autoplay policy) and the user needs to click. */
  onBlockedChange: (blocked: boolean) => void = () => {};

  start() {
    this.stop();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setAdapter(adapter: PlayerAdapter | null) {
    this.adapter = adapter;
    this.lastSeekAt = 0;
    this.pausedSince = 0;
    this.setBlocked(false);
    this.tick(true);
  }

  setPlayback(pb: Playback) {
    const changed = !this.playback || this.playback.seq !== pb.seq;
    this.playback = pb;
    if (changed) {
      this.holdUntil = 0;
      this.pausedSince = 0;
      this.tick(true);
    }
  }

  /** After a local action we've already applied, give the server a moment to confirm it before correcting. */
  hold(ms = 1000) {
    this.holdUntil = performance.now() + ms;
  }

  /** Retry playback from inside a user gesture (click), which browsers always allow. */
  unblock() {
    const a = this.adapter;
    if (!a) return;
    this.pausedSince = 0;
    a.play()
      .then(() => this.setBlocked(false))
      .catch(() => {
        // Last resort: muted playback is always allowed.
        a.setMuted(true);
        a.play().finally(() => this.setBlocked(false));
      });
    this.tick(true);
  }

  private setBlocked(b: boolean) {
    if (this.blocked === b) return;
    this.blocked = b;
    this.onBlockedChange(b);
  }

  tick(force = false) {
    const a = this.adapter;
    const pb = this.playback;
    if (!a || !pb) return;
    const now = performance.now();
    if (!force && now < this.holdUntil) return;

    const { position, playing } = expectedState(pb, serverNow(), a.getDuration());
    const paused = a.isPaused();

    // 1) play / pause state
    if (playing && paused) {
      if (!this.pausedSince) this.pausedSince = now;
      else if (now - this.pausedSince > BLOCKED_AFTER_MS && !a.isBuffering()) this.setBlocked(true);
      a.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError') this.setBlocked(true);
      });
    } else {
      this.pausedSince = 0;
      if (!playing && !paused) a.pause();
      if (!playing || !paused) this.setBlocked(false);
    }

    // 2) position
    if (playing && a.isBuffering()) return; // let it load; we'll catch up after
    const drift = a.getTime() - position;
    // While paused everyone should be on the exact same frame; while playing allow a little slack.
    const hardLimit = playing ? (a.kind === 'youtube' ? 1.0 : 0.6) : 0.15;
    if (Math.abs(drift) > hardLimit) {
      if (now - this.lastSeekAt > SEEK_COOLDOWN_MS || force) {
        a.seek(position);
        this.lastSeekAt = now;
      }
      if (Math.abs(a.getRate() - pb.rate) > 0.001) a.setRate(pb.rate);
      return;
    }

    // 3) rate (fine drift correction where possible)
    let wantRate = pb.rate;
    if (a.fineRate && playing && !paused && Math.abs(drift) > 0.06) {
      const nudge = Math.max(-0.08, Math.min(0.08, -drift * 0.5));
      wantRate = pb.rate * (1 + nudge);
    }
    if (Math.abs(a.getRate() - wantRate) > 0.004) a.setRate(wantRate);
  }
}
