import {
  FileVideo,
  Gauge,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatBytes, formatTime, mediaKey } from '../lib/media';
import { toast } from '../lib/toast';
import type { Activity, Reaction, RoomActions } from '../lib/useRoom';
import { HtmlVideoPlayer } from '../player/HtmlVideoPlayer';
import { Slider } from './Slider';
import { SyncEngine } from '../player/SyncEngine';
import type { PlayerAdapter } from '../player/types';
import { YouTubePlayer } from '../player/YouTubePlayer';
import type { Media, Playback } from '../types';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface Props {
  media: Media | null;
  playback: Playback;
  canControl: boolean;
  controlHint: string;
  actions: RoomActions;
  reactions: Reaction[];
  activity: Activity | null;
  localFileUrl: string | null;
  localFileMismatch: string | null;
  onPickLocalFile: (file: File) => void;
}

export function VideoStage(props: Props) {
  const { media, playback, canControl, controlHint, actions, reactions, activity, localFileUrl, localFileMismatch, onPickLocalFile } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const engine = useMemo(() => new SyncEngine(), []);
  const [adapter, setAdapter] = useState<PlayerAdapter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const key = mediaKey(media);

  // --- sync engine wiring ---
  useEffect(() => {
    engine.onBlockedChange = setBlocked;
    engine.start();
    return () => engine.stop();
  }, [engine]);
  useEffect(() => {
    setAdapter(null);
    setError(null);
  }, [key, localFileUrl]);
  useEffect(() => engine.setAdapter(adapter), [engine, adapter]);
  // Dev-only hook for measuring sync from the console: __wtPlayer.getTime()
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __wtPlayer: PlayerAdapter | null }).__wtPlayer = adapter;
  }, [adapter]);
  useEffect(() => engine.setPlayback(playback), [engine, playback]);

  const onReady = useCallback((a: PlayerAdapter) => setAdapter(a), []);
  const onError = useCallback((msg: string) => setError(msg), []);

  // --- live player readout for the controls ---
  const [t, setT] = useState({ time: 0, duration: 0, paused: true, buffering: false, volume: 100, muted: false });
  useEffect(() => {
    if (!adapter) return;
    const read = () =>
      setT({
        time: adapter.getTime(),
        duration: adapter.getDuration(),
        paused: adapter.isPaused(),
        buffering: adapter.isBuffering(),
        volume: adapter.getVolume(),
        muted: adapter.isMuted(),
      });
    read();
    const id = setInterval(read, 250);
    return () => clearInterval(id);
  }, [adapter]);

  // --- control actions (applied locally right away, then confirmed by the server) ---
  const denied = () => toast(controlHint, 'error');
  const togglePlay = useCallback(() => {
    if (!adapter) return;
    if (!canControl) return denied();
    const pos = adapter.getTime();
    engine.hold();
    if (playback.isPlaying) {
      adapter.pause();
      actions.pause(pos);
    } else {
      // Pressing play at the very end restarts the video.
      const dur = adapter.getDuration();
      const from = dur > 0 && pos >= dur - 0.5 ? 0 : pos;
      if (from !== pos) adapter.seek(from);
      adapter.play().catch(() => {});
      actions.play(from);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, canControl, playback.isPlaying, actions, engine]);

  const seekTo = useCallback(
    (pos: number) => {
      if (!adapter) return;
      if (!canControl) return denied();
      const clamped = Math.max(0, Math.min(pos, adapter.getDuration() || pos));
      engine.hold();
      adapter.seek(clamped);
      actions.seek(clamped);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [adapter, canControl, actions, engine],
  );

  const setVolume = (v: number) => {
    if (!adapter) return;
    adapter.setVolume(v);
    if (v > 0 && adapter.isMuted()) adapter.setMuted(false);
    setT((s) => ({ ...s, volume: v, muted: v === 0 ? s.muted : false }));
  };
  const toggleMute = () => {
    if (!adapter) return;
    adapter.setMuted(!adapter.isMuted());
    setT((s) => ({ ...s, muted: !s.muted }));
  };

  // --- fullscreen ---
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const f = () => setIsFs(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current?.requestFullscreen().catch(() => {});
  };

  // --- keyboard shortcuts ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey || !adapter) return;
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(adapter.getTime() - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(adapter.getTime() + 5);
      } else if (e.key === 'm') toggleMute();
      else if (e.key === 'f') toggleFs();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // --- auto-hide controls while playing ---
  const [showUi, setShowUi] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const poke = () => {
    setShowUi(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowUi(false), 2800);
  };
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const uiVisible = showUi || t.paused || !adapter;

  // single click = play/pause, double click = fullscreen
  const clickTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onSurfaceClick = () => {
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(togglePlay, 220);
  };
  const onSurfaceDouble = () => {
    clearTimeout(clickTimer.current);
    toggleFs();
  };

  // --- what to render inside the frame ---
  let player: ReactNode = null;
  if (media?.type === 'youtube') player = <YouTubePlayer key={key} videoId={media.videoId} onReady={onReady} onError={onError} />;
  else if (media?.type === 'url') player = <HtmlVideoPlayer key={key} src={media.url} onReady={onReady} onError={onError} />;
  else if (media?.type === 'file' && localFileUrl)
    player = <HtmlVideoPlayer key={localFileUrl} src={localFileUrl} onReady={onReady} onError={onError} />;

  const needsFile = media?.type === 'file' && !localFileUrl;
  const loading = !!player && !adapter && !error;
  const VolumeIcon = t.muted || t.volume === 0 ? VolumeX : t.volume < 50 ? Volume1 : Volume2;
  const isPlaying = playback.isPlaying;

  return (
    <div
      ref={containerRef}
      onMouseMove={poke}
      onMouseLeave={() => setShowUi(false)}
      className={`group/stage relative aspect-video w-full overflow-hidden bg-black ${isFs ? '' : 'rounded-2xl border border-white/[0.08] shadow-2xl shadow-black/50'} ${uiVisible ? '' : 'cursor-none'}`}
    >
      {player}

      {/* Click surface: sits above the player so clicks go through our sync logic, not the player's own UI */}
      {adapter && !error && <div className="absolute inset-0 z-10" onClick={onSurfaceClick} onDoubleClick={onSurfaceDouble} />}

      {/* Empty state */}
      {!media && (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_center,rgb(139_92_246/0.15),transparent_70%)]">
          <div className="px-6 text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/5">
              <Tv className="size-7 text-violet-300" />
            </div>
            <h3 className="mt-4 text-lg font-semibold">Nothing playing yet</h3>
            <p className="mt-1 text-sm text-zinc-400">Paste a YouTube link, a video URL, or pick a file below to start the party.</p>
          </div>
        </div>
      )}

      {/* Local file: each person must pick their own copy */}
      {needsFile && media.type === 'file' && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-ink-950/90 p-6">
          <div className="max-w-md text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-violet-500/15">
              <FileVideo className="size-6 text-violet-300" />
            </div>
            <h3 className="mt-4 text-lg font-semibold">Pick your copy of this file</h3>
            <p className="mt-1 text-sm text-zinc-400">
              <span className="font-medium text-zinc-200">{media.setBy ?? 'Someone'}</span> is playing{' '}
              <span className="font-medium break-all text-zinc-200">{media.name}</span> ({formatBytes(media.size)}) from their computer. Choose the
              same file on yours and you'll jump right in, in sync.
            </p>
            <label className="btn-primary mt-5 cursor-pointer">
              <FileVideo className="size-4" /> Choose video file
              <input type="file" accept="video/*,.mkv" className="hidden" onChange={(e) => e.target.files?.[0] && onPickLocalFile(e.target.files[0])} />
            </label>
          </div>
        </div>
      )}

      {loading && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
          <Loader2 className="size-9 animate-spin text-white/70" />
        </div>
      )}
      {adapter && t.buffering && isPlaying && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
          <Loader2 className="size-9 animate-spin text-white/60" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-ink-950/90 p-6 text-center">
          <div className="max-w-md">
            <p className="font-semibold text-rose-300">This video can’t be played</p>
            <p className="mt-1 text-sm text-zinc-400">{error}</p>
          </div>
        </div>
      )}

      {/* Browser blocked autoplay: one click from the user fixes it */}
      {blocked && !error && (
        <button onClick={() => engine.unblock()} className="absolute inset-0 z-30 grid place-items-center bg-black/60 backdrop-blur-sm">
          <span className="animate-pop-in flex flex-col items-center gap-3">
            <span className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-xl shadow-fuchsia-500/30">
              <MousePointerClick className="size-7 text-white" />
            </span>
            <span className="text-base font-semibold">Click to join playback</span>
            <span className="text-sm text-zinc-300">Your browser needs one click before it can play video.</span>
          </span>
        </button>
      )}

      {localFileMismatch && localFileUrl && (
        <div className="absolute top-3 right-3 left-3 z-20 rounded-lg bg-amber-500/15 px-3 py-2 text-xs text-amber-200 ring-1 ring-amber-400/30 backdrop-blur">
          {localFileMismatch}
        </div>
      )}

      {/* "Sam paused" pill */}
      {activity && (
        <div key={activity.id} className="animate-pop-in pointer-events-none absolute top-4 left-4 z-20 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">
          {activity.text}
        </div>
      )}

      {/* Floating reactions */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {reactions.map((r) => (
          <div key={r.id} className="animate-float-up absolute bottom-16 flex flex-col items-center" style={{ left: `${r.x}%` }}>
            <span className="text-4xl drop-shadow-lg">{r.emoji}</span>
            <span className="mt-0.5 rounded-full bg-black/60 px-1.5 text-[10px] text-white/90">{r.name}</span>
          </div>
        ))}
      </div>

      {/* Controls */}
      {adapter && !error && (
        <div
          className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 pt-12 pb-2.5 transition-opacity duration-300 sm:px-4 ${uiVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        >
          <Slider value={t.time} max={t.duration} disabled={!canControl} onCommit={seekTo} label="Seek" format={formatTime} />
          <div className="mt-1.5 flex items-center gap-1 sm:gap-2">
            <CtrlButton label={isPlaying ? 'Pause (k)' : 'Play (k)'} onClick={togglePlay} disabled={!canControl}>
              {isPlaying ? <Pause className="size-5 fill-white" /> : <Play className="size-5 fill-white" />}
            </CtrlButton>
            <CtrlButton label="Back 10s" onClick={() => seekTo(t.time - 10)} disabled={!canControl}>
              <RotateCcw className="size-4.5" />
            </CtrlButton>
            <CtrlButton label="Forward 10s" onClick={() => seekTo(t.time + 10)} disabled={!canControl}>
              <RotateCw className="size-4.5" />
            </CtrlButton>

            <div className="group/vol flex items-center">
              <CtrlButton label="Mute (m)" onClick={toggleMute}>
                <VolumeIcon className="size-5" />
              </CtrlButton>
              <div className="w-0 overflow-hidden transition-all duration-200 group-hover/vol:w-20 sm:group-hover/vol:w-24">
                <Slider value={t.muted ? 0 : t.volume} max={100} onChange={setVolume} onCommit={setVolume} label="Volume" className="mx-2" />
              </div>
            </div>

            <span className="ml-1 text-xs font-medium text-white/90 tabular-nums sm:text-sm">
              {formatTime(t.time)} <span className="text-white/50">/ {formatTime(t.duration)}</span>
            </span>

            <div className="flex-1" />

            {!canControl && (
              <span className="hidden items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-[11px] text-zinc-300 sm:flex" title={controlHint}>
                <Lock className="size-3" /> View only
              </span>
            )}
            <RateMenu rate={playback.rate} disabled={!canControl} onPick={(r) => (canControl ? actions.rate(r) : denied())} />
            <CtrlButton label="Fullscreen (f)" onClick={toggleFs}>
              {isFs ? <Minimize className="size-4.5" /> : <Maximize className="size-4.5" />}
            </CtrlButton>
          </div>
        </div>
      )}
    </div>
  );
}

function CtrlButton({ children, label, onClick, disabled }: { children: ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`grid size-9 place-items-center rounded-lg text-white transition hover:bg-white/15 active:scale-95 ${disabled ? 'opacity-40' : ''}`}
    >
      {children}
    </button>
  );
}

function RateMenu({ rate, disabled, onPick }: { rate: number; disabled: boolean; onPick: (r: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Playback speed"
        className={`flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-white transition hover:bg-white/15 ${disabled ? 'opacity-40' : ''}`}
      >
        <Gauge className="size-4" /> {rate}×
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-pop-in absolute right-0 bottom-11 z-50 w-28 overflow-hidden rounded-xl border border-white/10 bg-ink-800/95 p-1 shadow-xl backdrop-blur">
            {RATES.map((r) => (
              <button
                key={r}
                onClick={() => {
                  onPick(r);
                  setOpen(false);
                }}
                className={`w-full rounded-lg px-3 py-1.5 text-left text-sm transition hover:bg-white/10 ${r === rate ? 'font-semibold text-fuchsia-300' : 'text-zinc-200'}`}
              >
                {r === 1 ? 'Normal' : `${r}×`}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
