import { CircleAlert, FileVideo, Link2, Loader2, Play, Upload } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { isHttpUrl, parseYouTubeId } from '../lib/media';
import { probeVideoUrl } from '../lib/probe';
import type { MediaInput } from '../types';
import { YoutubeIcon } from './YoutubeIcon';

type Tab = 'youtube' | 'url' | 'file';

interface Problem {
  title: string;
  detail: string;
  /** Set when we couldn't confirm the link either way, so the person may still try it. */
  playAnyway?: MediaInput;
}

interface Props {
  /** Resolves to an error message, or null when the room accepted the video. */
  onSet: (m: MediaInput) => Promise<string | null>;
  onPickFile: (file: File) => Promise<string | null>;
  /** Drop the card frame when shown inside another panel (mobile). */
  bare?: boolean;
}

const TABS: { id: Tab; label: string; icon: (p: { className?: string }) => ReactNode }[] = [
  { id: 'youtube', label: 'YouTube', icon: YoutubeIcon },
  { id: 'url', label: 'Video link', icon: Link2 },
  { id: 'file', label: 'Local file', icon: FileVideo },
];

/** Only rendered for people who are allowed to change the video. */
export function SourcePicker({ onSet, onPickFile, bare }: Props) {
  const [tab, setTab] = useState<Tab>('youtube');
  const [text, setText] = useState({ youtube: '', url: '' });
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const ytId = parseYouTubeId(text.youtube);

  const change = (field: 'youtube' | 'url', value: string) => {
    setText((t) => ({ ...t, [field]: value }));
    setProblem(null);
  };

  const send = async (media: MediaInput) => {
    const error = await onSet(media);
    if (error) setProblem({ title: 'This video can’t be played', detail: error });
    else {
      setProblem(null);
      setText({ youtube: '', url: '' });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (checking || tab === 'file') return;
    let value = text[tab].trim();
    // Links are often copied without the https:// part.
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value) && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(value)) value = `https://${value}`;
    const videoId = parseYouTubeId(value);

    // Either box accepts either kind of link.
    if (!videoId && !isHttpUrl(value)) {
      return setProblem(
        tab === 'youtube'
          ? { title: 'That isn’t a YouTube link', detail: 'It should look like youtube.com/watch?v=… or youtu.be/…' }
          : { title: 'That isn’t a valid link', detail: 'Paste the full address, starting with https://' },
      );
    }
    if (!videoId && /(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(value).hostname)) {
      return setProblem({
        title: 'No video in that YouTube link',
        detail: 'It may be a channel or playlist, or part of the link is missing. Open the video and copy its link.',
      });
    }

    setProblem(null);
    setChecking(true);
    try {
      if (videoId) return await send({ type: 'youtube', videoId });
      const media: MediaInput = { type: 'url', url: value };
      const result = await probeVideoUrl(value);
      if (result === 'ok') return await send(media);
      if (result === 'timeout') {
        return setProblem({
          title: 'This link is taking too long to answer',
          detail: 'The site may be slow or offline. You can try it anyway, or use another link.',
          playAnyway: media,
        });
      }
      setProblem({
        title: 'We couldn’t open this video',
        detail:
          'The link may be wrong, expired or private, or it opens a web page instead of a video file. Use a direct link that ends in .mp4, .webm or .m3u8.',
      });
    } finally {
      setChecking(false);
    }
  };

  const playAnyway = async (media: MediaInput) => {
    setChecking(true);
    await send(media);
    setChecking(false);
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mkv|mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
      return setProblem({ title: 'That isn’t a video file', detail: `“${file.name}” can’t be played. Choose an .mp4, .webm or .mkv file.` });
    }
    const error = await onPickFile(file);
    setProblem(error ? { title: 'Couldn’t start this file', detail: error } : null);
  };

  const field = tab === 'url' ? 'url' : 'youtube';

  return (
    <div className={bare ? 'p-3' : 'card p-4 sm:p-5'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="hidden text-sm font-semibold text-zinc-200 sm:block">Play something</h3>
        <div className="flex w-full rounded-xl bg-white/5 p-1 sm:w-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={checking}
              onClick={() => {
                setTab(id);
                setProblem(null);
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium whitespace-nowrap transition sm:px-3 sm:py-1.5 sm:text-sm ${
                tab === id ? 'bg-white/10 text-white shadow' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 sm:mt-4">
        {tab !== 'file' && (
          <form onSubmit={submit} noValidate className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              {tab === 'youtube' ? (
                <YoutubeIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-red-400" />
              ) : (
                <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sky-300" />
              )}
              <input
                className={`input pl-9 ${problem ? 'border-rose-400/60' : ''}`}
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label={tab === 'youtube' ? 'YouTube link' : 'Video link'}
                aria-invalid={Boolean(problem)}
                placeholder={tab === 'youtube' ? 'https://www.youtube.com/watch?v=…' : 'https://example.com/movie.mp4'}
                value={text[field]}
                readOnly={checking}
                onChange={(e) => change(field, e.target.value)}
              />
            </div>
            <button className="btn-primary py-3 sm:py-2.5" disabled={checking || !text[field].trim()}>
              {checking ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Checking link…
                </>
              ) : (
                <>
                  <Play className="size-4 fill-white" /> Play for everyone
                </>
              )}
            </button>
          </form>
        )}

        {tab === 'youtube' && ytId && !problem && (
          <div className="animate-fade-in mt-3 flex items-center gap-3 rounded-xl bg-white/[0.03] p-2">
            <img src={`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`} alt="" className="h-12 w-20 rounded-lg object-cover" />
            <span className="text-xs text-zinc-400">YouTube video found in this link</span>
          </div>
        )}
        {tab === 'url' && !problem && <p className="mt-2 text-xs text-zinc-500">Use a direct link to an .mp4, .webm or .m3u8 file.</p>}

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
              pickFile(e.dataTransfer.files[0]);
            }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
              dragOver ? 'border-fuchsia-400 bg-fuchsia-500/10' : 'border-white/10 hover:border-white/25 hover:bg-white/[0.03]'
            }`}
          >
            <Upload className="size-6 text-violet-300" />
            <span className="text-sm font-medium">Choose a video from this device</span>
            <span className="max-w-md text-xs text-zinc-500">
              Nothing is uploaded. Everyone picks the same file on their own device, and the room keeps you in sync.
            </span>
            <input type="file" accept="video/*,.mkv" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
        )}

        {problem && (
          <div role="alert" className="animate-pop-in mt-3 flex gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose-300" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-rose-200">{problem.title}</p>
              <p className="mt-0.5 text-zinc-300">{problem.detail}</p>
              {problem.playAnyway && (
                <button type="button" disabled={checking} onClick={() => playAnyway(problem.playAnyway!)} className="btn-ghost mt-2">
                  Try it anyway
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
