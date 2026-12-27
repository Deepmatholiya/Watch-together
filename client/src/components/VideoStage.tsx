import {
  FileVideo,
  Gauge,
  Loader2,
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
  canChangeVideo: boolean;
  hostName: string;
  actions: RoomActions;
  reactions: Reaction[];
  activity: Activity | null;
  localFileUrl: string | null;
  localFileMismatch: string | null;
  onPickLocalFile: (file: File) => void;
}

export function VideoStage(props: Props) {
  const { media, playback, canControl, canChangeVideo, hostName, actions, reactions, activity, localFileUrl, localFileMismatch, onPickLocalFile } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const engine = useMemo(() => new SyncEngine(), []);
  const [adapter, setAdapter] = useState<PlayerAdapter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  // iOS only starts a YouTube video with sound when the tap lands on YouTube's own player,
  // so if our "tap to join" overlay didn't work we step aside and let the next tap through.
  const [tapPlayer, setTapPlayer] = useState(false);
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
    setTapPlayer(false);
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
  const togglePlay = useCallback(() => {
    if (!adapter || !canControl) return;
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
  }, [adapter, canControl, playback.isPlaying, actions, engine]);

  const seekTo = useCallback(
    (pos: number) => {
      if (!adapter || !canControl) return;
      const clamped = Math.max(0, Math.min(pos, adapter.getDuration() || pos));
      engine.hold();
      adapter.seek(clamped);
      actions.seek(clamped);
    },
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
  const [nativeFs, setNativeFs] = useState(false);
  const [pageFs, setPageFs] = useState(false); // iPhones can't fullscreen a div, so we fill the page instead
  const isFs = nativeFs || pageFs;
  useEffect(() => {
    const f = () => setNativeFs(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const toggleFs = () => {
    if (pageFs) setPageFs(false);
    else if (document.fullscreenElement) document.exitFullscreen();
    else if (containerRef.current?.requestFullscreen) containerRef.current.requestFullscreen().catch(() => setPageFs(true));
    else setPageFs(true);
  };
  useEffect(() => {
    if (!pageFs) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [pageFs]);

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
      else if (e.key === 'Escape' && pageFs) setPageFs(false);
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

  // Mouse: click = play/pause, double click = fullscreen. Touch: tap = show/hide the controls.
  const pointerType = useRef('mouse');
  const clickTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onSurfaceClick = () => {
    if (pointerType.current !== 'mouse') {
      if (showUi) setShowUi(false);
      else poke();
      return;
    }
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(togglePlay, 220);
  };
  const onSurfaceDouble = () => {
    if (pointerType.current !== 'mouse') return;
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
  const progress = t.duration > 0 ? Math.min(100, (t.time / t.duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onPointerDownCapture={(e) => {
        pointerType.current = e.pointerType;
        if (e.target !== surfaceRef.current) poke(); // using a control keeps the controls up
      }}
      onPointerMove={(e) => e.pointerType === 'mouse' && poke()}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setShowUi(false)}
      className={`group/stage overflow-hidden bg-black ${pageFs ? 'fixed inset-0 z-[60]' : 'relative aspect-video w-full max-lg:max-h-[calc(100dvh-6.5rem)]'} ${isFs ? '' : 'border-white/[0.08] shadow-2xl shadow-black/50 sm:rounded-2xl sm:border'} ${uiVisible ? '' : 'cursor-none'}`}
    >
      {player}

      {/* Click surface: sits above the player so clicks go through our sync logic, not the player's own UI */}
      {adapter && !error && !(blocked && tapPlayer) && (
        <div ref={surfaceRef} className="absolute inset-0 z-10 touch-manipulation" onClick={onSurfaceClick} onDoubleClick={onSurfaceDouble} />
      )}

      {/* Empty state */}
      {!media && (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_center,rgb(139_92_246/0.15),transparent_70%)]">
          <div className="px-6 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/5 sm:size-16">
              <Tv className="size-6 text-violet-300 sm:size-7" />
            </div>
            <h3 className="mt-3 font-semibold sm:mt-4 sm:text-lg">Nothing playing yet</h3>
            <p className="mt-1 text-sm text-zinc-400">
              {canChangeVideo ? 'Add a YouTube link, a video link or a file below to start.' : `Waiting for ${hostName} to start a video.`}
            </p>
          </div>
        </div>
      )}

      {/* Local file: each person must pick their own copy */}
      {needsFile && media.type === 'file' && (
        <div className="scroll-thin absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-ink-950/90 p-3 sm:p-6">
          <div className="max-w-md text-center">
            <div className="mx-auto hidden size-14 sm:grid place-items-center rounded-2xl bg-violet-500/15">
              <FileVideo className="size-6 text-violet-300" />
            </div>
            <h3 className="font-semibold sm:mt-4 sm:text-lg">Pick your copy of this file</h3>
            <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
              <span className="font-medium text-zinc-200">{media.setBy ?? 'Someone'}</span> is playing{' '}
              <span className="font-medium break-all text-zinc-200">{media.name}</span> ({formatBytes(media.size)}) from their device. Choose the
              same file on yours and you'll jump right in, in sync.
            </p>
            <label className="btn-primary mt-3 cursor-pointer sm:mt-5">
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
            <p className="mt-1 text-xs text-zinc-400 sm:text-sm">{error}</p>
            <p className="mt-2 text-xs text-zinc-300 sm:text-sm">
              {canChangeVideo ? 'Try another video from “Play something”.' : `Let ${hostName} know, so they can pick another video.`}
            </p>
          </div>
        </div>
      )}

      {/* Browser blocked autoplay: one click from the user fixes it */}
      {blocked && !error && tapPlayer && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3">
          <span className="rounded-full bg-black/80 px-3 py-1.5 text-xs font-medium text-white">Tap the video to start it</span>
        </div>
      )}
      {blocked && !error && !tapPlayer && (
        <button
          onClick={() => {
            engine.unblock();
            if (adapter?.kind === 'youtube') setTapPlayer(true);
          }}
          className="absolute inset-0 z-30 grid place-items-center bg-black/60 backdrop-blur-sm"
        >
          <span className="animate-pop-in flex flex-col items-center gap-2 px-4 sm:gap-3">
            <span className="grid size-12 place-items-center rounded-full bg-gradient-to-br sm:size-16 from-violet-500 to-fuchsia-500 shadow-xl shadow-fuchsia-500/30">
              <MousePointerClick className="size-7 text-white" />
            </span>
            <span className="text-base font-semibold">Tap to join playback</span>
            <span className="text-sm text-zinc-300">Your browser needs one tap before it can play video.</span>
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
          <div className="mb-0.5 flex justify-between text-xs font-medium text-white/90 tabular-nums sm:hidden">
            <span>{formatTime(t.time)}</span>
            <span className="text-white/60">{formatTime(t.duration)}</span>
          </div>
          {canControl ? (
            <Slider value={t.time} max={t.duration} onCommit={seekTo} label="Seek" format={formatTime} />
          ) : (
            <div className="flex h-4 items-center" role="progressbar" aria-label="Video progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-white/60" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          <div className="mt-1 flex items-center gap-0.5 sm:mt-1.5 sm:gap-2">
            {/* Playback buttons only exist for people the host gave control to */}
            {canControl && (
              <>
                <CtrlButton label={isPlaying ? 'Pause (k)' : 'Play (k)'} onClick={togglePlay}>
                  {isPlaying ? <Pause className="size-5 fill-white" /> : <Play className="size-5 fill-white" />}
                </CtrlButton>
                <CtrlButton label="Back 10s" onClick={() => seekTo(t.time - 10)}>
                  <RotateCcw className="size-4.5" />
                </CtrlButton>
                <CtrlButton label="Forward 10s" onClick={() => seekTo(t.time + 10)}>
                  <RotateCw className="size-4.5" />
                </CtrlButton>
              </>
            )}

            <div className="group/vol flex items-center">
              <CtrlButton label={t.muted ? 'Unmute (m)' : 'Mute (m)'} onClick={toggleMute}>
                <VolumeIcon className="size-5" />
              </CtrlButton>
              <div className="w-0 overflow-hidden transition-all duration-200 group-hover/vol:w-24">
                <Slider value={t.muted ? 0 : t.volume} max={100} onChange={setVolume} onCommit={setVolume} label="Volume" className="mx-2" />
              </div>
            </div>

            <span className="ml-1 hidden text-sm font-medium text-white/90 tabular-nums sm:inline">
              {formatTime(t.time)} <span className="text-white/50">/ {formatTime(t.duration)}</span>
            </span>

            <div className="flex-1" />

            {canControl && <RateMenu rate={playback.rate} onPick={actions.rate} />}
            <CtrlButton label={isFs ? 'Exit fullscreen (f)' : 'Fullscreen (f)'} onClick={toggleFs}>
              {isFs ? <Minimize className="size-4.5" /> : <Maximize className="size-4.5" />}
            </CtrlButton>
          </div>
        </div>
      )}
    </div>
  );
}

function CtrlButton({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid size-10 shrink-0 place-items-center rounded-lg text-white transition hover:bg-white/15 active:scale-95 sm:size-9"
    >
      {children}
    </button>
  );
}

function RateMenu({ rate, onPick }: { rate: number; onPick: (r: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Playback speed"
        className="flex h-10 min-w-10 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold text-white transition hover:bg-white/15 sm:h-9"
      >
        <Gauge className="size-4" /> {rate}×
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-pop-in absolute right-0 bottom-11 z-50 grid w-48 grid-cols-3 overflow-hidden sm:block sm:w-28 rounded-xl border border-white/10 bg-ink-800/95 p-1 shadow-xl backdrop-blur">
            {RATES.map((r) => (
              <button
                key={r}
                onClick={() => {
                  onPick(r);
                  setOpen(false);
                }}
                className={`w-full rounded-lg px-2 py-2 text-center text-sm transition sm:px-3 sm:py-1.5 sm:text-left hover:bg-white/10 ${r === rate ? 'font-semibold text-fuchsia-300' : 'text-zinc-200'}`}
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
