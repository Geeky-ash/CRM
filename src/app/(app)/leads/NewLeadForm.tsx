'use client';

import { Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useSave } from '@/components/useSave';
import { useShake } from '@/components/useShake';

interface FieldDef {
  key: string;
  label: string;
  type: string;
  options: string[];
  required: boolean;
}

const INPUT_TYPES: Record<string, string> = {
  NUMBER: 'number',
  MONEY: 'text',
  DATE: 'date',
  PHONE: 'tel',
  EMAIL: 'email',
  URL: 'url',
};

export function NewLeadForm(props: {
  term: string;
  currency: string;
  stages: { id: string; name: string }[];
  sources: { value: string; label: string }[];
  members: { id: string; name: string }[];
  fields: FieldDef[];
}) {
  const [open, setOpen] = useState(false);
  const { run, pending, error, fieldErrors } = useSave();
  const actions = useShake<HTMLDivElement>();
  const firstField = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const hasError = Boolean(error) || Object.keys(fieldErrors).length > 0;

  function toggle(next: boolean) {
    setOpen(next);
    // Focus the first field once the panel is no longer inert.
    if (next) requestAnimationFrame(() => firstField.current?.focus());
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const body: Record<string, unknown> = {};
    const customFields: Record<string, unknown> = {};
    for (const [name, value] of form.entries()) {
      if (name.startsWith('cf:')) continue;
      body[name] = value;
    }
    for (const f of props.fields) {
      const name = `cf:${f.key}`;
      if (f.type === 'MULTI_SELECT') customFields[f.key] = form.getAll(name);
      else if (f.type === 'CHECKBOX') customFields[f.key] = form.get(name) === 'on';
      else customFields[f.key] = form.get(name) ?? '';
    }
    body.customFields = customFields;
    const created = await run('/api/leads', 'POST', body);
    if (created) {
      formEl.reset();
      setOpen(false);
    } else {
      actions.shake();
    }
  }

  const err = (name: string) => fieldErrors[name]?.[0] && <span className="text-xs text-rose-600">{fieldErrors[name][0]}</span>;

  return (
    <div className="t-acc mb-4" data-open={String(open)}>
      <button className="btn-primary" aria-expanded={open} aria-controls={panelId} onClick={() => toggle(!open)}>
        <Plus className="h-4 w-4" /> New {props.term.toLowerCase()}
      </button>
      <div className="t-acc-panel" id={panelId} inert={!open}>
        <div className="t-acc-panel-inner">
          <form
            onSubmit={onSubmit}
            onInvalidCapture={() => actions.shake()}
            className={`t-input-wrap card mt-4 mb-2 grid gap-4 p-5 sm:grid-cols-2 ${hasError ? 'is-error' : ''}`}
          >
            <label className="block">
              <span className="text-sm font-medium">Name *</span>
              <input ref={firstField} name="name" required className="input mt-1" />
              {err('name')}
            </label>
            <label className="block">
              <span className="text-sm font-medium">Company</span>
              <input name="company" className="input mt-1" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input name="email" type="email" className="input mt-1" />
              {err('email')}
            </label>
            <label className="block">
              <span className="text-sm font-medium">Phone</span>
              <input name="phone" className="input mt-1" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Value ({props.currency})</span>
              <input name="dealValue" inputMode="decimal" placeholder="0" className="input mt-1" />
              {err('dealValue')}
            </label>
            <label className="block">
              <span className="text-sm font-medium">Source</span>
              <select name="source" className="input mt-1" defaultValue="MANUAL">
                {props.sources.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium">Stage</span>
              <select name="stageId" className="input mt-1" defaultValue={props.stages[0]?.id}>
                {props.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {props.members.length > 0 && (
              <label className="block">
                <span className="text-sm font-medium">Owner</span>
                <select name="assignedToId" className="input mt-1" defaultValue="">
                  <option value="">Auto-assign</option>
                  {props.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {props.fields.map((f) => (
              <CustomInput key={f.key} def={f} error={err(`customFields.${f.key}`)} />
            ))}

            <label className="block sm:col-span-2">
              <span className="text-sm font-medium">Requirements / notes</span>
              <textarea name="requirements" rows={3} className="input mt-1" />
            </label>
            <p className="t-error-msg text-sm text-rose-600 sm:col-span-2" role="alert">
              {error}
            </p>
            <div ref={actions.ref} className="t-input flex gap-2 sm:col-span-2">
              <button type="submit" className="btn-primary" disabled={pending}>
                {pending ? 'Saving…' : `Create ${props.term.toLowerCase()}`}
              </button>
              <button type="button" className="btn-secondary" onClick={() => toggle(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function CustomInput({ def, error }: { def: FieldDef; error: React.ReactNode }) {
  const name = `cf:${def.key}`;
  const label = (
    <span className="text-sm font-medium">
      {def.label}
      {def.required && ' *'}
    </span>
  );

  if (def.type === 'CHECKBOX') {
    return (
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" name={name} /> {def.label}
        {error}
      </label>
    );
  }
  if (def.type === 'MULTI_SELECT') {
    return (
      <fieldset className="block">
        <legend>{label}</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {def.options.map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name={name} value={o} /> {o}
            </label>
          ))}
        </div>
        {error}
      </fieldset>
    );
  }
  return (
    <label className={def.type === 'LONG_TEXT' ? 'block sm:col-span-2' : 'block'}>
      {label}
      {def.type === 'SELECT' ? (
        <select name={name} required={def.required} className="input mt-1" defaultValue="">
          <option value="">Choose…</option>
          {def.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : def.type === 'LONG_TEXT' ? (
        <textarea name={name} required={def.required} rows={2} className="input mt-1" />
      ) : (
        <input
          name={name}
          type={INPUT_TYPES[def.type] ?? 'text'}
          inputMode={def.type === 'MONEY' ? 'decimal' : undefined}
          required={def.required}
          className="input mt-1"
        />
      )}
      {error}
    </label>
  );
}
