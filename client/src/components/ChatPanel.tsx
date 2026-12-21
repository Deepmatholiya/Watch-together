import { MessageCircle, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage } from '../types';
import { Avatar } from './Avatar';

interface Props {
  messages: ChatMessage[];
  userId: string;
  onSend: (text: string) => void;
}

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function ChatPanel({ messages, userId, onSend }: Props) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
    stickToBottom.current = true;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center text-sm text-zinc-500">
            <MessageCircle className="size-7 text-zinc-600" />
            Say hi to the room 👋
          </div>
        )}
        {messages.map((m, i) => {
          if (m.kind === 'system')
            return (
              <div key={m.id} className="py-1 text-center text-[11px] text-zinc-500">
                {m.text}
              </div>
            );
          const prev = messages[i - 1];
          const grouped = prev && prev.kind === 'user' && prev.userId === m.userId && m.ts - prev.ts < 120_000;
          const mine = m.userId === userId;
          return (
            <div key={m.id} className={`flex gap-2.5 ${grouped ? '' : 'pt-2'}`}>
              <div className="w-7 shrink-0">{!grouped && <Avatar name={m.name ?? '?'} color={m.color ?? '#888'} size="sm" />}</div>
              <div className="min-w-0 flex-1">
                {!grouped && (
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold" style={{ color: m.color }}>
                      {m.name}
                      {mine && <span className="ml-1 text-[10px] font-normal text-zinc-500">(you)</span>}
                    </span>
                    <span className="text-[10px] text-zinc-600">{time(m.ts)}</span>
                  </div>
                )}
                <p className="text-sm break-words whitespace-pre-wrap text-zinc-200">{m.text}</p>
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={submit} className="flex gap-2 border-t border-white/[0.06] p-3">
        <input className="input" placeholder="Send a message…" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <button className="btn-primary shrink-0 px-3" disabled={!text.trim()} aria-label="Send">
          <SendHorizontal className="size-4" />
        </button>
      </form>
    </div>
  );
}
