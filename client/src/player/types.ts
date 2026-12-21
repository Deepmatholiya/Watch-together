/**
 * One interface over the YouTube iframe player and the HTML5 <video> element,
 * so the sync engine and the controls don't care which one is playing.
 */
export interface PlayerAdapter {
  kind: 'youtube' | 'html';
  /** Whether small playback-rate nudges are possible (HTML5 yes, YouTube only has fixed steps). */
  fineRate: boolean;
  getTime(): number;
  getDuration(): number;
  isPaused(): boolean;
  isBuffering(): boolean;
  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  getRate(): number;
  setRate(rate: number): void;
  getVolume(): number; // 0..100
  setVolume(v: number): void;
  isMuted(): boolean;
  setMuted(m: boolean): void;
}
