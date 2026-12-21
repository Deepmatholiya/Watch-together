import { Check, Clapperboard, Copy, FileVideo, Link2, Loader2, LogOut, MessageCircle, Pencil, ShieldCheck, Users, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { ChatPanel } from '../components/ChatPanel';
import { Logo } from '../components/Logo';
import { YoutubeIcon } from '../components/YoutubeIcon';
import { PeoplePanel } from '../components/PeoplePanel';
import { PermissionsModal } from '../components/PermissionsModal';
import { SourcePicker } from '../components/SourcePicker';
import { VideoStage } from '../components/VideoStage';
import { getSavedName, saveName } from '../lib/identity';
import { formatBytes, mediaTitle } from '../lib/media';
import { can, MODE_LABEL } from '../lib/permissions';
import { navigate } from '../lib/router';
import { toast } from '../lib/toast';
import { useRoom } from '../lib/useRoom';
import type { MediaInput } from '../types';

const REACTIONS = ['❤️', '😂', '😮', '👏', '🔥', '😢'];

export function RoomPage({ roomId }: { roomId: string }) {
  const [name, setName] = useState(getSavedName);
  // Coming from the home page we already have a name and a click (needed for autoplay), so skip the gate.
  const [joined, setJoined] = useState(() => Boolean(getSavedName()) && Boolean((window.history.state as { autoJoin?: boolean } | null)?.autoJoin));

  if (!joined) {
    return (
      <JoinGate
        roomId={roomId}
        name={name}
        setName={setName}
        onJoin={() => {
          saveName(name.trim());
          setName(name.trim());
          setJoined(true);
        }}
      />
    );
  }
  return <RoomView roomId={roomId} name={name} onRename={setName} />;
}

function JoinGate({ roomId, name, setName, onJoin }: { roomId: string; name: string; setName: (n: string) => void; onJoin: () => void }) {
  const ok = name.trim().length > 0;
  return (
    <div className="bg-aurora flex min-h-full flex-col">
      <header className="px-4 py-5 sm:px-6">
        <Logo onClick={() => navigate('/')} />
      </header>
      <main className="grid flex-1 place-items-center px-4 pb-16">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) onJoin();
          }}
          className="card animate-pop-in w-full max-w-sm p-6 text-center shadow-2xl shadow-black/40 sm:p-8"
        >
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-lg shadow-fuchsia-500/25">
            <Users className="size-6 text-white" />
          </div>
          <h1 className="mt-4 text-xl font-bold">You’re invited to watch</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Room <span className="font-mono text-zinc-200">{roomId}</span>
          </p>
          <input className="input mt-6 text-center" placeholder="Your name" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className="btn-primary mt-3 w-full py-3" disabled={!ok}>
            Join room
          </button>
        </form>
      </main>
    </div>
  );
}

