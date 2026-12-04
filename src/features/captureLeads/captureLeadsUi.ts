// Rules for the Capture Leads screens. Ported from the web's captureLeadsUi.ts and kept free of
// React Native so they run in node tests.
import type { UserRole } from '../../lib/roles';
import type {
  CaptureAttendee,
  CaptureCohostOption,
  CaptureEvent,
  CaptureEventForm,
  CaptureEventState,
} from './captureLeadsTypes';
import { isValidTimeZone, isWallTime, utcToZonedLocal } from './zonedTime';

export const CAPTURE_EVENT_NAME_MAX = 120;
/** The server takes at most this many leads per Mark Contacted request. */
export const CAPTURE_MARK_CONTACTED_MAX = 200;

/**
 * Only a loan officer working in their own pipeline sees Capture Leads. Every other role, and a
 * loan officer looking at someone else's leads, does not. The server checks this again.
 */
export function canUseCaptureLeads(role: UserRole | null | undefined, options: { assisting?: boolean } = {}) {
  return role === 'loan_officer' && !options.assisting;
}

export const CAPTURE_STATE_LABEL: Record<CaptureEventState, string> = {
  live: 'Live now',
  upcoming: 'Upcoming',
  ended: 'Ended',
  canceled: 'Canceled',
};

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const US_TIME_ZONES: { value: string; label: string }[] = [
  { value: 'America/New_York', label: 'Eastern (New York)' },
  { value: 'America/Chicago', label: 'Central (Chicago)' },
  { value: 'America/Denver', label: 'Mountain (Denver)' },
  { value: 'America/Phoenix', label: 'Arizona (Phoenix)' },
  { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
  { value: 'America/Anchorage', label: 'Alaska (Anchorage)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii (Honolulu)' },
  { value: 'America/Puerto_Rico', label: 'Atlantic (Puerto Rico)' },
];

/** US zones first, plus the device's own zone and the event's saved zone when they are not in the list. */
export function captureTimeZoneOptions(extra: (string | null | undefined)[] = []) {
  const options = [...US_TIME_ZONES];
  for (const zone of extra) {
    if (zone && isValidTimeZone(zone) && !options.some((option) => option.value === zone)) {
      options.push({ value: zone, label: zone.replace(/_/g, ' ') });
    }
  }
  return options;
}

export function timeZoneLabel(zone: string) {
  return US_TIME_ZONES.find((option) => option.value === zone)?.label || zone.replace(/_/g, ' ');
}

export function deviceTimeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(zone) ? zone : 'America/New_York';
  } catch {
    return 'America/New_York';
  }
}

/** A new event defaults to the next whole hour for two hours, in the chosen zone. */
export function defaultCaptureEventTimes(now: Date, timeZone: string) {
  const start = new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  return { startsLocal: utcToZonedLocal(start, timeZone), endsLocal: utcToZonedLocal(end, timeZone) };
}

export function newEventForm(now: Date, timeZone = deviceTimeZone()): CaptureEventForm {
  return {
    eventId: null,
    name: '',
    timeZone,
    cohostRealtorId: null,
    savedCohostName: null,
    savedTimeZone: null,
    ...defaultCaptureEventTimes(now, timeZone),
  };
}

export function eventFormFrom(event: CaptureEvent): CaptureEventForm {
  return {
    eventId: event.id,
    name: event.name,
    timeZone: event.timeZone,
    cohostRealtorId: event.cohostRealtorId,
    savedCohostName: event.cohostName,
    savedTimeZone: event.timeZone,
    startsLocal: utcToZonedLocal(event.startsAt, event.timeZone),
    endsLocal: utcToZonedLocal(event.endsAt, event.timeZone),
  };
}

/** What stops the form from being sent, checked before asking the server. The server checks the rest. */
export function eventFormProblem(form: CaptureEventForm): string | null {
  const name = form.name.trim();
  if (!name) return 'Enter an event name.';
  if (name.length > CAPTURE_EVENT_NAME_MAX) return `Keep the event name under ${CAPTURE_EVENT_NAME_MAX} characters.`;
  if (!isWallTime(form.startsLocal) || !isWallTime(form.endsLocal)) return 'Choose a start and end time.';
  if (form.endsLocal <= form.startsLocal) return 'The event has to end after it starts.';
  if (!isValidTimeZone(form.timeZone)) return 'Choose a time zone.';
  return null;
}

export function saveEventBody(form: CaptureEventForm) {
  return {
    action: 'save-event',
    ...(form.eventId ? { eventId: form.eventId } : {}),
    name: form.name.trim(),
    startsLocal: form.startsLocal,
    endsLocal: form.endsLocal,
    timeZone: form.timeZone,
    cohostRealtorId: form.cohostRealtorId || null,
  };
}

export type CohostChoice = { id: string | null; label: string; disabled: boolean };

/**
 * "No co-host" first, then partners matching the search. A saved co-host who is no longer a
 * partner stays visible, marked, and can't be picked.
 */
export function cohostChoices(
  options: readonly CaptureCohostOption[],
  form: Pick<CaptureEventForm, 'cohostRealtorId' | 'savedCohostName'>,
  query = ''
): CohostChoice[] {
  const needle = query.trim().toLowerCase();
  const matches = (label: string) => !needle || label.toLowerCase().includes(needle);
  const choices: CohostChoice[] = [];
  if (!needle) choices.push({ id: null, label: 'No co-host', disabled: false });
  if (form.cohostRealtorId && !options.some((option) => option.id === form.cohostRealtorId)) {
    const label = `${form.savedCohostName || 'Former partner'} (no longer a partner)`;
    if (matches(label)) choices.push({ id: form.cohostRealtorId, label, disabled: true });
  }
  for (const option of options) {
    if (matches(option.name)) choices.push({ id: option.id, label: option.name, disabled: false });
  }
  return choices;
}

