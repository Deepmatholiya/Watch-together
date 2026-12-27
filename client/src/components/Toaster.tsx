import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { dismissToast, useToasts } from '../lib/toast';

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-[100] flex flex-col items-center gap-2 px-4 sm:top-auto sm:bottom-4">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismissToast(t.id)}
          className="animate-pop-in pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl border border-white/10 bg-ink-800/95 px-4 py-2.5 text-left text-sm text-zinc-100 shadow-2xl shadow-black/50 backdrop-blur"
        >
          {t.type === 'error' ? (
            <XCircle className="size-4 shrink-0 text-rose-400" />
          ) : t.type === 'success' ? (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          ) : (
            <Info className="size-4 shrink-0 text-violet-300" />
          )}
          {t.text}
        </button>
      ))}
    </div>
  );
}
