// Sample data for trying Capture Leads in a development build without touching production.
// Loaded by captureFixtures() only when __DEV__ and EXPO_PUBLIC_CAPTURE_LEADS_FIXTURES=1. Nothing here sends a request.
import type { AddRealtorDeps } from '../../screens/realtors/AddRealtorScreen';
import { CaptureLeadsError, type CaptureLeadsApi } from './captureLeadsApi';
import type { CaptureAttendee, CaptureDetail, CaptureEvent, CaptureOverview, CaptureRealtorAdd, CaptureUnresolved } from './captureLeadsTypes';
import { GENERAL_EVENT_ID } from './captureLeadsTypes';
import { utcToZonedLocal } from './zonedTime';

const HOUR = 3_600_000;
const iso = (offsetHours: number) => new Date(Math.round(Date.now() / HOUR) * HOUR + offsetHours * HOUR).toISOString();

function window(startsAt: string, endsAt: string, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' });
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  return `${day.format(new Date(startsAt))} · ${time.format(new Date(startsAt))} – ${time.format(new Date(endsAt))}`;
}

function event(id: string, name: string, start: number, hours: number, state: CaptureEvent['state'], cohost: [string, string] | null): CaptureEvent {
  const startsAt = iso(start);
  const endsAt = iso(start + hours);
  return {
    id, name, startsAt, endsAt, timeZone: 'America/New_York', status: state === 'canceled' ? 'canceled' : 'scheduled',
    cohostRealtorId: cohost?.[0] ?? null, cohostName: cohost?.[1] ?? null,
    windowLabel: window(startsAt, endsAt, 'America/New_York'), state,
  };
}

/** A wall time in a zone to an ISO instant (two passes cover a DST change). Fixture use only. */
function wallToIso(local: string, timeZone: string) {
  const asUtc = (wall: string) => Date.parse(`${wall}:00Z`);
  let guess = asUtc(local);
  for (let i = 0; i < 2; i += 1) guess += asUtc(local) - asUtc(utcToZonedLocal(new Date(guess), timeZone));
  return new Date(guess).toISOString();
}

const FIRST = ['Ana', 'Ben', 'Carla', 'Diego', 'Elena', 'Frank', 'Gina', 'Hector', 'Iris', 'Jorge', 'Kara', 'Luis'];
const LAST = ['Alvarez', 'Brooks', 'Castillo', 'Diaz', 'Evans', 'Flores', 'Garcia', 'Hughes', 'Ibarra', 'Jones'];

function attendee(index: number, status: string | null, extra: Partial<CaptureAttendee> = {}): CaptureAttendee {
  const name = `${FIRST[index % FIRST.length]} ${LAST[index % LAST.length]}`;
  return {
    leadSource: 'organic', leadId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    attendedAt: iso(-1), createdLead: index % 3 !== 0, marketingOptIn: index % 2 === 0, sharedWithCohost: index % 4 === 0,
    accessible: true, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, phone: `(555) 010-${String(1000 + index).slice(-4)}`,
    status, canMarkContacted: status === 'new' || status === 'attempting_contact', ...extra,
  };
}

