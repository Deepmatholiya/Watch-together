import { ArrowRight, FileVideo, Link2, MessageCircle, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Logo } from '../components/Logo';
import { YoutubeIcon } from '../components/YoutubeIcon';
import { generateRoomId, getSavedName, parseRoomInput, saveName } from '../lib/identity';
import { navigate } from '../lib/router';
import { toast } from '../lib/toast';

const FEATURES = [
  { icon: YoutubeIcon, title: 'YouTube', text: 'Paste any YouTube link' },
  { icon: Link2, title: 'Video links', text: 'Direct .mp4, .webm or .m3u8' },
  { icon: FileVideo, title: 'Local files', text: 'Everyone plays their own copy' },
  { icon: Users, title: 'Shared remote', text: 'Play, pause and seek together' },
  { icon: ShieldCheck, title: 'Permissions', text: 'The host decides who has control' },
  { icon: MessageCircle, title: 'Live chat', text: 'Chat and react while you watch' },
];

export function Home() {
  const [name, setName] = useState(getSavedName);
  const [code, setCode] = useState('');

  const requireName = () => {
    const n = name.trim();
    if (!n) {
      toast('Pick a name first so your friends know who you are.', 'error');
      document.getElementById('name')?.focus();
      return null;
    }
    saveName(n);
    return n;
  };

  const create = () => {
    if (!requireName()) return;
    navigate(`/r/${generateRoomId()}`, { autoJoin: true });
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    if (!requireName()) return;
    const id = parseRoomInput(code);
    if (!id) return toast('That room code or link doesn’t look right.', 'error');
    navigate(`/r/${id}`, { autoJoin: true });
  };

  return (
    <div className="bg-aurora min-h-full">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-400 sm:flex">
          <Sparkles className="size-3.5 text-fuchsia-300" /> Free · no sign-up
        </span>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-8 px-4 pt-4 pb-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-x-12 lg:pt-16">
        <section>
          <h1 className="text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-6xl">
            Miles apart.
            <br />
            <span className="text-gradient">Same moment.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base text-zinc-400 sm:text-lg">
            Watch YouTube, any video link or your own files with friends — perfectly in sync. When the
            host presses play, pause or skip, it happens for everyone.
          </p>
        </section>

        <section className="card p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 shadow-2xl shadow-black/40 sm:p-8">
          <h2 className="text-xl font-bold">Start watching</h2>
          <p className="mt-1 text-sm text-zinc-400">Create a room and send the link to your friends.</p>

          <label htmlFor="name" className="mt-6 block text-xs font-medium tracking-wide text-zinc-400 uppercase">
            Your name
          </label>
          <input
            id="name"
            className="input mt-2"
            placeholder="e.g. Priya"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && create()}
            autoFocus={!name && window.matchMedia('(pointer: fine)').matches}
          />

          <button onClick={create} className="btn-primary mt-4 w-full py-3 text-base">
            Create a room <ArrowRight className="size-4" />
          </button>

          <div className="my-6 flex items-center gap-3 text-xs text-zinc-500">
            <span className="h-px flex-1 bg-white/10" /> or join a friend <span className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={join} className="flex gap-2">
            <input
              className="input"
              placeholder="Room code or invite link"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button type="submit" className="btn-ghost shrink-0 px-4">
              Join
            </button>
          </form>
        </section>
        <section className="lg:col-start-1">
          <div className="grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                <Icon className="size-4.5 text-violet-300" />
                <div className="mt-2 text-sm font-semibold">{title}</div>
                <div className="text-xs text-zinc-500">{text}</div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
