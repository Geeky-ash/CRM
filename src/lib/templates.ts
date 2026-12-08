/**
 * Ready-made setups per industry, applied when a company signs up. Each one decides the words the
 * app uses, which modules start switched on, the sales pipeline and the extra fields on records.
 * Companies can change all of it later in Settings.
 */
import type { FieldEntity, FieldType, Industry, StageKind } from '@prisma/client';
import type { ModuleKey } from '@/lib/module-keys';
import type { Terminology } from '@/lib/terminology';

export interface StageTemplate {
  name: string;
  kind: StageKind;
  probability: number;
}

export interface FieldTemplate {
  entity: FieldEntity;
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  showInList?: boolean;
}

export interface IndustryTemplate {
  label: string;
  tagline: string;
  terminology: Terminology;
  modules: ModuleKey[];
  pipelineName: string;
  stages: StageTemplate[];
  fields: FieldTemplate[];
  departments: string[];
  /** Overrides for `settings-defaults.ts`. */
  settings?: Record<string, unknown>;
}

const open = (name: string, probability: number): StageTemplate => ({ name, kind: 'OPEN', probability });
const won = (name: string): StageTemplate => ({ name, kind: 'WON', probability: 100 });
const lost = (name = 'Lost'): StageTemplate => ({ name, kind: 'LOST', probability: 0 });

