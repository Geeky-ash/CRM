import { Check, Clock } from 'lucide-react';
import { moduleByHref } from '@/lib/modules';
import type { Terminology } from '@/lib/terminology';
import { PageHeader } from './PageHeader';

/** Stand-in for a module that is not built yet: says so plainly and lists what it will do. */
export function ModulePlaceholder({ href, terms }: { href: string; terms: Terminology }) {
  const mod = moduleByHref(href);
  return (
    <>
      <PageHeader title={mod.label(terms)} description={mod.description(terms)} />
      <div className="card max-w-2xl p-6">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <Clock className="h-4 w-4 text-slate-400" />
          Coming soon
        </div>
        <p className="mt-1 text-sm text-slate-500">This module is being built. When it ships it will cover:</p>
        <ul className="mt-4 space-y-2.5">
          {mod.planned.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
