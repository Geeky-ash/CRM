'use client';

import { useState } from 'react';
import { Feedback, useSave } from '@/components/useSave';

interface ModuleOption {
  key: string;
  label: string;
  description: string;
  locked: boolean;
  inPlan: boolean;
}

export function ModulesForm({ modules, enabled }: { modules: ModuleOption[]; enabled: string[] }) {
  const [selected, setSelected] = useState(() => new Set(enabled));
  const { run, pending, error, saved } = useSave();

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="card p-6">
      <p className="text-sm text-slate-500">Switch off what your company does not use; it disappears for everyone.</p>
      <ul className="mt-4 divide-y divide-slate-100">
        {modules.map((m) => {
          const on = m.locked || selected.has(m.key);
          return (
            <li key={m.key} className="flex items-center justify-between gap-4 py-3">
              <div>
                <div className="text-sm font-medium">
                  {m.label}
                  {!m.inPlan && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">Upgrade</span>}
                </div>
                <div className="text-xs text-slate-500">{m.description}</div>
              </div>
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={on && m.inPlan}
                disabled={m.locked || !m.inPlan}
                onChange={() => toggle(m.key)}
                aria-label={`Enable ${m.label}`}
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex items-center gap-4">
        <button
          className="btn-primary"
          disabled={pending}
          onClick={() => run('/api/org', 'PATCH', { enabledModules: modules.filter((m) => m.inPlan && (m.locked || selected.has(m.key))).map((m) => m.key) })}
        >
          {pending ? 'Saving…' : 'Save modules'}
        </button>
        <Feedback error={error} saved={saved} />
      </div>
    </div>
  );
}
