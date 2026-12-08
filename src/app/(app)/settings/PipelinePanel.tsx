'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Feedback, useSave } from '@/components/useSave';

interface Stage {
  id?: string;
  name: string;
  kind: 'OPEN' | 'WON' | 'LOST';
  probability: number;
  count?: number;
}

interface Pipeline {
  id: string;
  name: string;
  stages: Stage[];
}

export function PipelinePanel({ pipelines, leadTerm }: { pipelines: Pipeline[]; leadTerm: string }) {
  return (
    <div className="space-y-6">
      {pipelines.map((p) => (
        // Re-mount after a save so new stages pick up their ids from the server.
        <PipelineEditor key={`${p.id}:${p.stages.map((s) => s.id).join(',')}`} pipeline={p} leadTerm={leadTerm} />
      ))}
    </div>
  );
}

function PipelineEditor({ pipeline, leadTerm }: { pipeline: Pipeline; leadTerm: string }) {
  const [stages, setStages] = useState<Stage[]>(pipeline.stages);
  const { run, pending, error, saved } = useSave();

  const update = (i: number, patch: Partial<Stage>) => setStages((s) => s.map((st, j) => (j === i ? { ...st, ...patch } : st)));
  const move = (i: number, by: number) =>
    setStages((s) => {
      const next = [...s];
      const [item] = next.splice(i, 1);
      next.splice(i + by, 0, item);
      return next;
    });

  return (
    <section className="card p-6">
      <h2 className="text-base font-semibold">{pipeline.name}</h2>
      <p className="mt-1 text-sm text-slate-500">
        The steps your {leadTerm.toLowerCase()} move through. You need at least one open, one won and one lost stage.
      </p>
      <div className="mt-4 space-y-2">
        {stages.map((s, i) => (
          <div key={s.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2">
            <input className="input max-w-64 flex-1" value={s.name} onChange={(e) => update(i, { name: e.target.value })} aria-label="Stage name" />
            <select className="input w-28" value={s.kind} onChange={(e) => update(i, { kind: e.target.value as Stage['kind'] })} aria-label="Stage type">
              <option value="OPEN">Open</option>
              <option value="WON">Won</option>
              <option value="LOST">Lost</option>
            </select>
            <label className="flex items-center gap-1 text-xs text-slate-500">
              <input
                className="input w-16"
                type="number"
                min={0}
                max={100}
                value={s.probability}
                onChange={(e) => update(i, { probability: Number(e.target.value) })}
                aria-label="Win probability"
              />
              %
            </label>
            <span className="w-20 text-xs text-slate-400">{s.count ? `${s.count} records` : ''}</span>
            <button type="button" className="btn-secondary p-1.5" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="btn-secondary p-1.5" disabled={i === stages.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="btn-secondary p-1.5 text-rose-600"
              disabled={Boolean(s.count)}
              title={s.count ? 'Move its records first' : 'Remove'}
              onClick={() => setStages((st) => st.filter((_, j) => j !== i))}
              aria-label="Remove stage"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="btn-secondary mt-3"
        onClick={() => setStages((s) => {
          const firstClosed = s.findIndex((x) => x.kind !== 'OPEN');
          const at = firstClosed === -1 ? s.length : firstClosed;
          return [...s.slice(0, at), { name: 'New stage', kind: 'OPEN', probability: 50 }, ...s.slice(at)];
        })}
      >
        <Plus className="h-4 w-4" /> Add stage
      </button>
      <div className="mt-4 flex items-center gap-4">
        <button
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            run(`/api/pipelines/${pipeline.id}/stages`, 'PUT', {
              stages: stages.map(({ id, name, kind, probability }) => ({ id, name, kind, probability })),
            })
          }
        >
          {pending ? 'Saving…' : 'Save pipeline'}
        </button>
        <Feedback error={error} saved={saved} />
      </div>
    </section>
  );
}
