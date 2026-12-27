import { Clapperboard, Crown, MoreVertical, Play, ShieldCheck, UserX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { can } from '../lib/permissions';
import type { RoomActions } from '../lib/useRoom';
import type { RoomMeta, User } from '../types';
import { Avatar } from './Avatar';

interface Props {
  meta: RoomMeta;
  userId: string;
  actions: RoomActions;
  onOpenPermissions: () => void;
}

export function PeoplePanel({ meta, userId, actions, onOpenPermissions }: Props) {
  const isHost = meta.hostId === userId;
  const online = meta.users.filter((u) => u.online).length;

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-xs text-zinc-500">
          {online} online · {meta.users.length} in room
        </span>
        {isHost && (
          <button onClick={onOpenPermissions} className="flex items-center gap-1 py-1 text-xs font-medium text-violet-300 hover:text-violet-200">
            <ShieldCheck className="size-3.5" /> Permissions
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {meta.users.map((u) => (
          <PersonRow key={u.id} user={u} meta={meta} me={userId} isHost={isHost} actions={actions} />
        ))}
      </ul>
    </div>
  );
}

function PersonRow({ user, meta, me, isHost, actions }: { user: User; meta: RoomMeta; me: string; isHost: boolean; actions: RoomActions }) {
  const [menu, setMenu] = useState(false);
  const isThisHost = meta.hostId === user.id;
  const canPlay = can(meta, user.id, 'playback');
  const canMedia = can(meta, user.id, 'media');
  const showMenu = isHost && user.id !== me;

  return (
    <li className={`group relative flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-white/[0.04] ${user.online ? '' : 'opacity-50'}`}>
      <Avatar name={user.name} color={user.color} online={user.online} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{user.name}</span>
          {user.id === me && <span className="text-[10px] text-zinc-500">(you)</span>}
          {isThisHost && (
            <span className="flex items-center gap-0.5 rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              <Crown className="size-3" /> Host
            </span>
          )}
        </div>
        <div className="mt-0.5 flex gap-1.5">
          {canPlay && <Badge icon={<Play className="size-2.5" />} label="Controls" />}
          {canMedia && <Badge icon={<Clapperboard className="size-2.5" />} label="Change video" />}
          {!canPlay && !canMedia && <span className="text-[11px] text-zinc-500">Watching</span>}
        </div>
      </div>

      {showMenu && (
        <div className="relative">
          <button onClick={() => setMenu((m) => !m)} className="grid size-10 place-items-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white sm:size-8" aria-label={`Manage ${user.name}`}>
            <MoreVertical className="size-4" />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div className="animate-pop-in absolute top-9 right-0 z-50 w-56 overflow-hidden rounded-xl border border-white/10 bg-ink-800/95 p-1 shadow-2xl backdrop-blur">
                <MenuToggle
                  label="Can play / pause / seek"
                  checked={user.grants.playback}
                  disabled={meta.permissions.playback !== 'custom'}
                  onChange={(v) => actions.setGrant(user.id, 'playback', v)}
                />
                <MenuToggle
                  label="Can change the video"
                  checked={user.grants.media}
                  disabled={meta.permissions.media !== 'custom'}
                  onChange={(v) => actions.setGrant(user.id, 'media', v)}
                />
                {(meta.permissions.playback !== 'custom' || meta.permissions.media !== 'custom') && (
                  <p className="px-3 pb-1 text-[10px] leading-snug text-zinc-500">Per-person toggles apply when a permission is set to “Selected people”.</p>
                )}
                <div className="my-1 h-px bg-white/10" />
                <button
                  onClick={() => {
                    actions.transferHost(user.id);
                    setMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-zinc-200 hover:bg-white/10"
                >
                  <Crown className="size-4 text-amber-300" /> Make host
                </button>
                <button
                  onClick={() => {
                    if (confirm(`Remove ${user.name} from the room?`)) actions.kick(user.id);
                    setMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-300 hover:bg-rose-500/10"
                >
                  <UserX className="size-4" /> Remove from room
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Badge({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1 rounded-md bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
      {icon} {label}
    </span>
  );
}

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500' : 'bg-white/15'}`}
    >
      <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}

function MenuToggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${disabled ? 'text-zinc-500' : 'text-zinc-200'}`}>
      {label}
      <Toggle checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  );
}
