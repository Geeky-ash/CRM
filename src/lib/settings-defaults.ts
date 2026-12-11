/**
 * Business rules stored in the `Setting` table so an admin can change them without a deploy.
 * These are the defaults written by the seed; read them at runtime with `getSetting()`.
 */
export const DEFAULT_SETTINGS = {
  /** Share of the contract value billed per milestone when a won lead is converted. Must sum to 100. */
  'project.milestoneSplit': [
    { title: 'Advance & kickoff', percent: 40 },
    { title: 'Core build', percent: 35 },
    { title: 'Delivery & handover', percent: 25 },
  ],
  'project.defaultDurationDays': 60,
  'invoice.defaultGstRate': 18,
  'invoice.paymentTermsDays': 10,
  /** Days after the due date on which an unpaid invoice gets a reminder. */
  'invoice.reminderDays': [1, 7, 15],
  'attendance.shiftStart': '09:00',
  'attendance.graceMinutes': 15,
  'attendance.halfDayBelowHours': 4.5,
  'leave.quotas': { CASUAL: 12, SICK: 8, EARNED: 15 },
  /** Minutes before a follow-up is due that the assignee is reminded. */
  'followup.remindBeforeMinutes': 30,
  /** Most new website-chat conversations a company accepts per day (spam and cost guard). */
  'chat.dailyLimit': 1000,
  /** Website chat widget switched on. */
  'assistant.websiteChat': true as boolean,
  'assistant.greeting': 'Hi! Ask me about our services, prices or timelines.' as string,
  /** Extra facts and rules for the assistant (office hours, areas served, what not to promise). */
  'assistant.instructions': '' as string,
  /** Reply to WhatsApp messages automatically (per lead it can be paused). */
  'assistant.whatsappAutoReply': true as boolean,
  /** WhatsApp Cloud API phone number id for this company; incoming messages are routed by it. */
  'whatsapp.phoneNumberId': '' as string,
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;
export type SettingValue<K extends SettingKey> = (typeof DEFAULT_SETTINGS)[K];
