import { Clapperboard, Crown, Globe, Play, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useEffect } from 'react';
import type { RoomActions } from '../lib/useRoom';
import type { Capability, PermMode, RoomMeta } from '../types';
import { Avatar } from './Avatar';
import { Toggle } from './PeoplePanel';

interface Props {
  meta: RoomMeta;
  userId: string;
  actions: RoomActions;
  onClose: () => void;
}

const SECTIONS: { cap: Capability; title: string; desc: string; icon: typeof Play }[] = [
  { cap: 'playback', title: 'Playback controls', desc: 'Play, pause, seek and playback speed', icon: Play },
  { cap: 'media', title: 'Change the video', desc: 'Load a new YouTube video, link or local file', icon: Clapperboard },
];

const MODES: { mode: PermMode; label: string; icon: typeof Globe }[] = [
  { mode: 'everyone', label: 'Everyone', icon: Globe },
  { mode: 'host', label: 'Host only', icon: Crown },
  { mode: 'custom', label: 'Selected', icon: UserCheck },
];

export function PermissionsModal({ meta, userId, actions, onClose }: Props) {
  const isHost = meta.hostId === userId;
  const host = meta.users.find((u) => u.id === meta.hostId);
  const others = meta.users.filter((u) => u.id !== meta.hostId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="animate-pop-in scroll-thin max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-white/10 bg-ink-900 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Room permissions"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.06] bg-ink-900/95 px-5 py-4 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-violet-500/15">
              <ShieldCheck className="size-5 text-violet-300" />
            </span>
            <div>
              <h2 className="font-semibold">Room permissions</h2>
              <p className="text-xs text-zinc-500">
                {isHost ? 'You’re the host — decide who holds the remote.' : `Only the host (${host?.name ?? '—'}) can change these.`}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {SECTIONS.map(({ cap, title, desc, icon: Icon }) => {
            const mode = meta.permissions[cap];
            return (
              <section key={cap} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <div className="flex items-start gap-3">
                  <Icon className="mt-0.5 size-4 text-fuchsia-300" />
                  <div>
                    <h3 className="text-sm font-semibold">{title}</h3>
                    <p className="text-xs text-zinc-500">{desc}</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
                  {MODES.map(({ mode: m, label, icon: MIcon }) => (
                    <button
                      key={m}
                      disabled={!isHost}
                      onClick={() => actions.setPermMode(cap, m)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition disabled:cursor-not-allowed ${
                        mode === m ? 'bg-gradient-to-r from-violet-500/90 to-fuchsia-500/90 text-white shadow' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                      }`}
                    >
                      <MIcon className="size-3.5" /> {label}
                    </button>
                  ))}
                </div>

                {mode === 'custom' && (
                  <div className="mt-3 space-y-1">
                    {others.length === 0 && <p className="px-1 text-xs text-zinc-500">Nobody else is here yet. Invite friends, then pick who gets control.</p>}
                    {others.map((u) => (
                      <div key={u.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                        <Avatar name={u.name} color={u.color} size="sm" online={u.online} />
                        <span className="flex-1 truncate text-sm">{u.name}</span>
                        <Toggle checked={u.grants[cap]} disabled={!isHost} onChange={(v) => actions.setGrant(u.id, cap, v)} />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
          <p className="text-center text-xs text-zinc-500">The host always has full control. You can pass the host role from the People tab.</p>
        </div>
      </div>
    </div>
  );
}