function RoomView({ roomId, name, onRename }: { roomId: string; name: string; onRename: (n: string) => void }) {
  const room = useRoom(roomId, name);
  const { status, error, meta, media, playback, messages, userId, actions } = room;
  const [tab, setTab] = useState<'chat' | 'people'>('chat');
  const [permsOpen, setPermsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [unread, setUnread] = useState(0);

  // ---- local file handling (each viewer picks their own copy) ----
  const [localFile, setLocalFile] = useState<{ file: File; pickedFor: number | 'pending' } | null>(null);
  const localUrl = useMemo(() => (localFile ? URL.createObjectURL(localFile.file) : null), [localFile]);
  useEffect(() => () => void (localUrl && URL.revokeObjectURL(localUrl)), [localUrl]);

  const fileMatches =
    media?.type === 'file' &&
    localFile &&
    ((localFile.file.name === media.name && localFile.file.size === media.size) || localFile.pickedFor === media.setAt);
  const usableLocalUrl = fileMatches ? localUrl : null;
  const fileMismatch =
    media?.type === 'file' && localFile && fileMatches && (localFile.file.name !== media.name || localFile.file.size !== media.size)
      ? `Heads up: your file (${localFile.file.name}, ${formatBytes(localFile.file.size)}) differs from the one being played. Sync may be off if it’s a different cut.`
      : null;

  // ---- unread chat badge ----
  const seenCount = useRef(messages.length);
  useEffect(() => {
    const added = messages.length - seenCount.current;
    seenCount.current = messages.length;
    if (tab !== 'chat' && added > 0) setUnread((u) => u + added);
  }, [messages.length, tab]);
  useEffect(() => {
    if (tab === 'chat') setUnread(0);
  }, [tab]);

  // ---- permissions ----
  const host = meta?.users.find((u) => u.id === meta.hostId);
  const isHost = meta?.hostId === userId;
  const canPlayback = can(meta, userId, 'playback');
  const canMedia = can(meta, userId, 'media');
  const hint = (cap: 'playback' | 'media') =>
    meta?.permissions[cap] === 'host'
      ? `Only the host (${host?.name ?? 'host'}) can ${cap === 'playback' ? 'control playback' : 'change the video'} right now.`
      : `The host hasn’t given you permission to ${cap === 'playback' ? 'control playback' : 'change the video'}.`;

  // Let people know when their playback permission changes.
  const prevCanPlayback = useRef<boolean | null>(null);
  useEffect(() => {
    if (!meta) return;
    if (prevCanPlayback.current !== null && prevCanPlayback.current !== canPlayback && !isHost)
      toast(canPlayback ? 'You can now control playback 🎮' : 'The host limited playback controls', 'info');
    prevCanPlayback.current = canPlayback;
  }, [meta, canPlayback, isHost]);

  const setMedia = (m: MediaInput) => {
    if (!canMedia) return toast(hint('media'), 'error');
    actions.setMedia(m);
  };
  const pickFileAsSource = (file: File) => {
    if (!canMedia) return toast(hint('media'), 'error');
    setLocalFile({ file, pickedFor: 'pending' });
    actions.setMedia({ type: 'file', name: file.name, size: file.size });
  };
  const pickFileForCurrent = (file: File) => {
    setLocalFile({ file, pickedFor: media?.setAt ?? 'pending' });
  };

  const inviteLink = `${window.location.origin}/r/${roomId}`;
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(`Copy this link: ${inviteLink}`);
    }
  };

  const rename = () => {
    const n = prompt('Your display name', name)?.trim().slice(0, 24);
    if (!n || n === name) return;
    saveName(n);
    onRename(n);
    actions.rename(n);
  };

  if (status === 'error' || status === 'kicked') {
    return (
      <CenterCard
        title={status === 'kicked' ? 'You were removed from the room' : 'Couldn’t join this room'}
        text={status === 'kicked' ? 'The host removed you from this room.' : (error ?? 'Something went wrong.')}
      />
    );
  }
  if (!meta) {
    return (
      <div className="bg-aurora grid min-h-full place-items-center">
        <div className="flex flex-col items-center gap-3 text-zinc-400">
          <Loader2 className="size-8 animate-spin text-violet-300" />
          {status === 'reconnecting' ? 'Can’t reach the server, retrying…' : 'Joining room…'}
        </div>
      </div>
    );
  }

  const online = meta.users.filter((u) => u.online);
  const SourceIcon = media?.type === 'youtube' ? YoutubeIcon : media?.type === 'file' ? FileVideo : Link2;

  return (
    <div className="bg-aurora min-h-full">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-3 py-3 sm:px-5">
          <Logo onClick={() => navigate('/')} />

          <div className="ml-auto flex items-center gap-2">
            {status === 'reconnecting' && (
              <span className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs text-amber-300">
                <WifiOff className="size-3.5" /> Reconnecting…
              </span>
            )}

            <div className="hidden -space-x-2 md:flex">
              {online.slice(0, 5).map((u) => (
                <Avatar key={u.id} name={u.name} color={u.color} size="sm" ring />
              ))}
              {online.length > 5 && (
                <span className="grid size-7 place-items-center rounded-full bg-ink-700 text-[10px] font-semibold ring-2 ring-ink-900">+{online.length - 5}</span>
              )}
            </div>

            <button onClick={copyInvite} className="btn-ghost" title="Copy invite link">
              {copied ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
              <span className="hidden font-mono text-xs sm:inline">{roomId}</span>
              <span className="sm:hidden">Invite</span>
            </button>

            <button onClick={() => setPermsOpen(true)} className="btn-ghost" title="Permissions">
              <ShieldCheck className={`size-4 ${isHost ? 'text-violet-300' : ''}`} />
              <span className="hidden lg:inline">Permissions</span>
            </button>

            <button onClick={rename} className="btn-ghost hidden sm:inline-flex" title="Change your name">
              <Pencil className="size-3.5" /> <span className="max-w-24 truncate">{name}</span>
            </button>

            <button onClick={() => navigate('/')} className="btn-ghost px-2.5" title="Leave room" aria-label="Leave room">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1600px] gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Left: video + info + picker */}
        <div className="min-w-0 space-y-4">
          <VideoStage
            media={media}
            playback={playback}
            canControl={canPlayback}
            controlHint={hint('playback')}
            actions={actions}
            reactions={room.reactions}
            activity={room.activity}
            localFileUrl={usableLocalUrl}
            localFileMismatch={fileMismatch}
            onPickLocalFile={pickFileForCurrent}
          />

          {/* Now playing */}
          <div className="card flex flex-wrap items-center gap-4 p-3 sm:p-4">
            {media?.type === 'youtube' && media.thumbnail ? (
              <img src={media.thumbnail} alt="" className="h-12 w-20 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="grid h-12 w-20 shrink-0 place-items-center rounded-lg bg-white/5">
                {media ? <SourceIcon className="size-5 text-violet-300" /> : <Clapperboard className="size-5 text-zinc-600" />}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">{media ? 'Now playing' : 'Waiting for a video'}</div>
              <div className="truncate font-semibold" title={mediaTitle(media)}>
                {mediaTitle(media)}
              </div>
              {media?.setBy && <div className="text-xs text-zinc-500">Started by {media.setBy}</div>}
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
              {REACTIONS.map((e) => (
                <button key={e} onClick={() => actions.react(e)} className="grid size-9 place-items-center rounded-lg text-xl transition hover:scale-110 hover:bg-white/10 active:scale-95" aria-label={`React ${e}`}>
                  {e}
                </button>
              ))}
            </div>
          </div>

          <SourcePicker canChange={canMedia} lockedHint={hint('media')} onSet={setMedia} onPickFile={pickFileAsSource} />

          <div className="flex flex-wrap gap-2 text-xs text-zinc-500">
            <span className="rounded-full bg-white/[0.04] px-2.5 py-1">Controls: {MODE_LABEL[meta.permissions.playback]}</span>
            <span className="rounded-full bg-white/[0.04] px-2.5 py-1">Change video: {MODE_LABEL[meta.permissions.media]}</span>
            <span className="hidden rounded-full bg-white/[0.04] px-2.5 py-1 sm:inline">Shortcuts: Space play/pause · ←/→ 5s · M mute · F fullscreen</span>
          </div>
        </div>

        {/* Right: chat & people */}
        <aside className="card flex h-[70vh] min-h-[420px] flex-col overflow-hidden lg:sticky lg:top-[84px] lg:h-[calc(100vh-108px)]">
          <div className="flex gap-1 border-b border-white/[0.06] p-2">
            <SideTab active={tab === 'chat'} onClick={() => setTab('chat')} icon={<MessageCircle className="size-4" />} label="Chat" badge={unread} />
            <SideTab active={tab === 'people'} onClick={() => setTab('people')} icon={<Users className="size-4" />} label="People" count={meta.users.length} />
          </div>
          {tab === 'chat' ? (
            <ChatPanel messages={messages} userId={userId} onSend={actions.sendChat} />
          ) : (
            <PeoplePanel meta={meta} userId={userId} actions={actions} onOpenPermissions={() => setPermsOpen(true)} />
          )}
        </aside>
      </main>

      {permsOpen && <PermissionsModal meta={meta} userId={userId} actions={actions} onClose={() => setPermsOpen(false)} />}
    </div>
  );
}

function SideTab({ active, onClick, icon, label, badge, count }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; badge?: number; count?: number }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium transition ${active ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'}`}
    >
      {icon} {label}
      {count !== undefined && <span className="rounded-full bg-white/10 px-1.5 text-[11px]">{count}</span>}
      {!!badge && <span className="rounded-full bg-fuchsia-500 px-1.5 text-[11px] font-semibold text-white">{badge}</span>}
    </button>
  );
}

function CenterCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="bg-aurora grid min-h-full place-items-center p-4">
      <div className="card max-w-sm p-8 text-center">
        <h1 className="text-lg font-bold">{title}</h1>
        <p className="mt-2 text-sm text-zinc-400">{text}</p>
        <button onClick={() => navigate('/')} className="btn-primary mt-6">
          Back to home
        </button>
      </div>
    </div>
  );
}
