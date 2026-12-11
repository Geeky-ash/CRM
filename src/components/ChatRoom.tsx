'use client';

import { Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface ChatMessage {
  id: string;
  content: string;
  createdAt: string;
  senderId: string | null;
  sender: { name: string } | null;
}

/** A chat room: polls for new messages every few seconds while the tab is visible. */
export function ChatRoom({ channelId, meId, initial, timeZone }: { channelId: string; meId: string; initial: ChatMessage[]; timeZone: string }) {
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const last = useRef(initial.at(-1)?.createdAt ?? new Date(0).toISOString());

  const merge = useCallback((rows: ChatMessage[]) => {
    if (!rows.length) return;
    setMessages((ms) => {
      const seen = new Set(ms.map((m) => m.id));
      const next = [...ms, ...rows.filter((r) => !seen.has(r.id))];
      last.current = next.at(-1)!.createdAt;
      return next;
    });
  }, []);

  useEffect(() => {
    setMessages(initial);
    last.current = initial.at(-1)?.createdAt ?? new Date(0).toISOString();
  }, [channelId, initial]);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/api/chat/channels/${channelId}/messages?after=${encodeURIComponent(last.current)}`);
        const body = await res.json();
        if (!stop && body.ok) merge(body.data);
      } catch {}
    };
    const t = setInterval(tick, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [channelId, merge]);

  // A block body on purpose: newer browsers return a Promise from scrollIntoView, and an effect
  // must return nothing or a cleanup function.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch(`/api/chat/channels/${channelId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) });
      const body = await res.json();
      if (!body.ok) throw new Error(body.error);
      setText('');
      merge([body.data]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send.');
    } finally {
      setSending(false);
    }
  }

  const time = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const day = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 space-y-1 overflow-y-auto px-5 py-4" aria-live="polite">
        {messages.length === 0 && <p className="py-16 text-center text-sm text-slate-500">No messages yet. Say hello.</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || day(prev.createdAt) !== day(m.createdAt);
          const grouped = prev && !newDay && prev.senderId === m.senderId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60_000;
          const mine = m.senderId === meId;
          return (
            <div key={m.id}>
              {newDay && <p className="my-3 text-center text-xs font-medium text-slate-400">{day(m.createdAt)}</p>}
              <div className={`flex ${mine ? 'justify-end' : 'justify-start'} ${grouped ? '' : 'mt-3'}`}>
                <div className="max-w-[75%]">
                  {!grouped && (
                    <p className={`mb-0.5 text-xs text-slate-500 ${mine ? 'text-right' : ''}`}>
                      {mine ? 'You' : (m.sender?.name ?? 'Former member')} · {time(m.createdAt)}
                    </p>
                  )}
                  <p className={`rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${mine ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-slate-100 text-slate-800'}`}>{m.content}</p>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 p-3">
        <label htmlFor="msg" className="sr-only">
          Message
        </label>
        <textarea
          id="msg"
          rows={1}
          className="input max-h-40 min-h-10 flex-1 resize-none"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Write a message. Enter sends, Shift+Enter adds a line. @name mentions."
        />
        <button className="btn-primary h-10 px-3" disabled={sending || !text.trim()} aria-label="Send">
          <Send className="h-4 w-4" aria-hidden />
        </button>
      </form>
      {error && <p className="px-4 pb-2 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
