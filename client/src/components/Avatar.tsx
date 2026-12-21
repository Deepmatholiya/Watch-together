interface Props {
  name: string;
  color: string;
  size?: 'sm' | 'md';
  online?: boolean;
  ring?: boolean;
}

export function Avatar({ name, color, size = 'md', online, ring }: Props) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const dim = size === 'sm' ? 'size-7 text-[11px]' : 'size-9 text-xs';
  return (
    <span className="relative inline-flex shrink-0">
      <span
        className={`${dim} grid place-items-center rounded-full font-bold text-ink-950 ${ring ? 'ring-2 ring-ink-900' : ''}`}
        style={{ background: `linear-gradient(135deg, ${color}, ${color}bb)` }}
        title={name}
      >
        {initials || '?'}
      </span>
      {online !== undefined && (
        <span
          className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-ink-900 ${online ? 'bg-emerald-400' : 'bg-zinc-500'}`}
        />
      )}
    </span>
  );
}