export function cohostLabel(
  options: readonly CaptureCohostOption[],
  form: Pick<CaptureEventForm, 'cohostRealtorId' | 'savedCohostName'>
) {
  if (!form.cohostRealtorId) return 'No co-host';
  const option = options.find((item) => item.id === form.cohostRealtorId);
  return option ? option.name : `${form.savedCohostName || 'Former partner'} (no longer a partner)`;
}

/** Adds a just-added Realtor to the picker list, sorted by name, without duplicates. */
export function withCohostOption(options: readonly CaptureCohostOption[], added: CaptureCohostOption) {
  if (options.some((option) => option.id === added.id)) return [...options];
  return [...options, added].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * After "Add a new Realtor": the Realtor joins the picker and becomes the co-host. Everything
 * else already typed in the form is kept.
 */
export function applyAddedCohost<O extends { cohostOptions: CaptureCohostOption[] }>(
  overview: O,
  form: CaptureEventForm,
  added: CaptureCohostOption
): { overview: O; form: CaptureEventForm } {
  return {
    overview: { ...overview, cohostOptions: withCohostOption(overview.cohostOptions, added) },
    form: { ...form, cohostRealtorId: added.id },
  };
}

export const captureLeadKey = (lead: { leadSource: string; leadId: string }) => `${lead.leadSource}:${lead.leadId}`;

/** Only attendees the officer can update and who are before Contacted can be selected. */
export function selectableAttendeeKeys(attendees: readonly CaptureAttendee[]) {
  return new Set(attendees.filter((attendee) => attendee.accessible && attendee.canMarkContacted).map(captureLeadKey));
}

/** Drops anything from a saved selection that can no longer be selected. */
export function keepSelectable(selected: readonly string[], attendees: readonly CaptureAttendee[]) {
  const allowed = selectableAttendeeKeys(attendees);
  return selected.filter((key) => allowed.has(key));
}

/** The selected, still-selectable leads split into requests of at most 200. */
export function markContactedBatches(selected: readonly string[], attendees: readonly CaptureAttendee[]) {
  const allowed = selectableAttendeeKeys(attendees);
  const chosen = new Set(selected);
  const leads = attendees
    .filter((attendee) => chosen.has(captureLeadKey(attendee)) && allowed.has(captureLeadKey(attendee)))
    .map((attendee) => ({ leadSource: attendee.leadSource, leadId: attendee.leadId }));
  const batches: (typeof leads)[] = [];
  for (let index = 0; index < leads.length; index += CAPTURE_MARK_CONTACTED_MAX) {
    batches.push(leads.slice(index, index + CAPTURE_MARK_CONTACTED_MAX));
  }
  return batches;
}

export function markContactedMessage(updated: number, skipped: number) {
  return `${plural(updated, 'lead')} marked Contacted${
    skipped ? `; ${skipped} already further along were left as they were` : ''
  }.`;
}

export type CaptureQrKind = 'buyer' | 'realtor';

/** `<slug>-signup-qr.png` for the buyer QR, `<slug>-realtor-qr.png` for the Realtor QR. */
export function captureQrFileName(link: string, kind: CaptureQrKind = 'buyer') {
  const slug = /^https?:\/\/[^/]+\/([^/?#]+)/i.exec(link)?.[1] || 'signup';
  return `${slug.replace(/[^A-Za-z0-9-]/g, '') || 'signup'}-${kind === 'realtor' ? 'realtor' : 'signup'}-qr.png`;
}

/** Longest "where are you" label on the Realtor QR. Same as the website. */
export const REALTOR_CONNECT_PLACE_MAX = 80;

const hasControlCharacter = (value: string) =>
  Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });

/**
 * One line of plain text, or null. Extra spaces collapse; control characters drop the label.
 * Mirrors normalizeRealtorConnectPlace in the web repo's src/lib/realtorConnect.ts.
 */
export function normalizeRealtorConnectPlace(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.replace(/\s+/g, ' ').trim();
  if (!label || hasControlCharacter(value.replace(/[\t\n\r]/g, ' '))) return null;
  return label.slice(0, REALTOR_CONNECT_PLACE_MAX).trim() || null;
}

/** The Realtor QR link, with the place label when there is one. */
export function realtorConnectLink(connectUrl: string, place: unknown) {
  const label = normalizeRealtorConnectPlace(place);
  return label ? `${connectUrl}?at=${encodeURIComponent(label)}` : connectUrl;
}

const addedDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const addedTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Dec 3, 6:05 PM · Doral Chamber mixer", in the device's time zone. */
export function realtorAddedLine(add: { addedAt: string; place: string | null }) {
  const time = Date.parse(add.addedAt);
  // Day and time are formatted apart: some engines join them with " at " instead of ", ".
  const when = Number.isFinite(time) ? `${addedDay.format(new Date(time))}, ${addedTime.format(new Date(time))}` : '';
  return [when, add.place?.trim()].filter(Boolean).join(' · ');
}

export const realtorAddBadge = (add: { created: boolean }) => (add.created ? 'New Realtor' : 'Added to your list');

export function shareText(overview: { officerName: string }, liveEventName: string | null) {
  return liveEventName ? `Sign in for ${liveEventName}` : `Sign up to stay in touch with ${overview.officerName}`;
}
