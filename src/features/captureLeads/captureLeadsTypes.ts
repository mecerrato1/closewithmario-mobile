// Shapes returned by the website's /api/crm/lead-capture endpoint.
// Mirrors src/sections/admin/crm/components/captureLeadsUi.ts in the web repo.

export type CaptureLeadSource = 'organic' | 'meta';
export type CaptureEventState = 'live' | 'upcoming' | 'ended' | 'canceled';

export type CaptureEvent = {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: string;
  cohostRealtorId: string | null;
  cohostName: string | null;
  windowLabel: string;
  state: CaptureEventState;
};

export type CaptureCohostOption = { id: string; name: string };

export type CaptureOverview = {
  signupUrl: string;
  brand: 'close-with-mario' | 'agent-lo-connect';
  officerName: string;
  cohostOptions: CaptureCohostOption[];
  events: (CaptureEvent & { signups: number; needsReview: number })[];
  general: { signups: number; needsReview: number };
};

export type CaptureAttendee = {
  leadSource: CaptureLeadSource;
  leadId: string;
  attendedAt: string;
  createdLead: boolean;
  marketingOptIn: boolean;
  sharedWithCohost: boolean;
  accessible: boolean;
  name: string;
  email: string | null;
  phone: string | null;
  status: string | null;
  canMarkContacted: boolean;
};

export type CaptureCandidate = {
  leadSource: CaptureLeadSource;
  leadId: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
};

export type CaptureUnresolved = {
  checkinId: string;
  name: string;
  email: string | null;
  phone: string | null;
  submittedAt: string;
  workingWithRealtor: boolean;
  realtorName: string | null;
  marketingOptIn: boolean;
  shareWithCohost: boolean;
  candidates: CaptureCandidate[];
};

export type CaptureDetail = {
  event: CaptureEvent | null;
  attendees: CaptureAttendee[];
  unresolved: CaptureUnresolved[];
};

/** "general" is the bucket for sign-ups outside any event. */
export type CaptureEventId = string;
export const GENERAL_EVENT_ID = 'general';

/** What the event form holds while the officer types. Times are wall-clock "YYYY-MM-DDTHH:mm" in `timeZone`. */
export type CaptureEventForm = {
  eventId: string | null;
  name: string;
  startsLocal: string;
  endsLocal: string;
  timeZone: string;
  cohostRealtorId: string | null;
  /** Kept so an edited event can still show a former partner's name. */
  savedCohostName: string | null;
  savedTimeZone: string | null;
};