/** An in-memory stand-in for the API. Event names "fail" and "reject" show the two error paths. */
export function createFixtureCaptureLeadsApi(): CaptureLeadsApi & { addCohost(id: string, name: string): void } {
  const cohosts = Array.from({ length: 1250 }, (_, i) => ({
    id: `realtor-${i}`,
    name: `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]} ${i + 1}`,
  }));
  const events: (CaptureEvent & { signups: number; needsReview: number })[] = [
    { ...event('11111111-1111-4111-8111-111111111111', 'Open house at 123 Main St', -1, 3, 'live', [cohosts[2].id, cohosts[2].name]), signups: 6, needsReview: 1 },
    { ...event('22222222-2222-4222-8222-222222222222', 'First-time buyer seminar', 48, 2, 'upcoming', null), signups: 0, needsReview: 0 },
    { ...event('33333333-3333-4333-8333-333333333333', 'Brokerage lunch', -72, 2, 'ended', ['former-partner', 'Pat Former']), signups: 3, needsReview: 0 },
  ];
  const details: Record<string, CaptureDetail> = {
    [events[0].id]: {
      event: events[0],
      attendees: [
        attendee(1, 'new'), attendee(2, 'attempting_contact'), attendee(3, 'contacted'), attendee(4, 'new'),
        attendee(5, 'qualified'), attendee(6, null, { accessible: false, canMarkContacted: false, email: null, phone: null }),
      ],
      unresolved: [{
        checkinId: 'checkin-1', name: 'Maria Lopez', email: 'maria@example.com', phone: '(555) 010-2000', submittedAt: iso(-1),
        workingWithRealtor: false, realtorName: null, marketingOptIn: true, shareWithCohost: true,
        candidates: [
          { leadSource: 'organic', leadId: 'cand-1', name: 'Maria Lopez', email: 'maria@example.com', phone: null, status: 'contacted' },
          { leadSource: 'meta', leadId: 'cand-2', name: 'Maria L.', email: null, phone: '(555) 010-2000', status: 'new' },
        ],
      } satisfies CaptureUnresolved],
    },
    [events[1].id]: { event: events[1], attendees: [], unresolved: [] },
    [events[2].id]: { event: events[2], attendees: [attendee(7, 'contacted'), attendee(8, 'new'), attendee(9, 'closed')], unresolved: [] },
    [GENERAL_EVENT_ID]: { event: null, attendees: [attendee(10, 'new'), attendee(11, 'attempting_contact')], unresolved: [] },
  };
  const realtorAdds: CaptureRealtorAdd[] = [
    { realtorId: '00000000-0000-4000-8000-0000000000a1', name: 'Dana Rivera', addedAt: iso(-1), place: 'Doral Chamber mixer', created: true },
    { realtorId: '00000000-0000-4000-8000-0000000000a2', name: 'Chris Morgan', addedAt: iso(-3), place: 'Doral Chamber mixer', created: false },
    { realtorId: '00000000-0000-4000-8000-0000000000a3', name: 'Alexandra Montgomery-Fitzgerald', addedAt: iso(-50), place: null, created: true },
  ];
  const delay = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 400));
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

  return {
    addCohost(id, name) {
      if (!cohosts.some((item) => item.id === id)) cohosts.unshift({ id, name });
    },
    overview: () => delay<CaptureOverview>(copy({
      signupUrl: 'https://www.closewithmario.com/sample-officer/signup',
      brand: 'agent-lo-connect',
      officerName: 'Sample Officer',
      cohostOptions: [...cohosts].sort((a, b) => a.name.localeCompare(b.name)),
      events,
      general: { signups: details[GENERAL_EVENT_ID].attendees.length, needsReview: 0 },
      connectUrl: 'https://www.closewithmario.com/sample-officer/connect',
      recentRealtors: realtorAdds.slice(0, 10),
      recentRealtorsUnavailable: false,
    })),
    realtorAdds: () => delay(copy(realtorAdds)),
    detail: async (eventId) => {
      const found = details[eventId];
      if (!found) throw new CaptureLeadsError('Event not found.', 'rejected', 404);
      return delay(copy(found));
    },
    saveEvent: async (body) => {
      const name = String(body.name || '');
      if (/fail/i.test(name)) throw new CaptureLeadsError('Capture Leads is temporarily unavailable. Try again.', 'retryable', 500);
      if (/reject/i.test(name)) throw new CaptureLeadsError('This event overlaps another event. Change the times.', 'rejected', 400);
      const id = typeof body.eventId === 'string' ? body.eventId : `fixture-${Date.now()}`;
      const timeZone = String(body.timeZone);
      const startsAt = wallToIso(String(body.startsLocal), timeZone);
      const endsAt = wallToIso(String(body.endsLocal), timeZone);
      const cohost = cohosts.find((item) => item.id === body.cohostRealtorId) ?? null;
      const now = Date.now();
      const state: CaptureEvent['state'] = Date.parse(endsAt) < now ? 'ended' : Date.parse(startsAt) - 30 * 60_000 <= now ? 'live' : 'upcoming';
      const saved = {
        id, name, startsAt, endsAt, timeZone, status: 'scheduled', state,
        cohostRealtorId: cohost?.id ?? null, cohostName: cohost?.name ?? null,
        windowLabel: window(startsAt, endsAt, timeZone),
      };
      const existing = events.find((item) => item.id === id);
      if (existing) Object.assign(existing, saved);
      else {
        events.unshift({ ...saved, signups: 0, needsReview: 0 });
        details[id] = { event: events[0], attendees: [], unresolved: [] };
      }
      return delay({ id });
    },
    cancelEvent: async (eventId) => {
      const found = events.find((item) => item.id === eventId);
      if (found) { found.state = 'canceled'; found.status = 'canceled'; }
      return delay({ ok: true });
    },
    resolveCheckin: async ({ checkinId }) => {
      for (const detail of Object.values(details)) detail.unresolved = detail.unresolved.filter((item) => item.checkinId !== checkinId);
      events[0].needsReview = 0;
      return delay({ ok: true });
    },
    markContacted: async (eventId, leads) => {
      const detail = details[eventId];
      let updated = 0;
      for (const lead of leads) {
        const match = detail?.attendees.find((item) => item.leadId === lead.leadId && item.leadSource === lead.leadSource);
        if (match?.canMarkContacted) { match.status = 'contacted'; match.canMarkContacted = false; updated += 1; }
      }
      return delay({ updated, skipped: leads.length - updated });
    },
  };
}

/** Add Realtor that only pretends: "taken@example.com" is treated as already in the system. */
export function fixtureAddRealtorDeps(onAdded: (id: string, name: string) => void): AddRealtorDeps {
  return {
    findByEmail: async (email) => email.trim().toLowerCase() === 'taken@example.com'
      ? { id: 'existing-realtor', first_name: 'Terry', last_name: 'Taken', email, brokerage: 'Sample Realty', active: true }
      : null,
    addToMyList: async (realtorId) => onAdded(realtorId, 'Terry Taken'),
    create: async (_userId, payload) => {
      const id = `new-realtor-${Date.now()}`;
      onAdded(id, `${payload.first_name} ${payload.last_name}`.trim());
      return { data: { realtor_id: id } as never, error: null };
    },
    uploadPicture: async () => ({ success: true }) as never,
  };
}
