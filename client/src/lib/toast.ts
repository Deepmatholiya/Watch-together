import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  type: 'info' | 'success' | 'error';
  text: string;
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string, type: Toast['type'] = 'info') {
  const id = nextId++;
  toasts = [...toasts.slice(-3), { id, type, text }];
  emit();
  setTimeout(() => dismissToast(id), 3500);
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function useToasts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
  );
}
