import { Circle } from 'lucide-react';
import { moduleByHref } from '@/lib/modules';
import type { Terminology } from '@/lib/terminology';
import { PageHeader } from './PageHeader';

/** Stand-in for a module that is not built yet: shows what it will do. */
export function ModulePlaceholder({ href, terms }: { href: string; terms: Terminology }) {
  const mod = moduleByHref(href);
  return (
    <>
      <PageHeader title={mod.label(terms)} description={mod.description(terms)} />
      <div className="card p-6">
        <h2 className="text-sm font-semibold text-slate-700">Planned for this module</h2>
        <ul className="mt-3 space-y-2">
          {mod.planned.map((item) => (
            <li key={item} className="flex items-start gap-2 text-sm text-slate-600">
              <Circle className="mt-1 h-3 w-3 shrink-0 text-slate-300" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
