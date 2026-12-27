import { Play } from 'lucide-react';

export function Logo({ onClick, compact }: { onClick?: () => void; compact?: boolean }) {
  return (
    <button onClick={onClick} className="group flex items-center gap-2.5" aria-label="WatchTogether home">
      <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-lg shadow-fuchsia-500/25 transition group-hover:rotate-[-6deg]">
        <Play className="size-4 translate-x-px fill-white text-white" />
      </span>
      <span className={`text-lg font-bold tracking-tight ${compact ? 'hidden sm:inline' : ''}`}>
        Watch<span className="text-gradient">Together</span>
      </span>
    </button>
  );
}
