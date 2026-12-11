'use client';

import { Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface Line {
  role: 'visitor' | 'assistant';
  text: string;
}

/** The visitor side of the website chat. Keeps the conversation id in sessionStorage. */
export function ChatWidget({ slug, company, greeting, color }: { slug: string; company: string; greeting: string; color: string }) {
  const key = `crm-chat:${slug}`;
  const [lines, setLines] = useState<Line[]>([{ role: 'assistant', text: greeting }]);
  const [inquiryId, setInquiryId] = useState<string | undefined>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { id: string; lines: Line[] } | null;
      if (saved?.id) {
        setInquiryId(saved.id);
        setLines(saved.lines);
      }
    } catch {}
  }, [key]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines, busy]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    const next = [...lines, { role: 'visitor' as const, text: message }];
    setLines(next);
    setText('');
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/public/chat/${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inquiryId, message }) });
      const body = await res.json();
      if (!body.ok) throw new Error(body.error);
      const done = [...next, { role: 'assistant' as const, text: body.data.reply }];
      setLines(done);
      setInquiryId(body.data.inquiryId);
      sessionStorage.setItem(key, JSON.stringify({ id: body.data.inquiryId, lines: done }));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not send. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-dvh flex-col bg-white text-sm">
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: color }}>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-white/20 font-semibold">{company.charAt(0)}</span>
        <div>
          <p className="font-semibold">{company}</p>
          <p className="text-xs text-white/80">Usually replies in seconds</p>
        </div>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4" aria-live="polite">
        {lines.map((l, i) => (
          <p key={i} className={`max-w-[85%] rounded-2xl px-3.5 py-2 whitespace-pre-wrap ${l.role === 'visitor' ? 'ml-auto rounded-br-sm text-white' : 'rounded-bl-sm bg-white shadow-sm ring-1 ring-slate-200'}`} style={l.role === 'visitor' ? { background: color } : undefined}>
            {l.text}
          </p>
        ))}
        {busy && (
          <p className="w-14 rounded-2xl rounded-bl-sm bg-white px-3.5 py-2 text-slate-400 shadow-sm ring-1 ring-slate-200" aria-label="Typing">
            •••
          </p>
        )}
        {error && <p className="text-center text-xs text-rose-600">{error}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-slate-200 p-3">
        <label htmlFor="chat-input" className="sr-only">
          Your message
        </label>
        <input id="chat-input" className="input flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your question…" maxLength={1000} autoComplete="off" />
        <button className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white disabled:opacity-50" style={{ background: color }} disabled={busy || !text.trim()} aria-label="Send">
          <Send className="h-4 w-4" aria-hidden />
        </button>
      </form>
    </div>
  );
}
