import { useRef, useState, type PointerEvent } from 'react';

interface Props {
  value: number;
  max: number;
  onChange?: (v: number) => void;
  onCommit?: (v: number) => void;
  disabled?: boolean;
  className?: string;
  label: string;
  /** Optional text shown in a bubble above the thumb while hovering/dragging. */
  format?: (v: number) => string;
}

/** A pointer-driven slider that only "commits" when you let go — so a drag sends one seek, not hundreds. */
export function Slider({ value, max, onChange, onCommit, disabled, className = '', label, format }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const shown = drag ?? value;
  const pct = max > 0 ? Math.min(100, Math.max(0, (shown / max) * 100)) : 0;

  const valueAt = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * max;
  };

  const down = (e: PointerEvent) => {
    if (disabled || max <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = valueAt(e.clientX);
    setDrag(v);
    onChange?.(v);
  };
  const move = (e: PointerEvent) => {
    if (max <= 0) return;
    const v = valueAt(e.clientX);
    setHover(v);
    if (drag !== null) {
      setDrag(v);
      onChange?.(v);
    }
  };
  const up = (e: PointerEvent) => {
    if (drag === null) return;
    const v = valueAt(e.clientX);
    setDrag(null);
    onCommit?.(v);
  };

  const bubbleValue = drag ?? hover;
  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(shown)}
      aria-disabled={disabled}
      className={`group relative flex h-4 touch-none items-center select-none ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'} ${className}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
    >
      <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/20 transition-[height] group-hover:h-1.5">
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400" style={{ width: `${pct}%` }} />
      </div>
      {!disabled && (
        <div
          className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md transition-transform ${drag !== null ? 'scale-110' : 'scale-0 group-hover:scale-100'}`}
          style={{ left: `${pct}%` }}
        />
      )}
      {format && bubbleValue !== null && max > 0 && (
        <div
          className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums"
          style={{ left: `${(bubbleValue / max) * 100}%` }}
        >
          {format(bubbleValue)}
        </div>
      )}
    </div>
  );
}
