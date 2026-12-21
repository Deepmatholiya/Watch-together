import { FileVideo, Link2, Lock, Play, Upload } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { YoutubeIcon } from './YoutubeIcon';
import { isHttpUrl, parseYouTubeId } from '../lib/media';
import { toast } from '../lib/toast';
import type { MediaInput } from '../types';

type Tab = 'youtube' | 'url' | 'file';

interface Props {
  canChange: boolean;
  lockedHint: string;
  onSet: (m: MediaInput) => void;
  onPickFile: (file: File) => void;
}

const TABS: { id: Tab; label: string; icon: (p: { className?: string }) => ReactNode }[] = [
  { id: 'youtube', label: 'YouTube', icon: YoutubeIcon },
  { id: 'url', label: 'Video link', icon: Link2 },
  { id: 'file', label: 'Local file', icon: FileVideo },
];

export function SourcePicker({ canChange, lockedHint, onSet, onPickFile }: Props) {
  const [tab, setTab] = useState<Tab>('youtube');
  const [yt, setYt] = useState('');
  const [url, setUrl] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const ytId = parseYouTubeId(yt);

  const submitYt = (e: FormEvent) => {
    e.preventDefault();
    if (!ytId) return toast('Paste a YouTube link like youtube.com/watch?v=…', 'error');
    onSet({ type: 'youtube', videoId: ytId });
    setYt('');
  };

  const submitUrl = (e: FormEvent) => {
    e.preventDefault();
    const value = url.trim();
    const maybeYt = parseYouTubeId(value);
    if (maybeYt) {
      onSet({ type: 'youtube', videoId: maybeYt });
      setUrl('');
      return;
    }
    if (!isHttpUrl(value)) return toast('That doesn’t look like a valid link.', 'error');
    onSet({ type: 'url', url: value });
    setUrl('');
  };

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mkv|mp4|webm|mov|m4v|ogv)$/i.test(file.name))
      return toast('Please choose a video file.', 'error');
    onPickFile(file);
  };

  return (
    <div className="card relative p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-zinc-200">Play something</h3>
        <div className="flex rounded-xl bg-white/5 p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                tab === id ? 'bg-white/10 text-white shadow' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="size-4" /> <span className="hidden min-[400px]:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        {tab === 'youtube' && (
          <form onSubmit={submitYt} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <YoutubeIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-red-400" />
              <input className="input pl-9" placeholder="https://www.youtube.com/watch?v=…" value={yt} onChange={(e) => setYt(e.target.value)} />
            </div>
            <button className="btn-primary" disabled={!ytId}>
              <Play className="size-4 fill-white" /> Play for everyone
            </button>
          </form>
        )}
        {tab === 'youtube' && ytId && (
          <div className="animate-fade-in mt-3 flex items-center gap-3 rounded-xl bg-white/[0.03] p-2">
            <img src={`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`} alt="" className="h-12 w-20 rounded-lg object-cover" />
            <span className="text-xs text-zinc-400">Ready to play · video id {ytId}</span>
          </div>
        )}

        {tab === 'url' && (
          <form onSubmit={submitUrl} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sky-300" />
              <input className="input pl-9" placeholder="https://example.com/movie.mp4" value={url} onChange={(e) => setUrl(e.target.value)} />
            </div>
            <button className="btn-primary" disabled={!url.trim()}>
              <Play className="size-4 fill-white" /> Play for everyone
            </button>
          </form>
        )}
        {tab === 'url' && <p className="mt-2 text-xs text-zinc-500">Direct links to .mp4, .webm or .m3u8 (HLS) files work best.</p>}

        {tab === 'file' && (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (canChange) pickFile(e.dataTransfer.files[0]);
            }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
              dragOver ? 'border-fuchsia-400 bg-fuchsia-500/10' : 'border-white/10 hover:border-white/25 hover:bg-white/[0.03]'
            }`}
          >
            <Upload className="size-6 text-violet-300" />
            <span className="text-sm font-medium">Drop a video here or click to choose</span>
            <span className="max-w-md text-xs text-zinc-500">
              Nothing is uploaded. Everyone picks the same file on their own device, and the room keeps you in sync.
            </span>
            <input type="file" accept="video/*,.mkv" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
        )}
      </div>

      {!canChange && (
        <div className="absolute inset-0 z-10 grid place-items-center rounded-2xl bg-ink-900/85 backdrop-blur-[2px]">
          <div className="flex items-center gap-2 px-4 text-center text-sm text-zinc-300">
            <Lock className="size-4 shrink-0 text-amber-300" /> {lockedHint}
          </div>
        </div>
      )}
    </div>
  );
}
