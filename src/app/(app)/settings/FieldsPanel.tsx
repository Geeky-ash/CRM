'use client';

import { useState } from 'react';
import { Feedback, useSave } from '@/components/useSave';
import type { Terminology } from '@/lib/terminology';

interface Field {
  id: string;
  entity: 'LEAD' | 'CLIENT' | 'PROJECT';
  label: string;
  type: string;
  options: string[];
  required: boolean;
  showInList: boolean;
}

const TYPES = [
  ['TEXT', 'Short text'],
  ['LONG_TEXT', 'Long text'],
  ['NUMBER', 'Number'],
  ['MONEY', 'Amount'],
  ['DATE', 'Date'],
  ['SELECT', 'Dropdown'],
  ['MULTI_SELECT', 'Multiple choice'],
  ['CHECKBOX', 'Yes / no'],
  ['PHONE', 'Phone'],
  ['EMAIL', 'Email'],
  ['URL', 'Link'],
] as const;

export function FieldsPanel({ fields, terms }: { fields: Field[]; terms: Terminology }) {
  const entities = [
    { id: 'LEAD', label: terms.lead.many },
    { id: 'CLIENT', label: terms.client.many },
    { id: 'PROJECT', label: terms.project.many },
  ] as const;
  const [entity, setEntity] = useState<Field['entity']>('LEAD');
  const [type, setType] = useState('TEXT');
  const add = useSave();
  const archive = useSave();
  const typeLabel = (t: string) => TYPES.find(([v]) => v === t)?.[1] ?? t;
  const needsOptions = type === 'SELECT' || type === 'MULTI_SELECT';

  async function onAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const f = new FormData(formEl);
    const result = await add.run('/api/custom-fields', 'POST', {
      entity,
      type,
      label: f.get('label'),
      options: needsOptions
        ? String(f.get('options') || '')
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
        : [],
      required: f.get('required') === 'on',
      showInList: f.get('showInList') === 'on',
    });
    if (result) formEl.reset();
  }

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        {entities.map((e) => (
          <button
            key={e.id}
            onClick={() => setEntity(e.id)}
            className={entity === e.id ? 'btn-primary' : 'btn-secondary'}
          >
            {e.label}
          </button>
        ))}
      </div>

      <section className="card divide-y divide-slate-100">
        {fields.filter((f) => f.entity === entity).length === 0 && <p className="p-6 text-sm text-slate-500">No extra fields yet.</p>}
        {fields
          .filter((f) => f.entity === entity)
          .map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-4 px-6 py-3">
              <div>
                <div className="text-sm font-medium">
                  {f.label}
                  {f.required && <span className="ml-1 text-rose-500">*</span>}
                </div>
                <div className="text-xs text-slate-500">
                  {typeLabel(f.type)}
                  {f.options.length > 0 && ` · ${f.options.join(', ')}`}
                  {f.showInList && ' · shown in list'}
                </div>
              </div>
              <button className="text-xs text-rose-600 hover:underline" disabled={archive.pending} onClick={() => archive.run(`/api/custom-fields/${f.id}`, 'DELETE')}>
                Remove
              </button>
            </div>
          ))}
      </section>

      <form onSubmit={onAdd} className="card grid gap-4 p-6 sm:grid-cols-2">
        <h2 className="text-base font-semibold sm:col-span-2">Add a field</h2>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Label</span>
          <input name="label" required className="input mt-1" />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Type</span>
          <select className="input mt-1" value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {needsOptions && (
          <label className="block sm:col-span-2">
            <span className="text-sm font-medium text-slate-700">Options (comma separated)</span>
            <input name="options" required className="input mt-1" placeholder="Option A, Option B" />
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="required" /> Required
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="showInList" /> Show as a column in the list
        </label>
        <div className="flex items-center gap-4 sm:col-span-2">
          <button className="btn-primary" disabled={add.pending}>
            {add.pending ? 'Adding…' : 'Add field'}
          </button>
          <Feedback error={add.error || archive.error} saved={add.saved} savedText="Field added." />
        </div>
      </form>
    </div>
  );
}
