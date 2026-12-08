import type { Metadata } from 'next';
import { getAuth } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';
import { DEFAULT_TERMS } from '@/lib/terminology';

/** Page title for a module in the company's own words ("Enquiries", "Students"...). */
export async function moduleMetadata(href: string): Promise<Metadata> {
  const auth = await getAuth();
  return { title: moduleByHref(href).label(auth?.org.terms ?? DEFAULT_TERMS) };
}