export const INDUSTRY_TEMPLATES: Record<Industry, IndustryTemplate> = {
  AGENCY: {
    label: 'IT / digital agency',
    tagline: 'Leads to projects, milestones and invoices',
    terminology: {
      lead: { one: 'Lead', many: 'Leads' },
      client: { one: 'Client', many: 'Clients' },
      project: { one: 'Project', many: 'Projects' },
      task: { one: 'Task', many: 'Tasks' },
    },
    modules: ['leads', 'marketing', 'sales', 'clients', 'projects', 'chat', 'hr', 'finance', 'reports', 'assistant'],
    pipelineName: 'Sales pipeline',
    stages: [
      open('New', 10),
      open('Contacted', 20),
      open('Requirements', 40),
      open('Proposal sent', 60),
      open('Negotiation', 80),
      won('Won'),
      lost(),
    ],
    fields: [
      {
        entity: 'LEAD',
        key: 'service',
        label: 'Service',
        type: 'SELECT',
        options: ['Website', 'Mobile app', 'E-commerce', 'SEO', 'Social media', 'Custom software'],
        showInList: true,
      },
      { entity: 'LEAD', key: 'budget_range', label: 'Budget range', type: 'SELECT', options: ['< ₹50k', '₹50k–2L', '₹2L–10L', '> ₹10L'] },
      { entity: 'LEAD', key: 'timeline', label: 'Timeline', type: 'TEXT' },
      { entity: 'CLIENT', key: 'website', label: 'Website', type: 'URL' },
    ],
    departments: ['Management', 'Sales', 'Engineering', 'Design', 'Marketing', 'Finance'],
  },

  REAL_ESTATE: {
    label: 'Real estate',
    tagline: 'Enquiries, site visits, bookings and payment plans',
    terminology: {
      lead: { one: 'Enquiry', many: 'Enquiries' },
      client: { one: 'Buyer', many: 'Buyers' },
      project: { one: 'Booking', many: 'Bookings' },
      task: { one: 'Task', many: 'Tasks' },
    },
    modules: ['leads', 'marketing', 'sales', 'clients', 'projects', 'chat', 'hr', 'finance', 'reports', 'assistant'],
    pipelineName: 'Enquiry pipeline',
    stages: [
      open('New enquiry', 10),
      open('Contacted', 20),
      open('Site visit scheduled', 40),
      open('Site visit done', 60),
      open('Negotiation', 80),
      won('Booked'),
      lost(),
    ],
    fields: [
      {
        entity: 'LEAD',
        key: 'property_type',
        label: 'Property type',
        type: 'SELECT',
        options: ['Apartment', 'Villa', 'Plot', 'Commercial', 'Office'],
        showInList: true,
      },
      { entity: 'LEAD', key: 'configuration', label: 'Configuration', type: 'SELECT', options: ['1 BHK', '2 BHK', '3 BHK', '4 BHK+', 'Studio'], showInList: true },
      { entity: 'LEAD', key: 'budget', label: 'Budget', type: 'MONEY' },
      { entity: 'LEAD', key: 'preferred_location', label: 'Preferred location', type: 'TEXT' },
      { entity: 'LEAD', key: 'purpose', label: 'Purpose', type: 'SELECT', options: ['Own use', 'Investment'] },
      { entity: 'LEAD', key: 'site_visit_date', label: 'Site visit date', type: 'DATE' },
      { entity: 'PROJECT', key: 'unit_number', label: 'Unit number', type: 'TEXT' },
      { entity: 'PROJECT', key: 'tower', label: 'Tower / block', type: 'TEXT' },
      { entity: 'PROJECT', key: 'carpet_area', label: 'Carpet area (sq ft)', type: 'NUMBER' },
      { entity: 'CLIENT', key: 'pan', label: 'PAN', type: 'TEXT' },
    ],
    departments: ['Management', 'Sales', 'Site', 'CRM & Documentation', 'Accounts'],
    settings: {
      'project.milestoneSplit': [
        { title: 'Booking amount', percent: 10 },
        { title: 'Agreement', percent: 20 },
        { title: 'Construction-linked', percent: 60 },
        { title: 'Possession', percent: 10 },
      ],
      'project.defaultDurationDays': 730,
    },
  },

  EDUCATION: {
    label: 'Education / coaching',
    tagline: 'Student enquiries, counselling, admissions and fee instalments',
    terminology: {
      lead: { one: 'Enquiry', many: 'Enquiries' },
      client: { one: 'Student', many: 'Students' },
      project: { one: 'Enrolment', many: 'Enrolments' },
      task: { one: 'Task', many: 'Tasks' },
    },
    modules: ['leads', 'marketing', 'sales', 'clients', 'projects', 'chat', 'hr', 'finance', 'reports', 'assistant'],
    pipelineName: 'Admissions',
    stages: [
      open('New enquiry', 10),
      open('Counselling scheduled', 30),
      open('Counselled', 45),
      open('Demo class', 60),
      open('Application', 80),
      won('Enrolled'),
      lost(),
    ],
    fields: [
      { entity: 'LEAD', key: 'course', label: 'Course interested', type: 'SELECT', options: ['Course A', 'Course B', 'Course C'], showInList: true },
      { entity: 'LEAD', key: 'qualification', label: 'Current qualification', type: 'TEXT' },
      { entity: 'LEAD', key: 'batch', label: 'Preferred batch', type: 'SELECT', options: ['Morning', 'Evening', 'Weekend', 'Online'] },
      { entity: 'LEAD', key: 'parent_phone', label: 'Parent / guardian phone', type: 'PHONE' },
      { entity: 'CLIENT', key: 'date_of_birth', label: 'Date of birth', type: 'DATE' },
      { entity: 'CLIENT', key: 'guardian_name', label: 'Guardian name', type: 'TEXT' },
      { entity: 'PROJECT', key: 'batch_code', label: 'Batch code', type: 'TEXT' },
    ],
    departments: ['Management', 'Admissions', 'Faculty', 'Operations', 'Accounts'],
    settings: {
      'project.milestoneSplit': [
        { title: 'Admission fee', percent: 30 },
        { title: 'Instalment 2', percent: 35 },
        { title: 'Instalment 3', percent: 35 },
      ],
      'project.defaultDurationDays': 180,
    },
  },

  GENERAL: {
    label: 'Services & trading',
    tagline: 'Sales pipeline, quotations, invoices and stock items',
    terminology: {
      lead: { one: 'Lead', many: 'Leads' },
      client: { one: 'Customer', many: 'Customers' },
      project: { one: 'Order', many: 'Orders' },
      task: { one: 'Task', many: 'Tasks' },
    },
    modules: ['leads', 'sales', 'clients', 'chat', 'hr', 'finance', 'reports'],
    pipelineName: 'Sales pipeline',
    stages: [open('New', 10), open('Contacted', 25), open('Quotation sent', 50), open('Negotiation', 75), won('Won'), lost()],
    fields: [
      { entity: 'LEAD', key: 'product_interest', label: 'Product / service', type: 'TEXT', showInList: true },
      { entity: 'LEAD', key: 'quantity', label: 'Quantity', type: 'NUMBER' },
      { entity: 'CLIENT', key: 'credit_days', label: 'Credit days', type: 'NUMBER' },
    ],
    departments: ['Management', 'Sales', 'Operations', 'Accounts'],
    settings: {
      'project.milestoneSplit': [{ title: 'Full payment', percent: 100 }],
      'project.defaultDurationDays': 15,
    },
  },
};
