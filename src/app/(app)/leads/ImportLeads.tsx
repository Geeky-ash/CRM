'use client';

import { Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { apiFetch } from '@/lib/client-api';

interface Check {
  wouldCreate: number;
  skipped: number;
  errorCount: number;
  errors: { row: number; error: string }[];
  columns: Record<string, string | null>;
}

const LABEL: Record<string, string> = { name: 'Name', email: 'Email', phone: 'Phone', company: 'Company', requirements: 'Notes', dealValue: 'Value', stage: 'Stage', source: 'Source' };

/** CSV import in two steps: check the file (nothing saved), then import. */
export function ImportLeads({ term, sources }: { term: string; sources: { value: string; label: string }[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [source, setSource] = useState('OTHER');
  const [check, setCheck] = useState<Check | null>(null);
  const [done, setDone] = useState<{ created: number; skipped: number; errorCount: number } | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  function reset() {
    setCsv('');
    setFileName('');
    setCheck(null);
    setDone(null);
    setError('');
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setCheck(null);
    setError('');
    if (!f) return;
    if (f.size > 5_000_000) return setError('The file is larger than 5 MB.');
    setFileName(f.name);
    const text = await f.text();
    setCsv(text);
    await run(text, true);
  }

  async function run(text: string, dryRun: boolean) {
    setPending(true);
    setError('');
    try {
      const r = await apiFetch<Check & { created: number }>('/api/leads/import', { method: 'POST', body: { csv: text, source, dryRun } });
      if (dryRun) setCheck(r);
      else {
        setDone(r);
        router.refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        className="btn-secondary"
        onClick={() => {
          reset();
          dialog.current?.showModal();
        }}
      >
        <Upload className="h-4 w-4" aria-hidden /> Import
      </button>
      <dialog ref={dialog} className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 p-0 shadow-2xl backdrop:bg-slate-900/40 backdrop:backdrop-blur-[2px]" aria-labelledby="import-title">
        <div className="p-6">
          <h2 id="import-title" className="text-lg font-semibold">
            Import {term.toLowerCase()}s from CSV
          </h2>
          <p className="mt-1 text-sm text-slate-500">Export from Excel, Google Sheets or your old CRM as CSV. A “Name” column is required; Email, Phone, Company, Notes, Value, Stage and Source are picked up when present.</p>

          {done ? (
            <div className="mt-6 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
              <p className="font-medium">
                Imported {done.created} {term.toLowerCase()}
                {done.created === 1 ? '' : 's'}.
              </p>
              <p className="mt-1">
                {done.skipped} already existed and were skipped{done.errorCount ? `; ${done.errorCount} rows had problems` : ''}.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Where did these come from?</span>
                <select className="input mt-1" value={source} onChange={(e) => setSource(e.target.value)}>
                  {sources.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-slate-500">Used when the file has no Source column.</span>
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-center transition-colors hover:border-brand-500 hover:bg-brand-50/40">
                <Upload className="h-6 w-6 text-slate-400" aria-hidden />
                <span className="mt-2 text-sm font-medium">{fileName || 'Choose a CSV file'}</span>
                <span className="text-xs text-slate-500">Up to 5,000 rows</span>
                <input type="file" accept=".csv,text/csv" className="sr-only" onChange={onFile} />
              </label>
              {pending && !check && <p className="text-sm text-slate-500">Checking the file…</p>}
              {check && (
                <div className="rounded-lg border border-slate-200 p-4 text-sm">
                  <p>
                    <strong>{check.wouldCreate}</strong> new, <strong>{check.skipped}</strong> already in the CRM (skipped)
                    {check.errorCount > 0 && (
                      <>
                        , <strong className="text-rose-700">{check.errorCount}</strong> with problems
                      </>
                    )}
                    .
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Columns found:{' '}
                    {Object.entries(check.columns)
                      .filter(([, v]) => v)
                      .map(([k, v]) => `${LABEL[k]} ← “${v}”`)
                      .join(', ')}
                  </p>
                  {check.errors.length > 0 && (
                    <ul className="mt-2 max-h-28 overflow-y-auto text-xs text-rose-700">
                      {check.errors.map((e) => (
                        <li key={e.row}>
                          Row {e.row}: {e.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {error && (
                <p className="text-sm text-rose-600" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button className="btn-secondary" onClick={() => dialog.current?.close()}>
            {done ? 'Close' : 'Cancel'}
          </button>
          {!done && (
            <button className="btn-primary" disabled={!check || !check.wouldCreate || pending} onClick={() => run(csv, false)}>
              {pending && check ? 'Importing…' : check?.wouldCreate ? `Import ${check.wouldCreate}` : 'Import'}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
