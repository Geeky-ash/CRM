/**
 * Words each company uses for the core records. A real-estate firm sees "Enquiries" and "Bookings",
 * a coaching institute "Students" and "Enrolments", all on the same tables.
 */
export interface Term {
  one: string;
  many: string;
}

export interface Terminology {
  lead: Term;
  client: Term;
  project: Term;
  task: Term;
}

export const DEFAULT_TERMS: Terminology = {
  lead: { one: 'Lead', many: 'Leads' },
  client: { one: 'Client', many: 'Clients' },
  project: { one: 'Project', many: 'Projects' },
  task: { one: 'Task', many: 'Tasks' },
};

export function termsFor(stored: unknown): Terminology {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<Terminology>;
  const pick = (key: keyof Terminology): Term => ({
    one: s[key]?.one?.trim() || DEFAULT_TERMS[key].one,
    many: s[key]?.many?.trim() || DEFAULT_TERMS[key].many,
  });
  return { lead: pick('lead'), client: pick('client'), project: pick('project'), task: pick('task') };
}
