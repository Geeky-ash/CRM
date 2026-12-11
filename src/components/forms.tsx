'use client';

import { ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';
import { Feedback, useSave } from '@/components/useSave';

export interface Option {
  value: string;
  label: string;
}

export interface FieldSpec {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'tel' | 'number' | 'money' | 'date' | 'datetime-local' | 'time' | 'select' | 'textarea' | 'checkbox' | 'password';
  options?: Option[];
  required?: boolean;
  placeholder?: string;
  defaultValue?: string | number | boolean | null;
  /** Take the full row on wide screens. */
  wide?: boolean;
  hint?: string;
  step?: string;
}

function collect(form: HTMLFormElement, fields: FieldSpec[]) {
  const data = new FormData(form);
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.type === 'checkbox') body[f.name] = data.get(f.name) === 'on';
    else {
      const v = data.get(f.name);
      // datetime-local has no zone: send the browser's own moment as ISO.
      if (f.type === 'datetime-local' && typeof v === 'string' && v) body[f.name] = new Date(v).toISOString();
      else body[f.name] = typeof v === 'string' ? v : undefined;
    }
  }
  return body;
}

export function FieldInput({ field, error }: { field: FieldSpec; error?: string }) {
  const id = useId();
  const common = {
    id,
    name: field.name,
    required: field.required,
    placeholder: field.placeholder,
    className: 'input mt-1',
    'aria-invalid': error ? true : undefined,
  };
  const dv = field.defaultValue === null || field.defaultValue === undefined ? undefined : String(field.defaultValue);
  let control: React.ReactNode;
  if (field.type === 'select') {
    control = (
      <select {...common} defaultValue={dv ?? ''}>
        {!field.required && <option value="">—</option>}
        {field.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'textarea') {
    control = <textarea {...common} rows={3} defaultValue={dv} />;
  } else if (field.type === 'checkbox') {
    return (
      <label className={`flex items-center gap-2 pt-6 text-sm text-slate-700 ${field.wide ? 'sm:col-span-2' : ''}`}>
        <input type="checkbox" name={field.name} defaultChecked={Boolean(field.defaultValue)} className="h-4 w-4 rounded border-slate-300" />
        {field.label}
      </label>
    );
  } else {
    const type = field.type === 'money' ? 'text' : (field.type ?? 'text');
    control = (
      <input
        {...common}
        type={type}
        inputMode={field.type === 'money' || field.type === 'number' ? 'decimal' : undefined}
        step={field.step ?? (field.type === 'number' ? 'any' : undefined)}
        defaultValue={dv}
      />
    );
  }
  return (
    <label htmlFor={id} className={`block ${field.wide ? 'sm:col-span-2' : ''}`}>
      <span className="text-sm font-medium text-slate-700">
        {field.label}
        {field.required && <span className="text-rose-500"> *</span>}
      </span>
      {control}
      {error ? <span className="mt-1 block text-xs text-rose-600">{error}</span> : field.hint && <span className="mt-1 block text-xs text-slate-500">{field.hint}</span>}
    </label>
  );
}

/**
 * A JSON form built from field specs: posts to `action`, shows field errors from the API and
 * refreshes the page. With `toggleLabel` it sits behind a button and opens as an accordion.
 */
export function QuickForm(props: {
  action: string;
  method?: string;
  fields: FieldSpec[];
  submitLabel: string;
  toggleLabel?: string;
  /** Navigate after success; ":id" is replaced with the created record's id. */
  redirectTo?: string;
  extra?: Record<string, unknown>;
  savedText?: string;
  className?: string;
  columns?: 1 | 2 | 3;
  /** Clear the form after saving (default: only for POST). */
  reset?: boolean;
}) {
  const router = useRouter();
  const { run, pending, error, fieldErrors, saved } = useSave();
  const [open, setOpen] = useState(!props.toggleLabel);
  const formRef = useRef<HTMLFormElement>(null);
  const panelId = useId();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const result = await run<{ id?: string }>(props.action, props.method ?? 'POST', { ...collect(form, props.fields), ...props.extra });
    if (!result) return;
    if (props.redirectTo) router.push(props.redirectTo.replace(':id', result.id ?? ''));
    else if (props.reset ?? (props.method ?? 'POST') === 'POST') {
      form.reset();
      if (props.toggleLabel) setOpen(false);
    }
  }

  const cols = props.columns ?? 2;
  const form = (
    <form
      ref={formRef}
      onSubmit={submit}
      className={`grid gap-4 ${cols === 1 ? '' : cols === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'} ${props.toggleLabel ? 'card mt-3 p-5' : ''} ${props.className ?? ''}`}
    >
      {props.fields.map((f) => (
        <FieldInput key={f.name} field={f} error={fieldErrors[f.name]?.[0]} />
      ))}
      <div className={`flex flex-wrap items-center gap-3 ${cols === 1 ? '' : 'sm:col-span-full'}`}>
        <button className="btn-primary" disabled={pending}>
          {pending ? 'Saving…' : props.submitLabel}
        </button>
        {props.toggleLabel && (
          <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
        <Feedback error={error} saved={saved && !props.toggleLabel} savedText={props.savedText} />
      </div>
    </form>
  );

  if (!props.toggleLabel) return form;
  return (
    <div className="t-acc mb-4" data-open={String(open)}>
      <button type="button" className="btn-primary" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        {props.toggleLabel}
        <span className="t-acc-chevron">
          <ChevronDown className="h-4 w-4" aria-hidden />
        </span>
      </button>
      <div className="t-acc-panel" id={panelId} inert={!open}>
        <div className="t-acc-panel-inner">{form}</div>
      </div>
    </div>
  );
}

/** A button that calls an API, with an optional confirmation and redirect. */
export function ActionButton(props: {
  url: string;
  method?: string;
  body?: unknown;
  label: string;
  pendingLabel?: string;
  confirm?: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  redirectTo?: string;
  small?: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { run, pending, error } = useSave();
  const cls =
    props.variant === 'primary'
      ? 'btn-primary'
      : props.variant === 'danger'
        ? 'btn-secondary text-rose-700 hover:bg-rose-50'
        : props.variant === 'link'
          ? 'text-sm font-medium text-brand-700 hover:underline disabled:opacity-60'
          : 'btn-secondary';
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        className={`${cls} ${props.small ? 'px-2.5 py-1 text-xs' : ''}`}
        disabled={pending || props.disabled}
        onClick={async () => {
          if (props.confirm && !window.confirm(props.confirm)) return;
          const result = await run<{ id?: string }>(props.url, props.method ?? 'POST', props.body ?? {});
          if (result && props.redirectTo) router.push(props.redirectTo.replace(':id', result.id ?? ''));
        }}
      >
        {pending ? (props.pendingLabel ?? 'Working…') : props.label}
      </button>
      {error && <span className="mt-1 max-w-xs text-xs text-rose-600">{error}</span>}
    </span>
  );
}

/** A select that saves itself on change (PATCH `{ [field]: value }`). */
export function PatchSelect(props: { url: string; field: string; value: string; options: Option[]; label: string; allowEmpty?: boolean; small?: boolean }) {
  const { run, pending, error } = useSave();
  return (
    <span className="inline-flex flex-col">
      <select
        aria-label={props.label}
        defaultValue={props.value}
        disabled={pending}
        className={`input ${props.small ? 'py-1 text-xs' : ''}`}
        onChange={(e) => run(props.url, 'PATCH', { [props.field]: e.target.value || null })}
      >
        {props.allowEmpty && <option value="">—</option>}
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <span className="mt-1 text-xs text-rose-600">{error}</span>}
    </span>
  );
}

/** Calls an API that returns `{ url }` and shows the link to copy (invites, portal logins). */
export function LinkResultButton({ url, label, note }: { url: string; label: string; note?: string }) {
  const { run, pending, error } = useSave();
  const [link, setLink] = useState('');
  return (
    <div>
      <button type="button" className="btn-secondary" disabled={pending} onClick={async () => setLink((await run<{ url: string }>(url, 'POST', {}))?.url ?? '')}>
        {pending ? 'Creating…' : label}
      </button>
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
      {link && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
          <p className="text-emerald-800">{note ?? 'Send this link (valid 7 days):'}</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-white px-2 py-1 text-xs">{link}</code>
            <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => navigator.clipboard.writeText(link)}>
              Copy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Asks for one value with a prompt and PATCHes it (log hours, quick rename). */
export function PromptButton({ url, field, label, prompt, method = 'PATCH' }: { url: string; field: string; label: string; prompt: string; method?: string }) {
  const { run, pending, error } = useSave();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className="text-xs font-medium text-brand-700 hover:underline disabled:opacity-60"
        disabled={pending}
        onClick={() => {
          const value = window.prompt(prompt);
          if (value) run(url, method, { [field]: value });
        }}
      >
        {label}
      </button>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </span>
  );
}
