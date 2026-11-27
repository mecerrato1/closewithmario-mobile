// The website's "Who should I call today?" list. The server decides who is on it and in
// what order (GET /api/crm/call-queue); this file only requests and words it, the same
// way the web TodayView does.

export type CallQueueBucket = 'overdue' | 'due_today' | 'new_lead' | 'reply_needed' | 'follow_up' | 'check_in';
type TodayBucket = Exclude<CallQueueBucket, 'check_in'>;
/** check_in is present only when the server splits the list; it is never part of the Today total. */
export type CallQueueCounts = Record<TodayBucket, number> & { check_in?: number };
export type CallQueueFilter = 'all' | CallQueueBucket;
export type CallQueueScope = 'mine' | 'all' | 'own' | 'assisting';

export type CallQueueItem = {
  leadId: string;
  leadSource: 'organic' | 'meta';
  name: string;
  phone: string;
  status: string | null;
  reason: string;
  priority: number;
  bucket: CallQueueBucket;
  nextFollowUpAt: string | null;
  programFollowUp?: boolean;
  programCrmUpdate?: boolean;
  callWindowUntil?: string | null;
  callWindowFrom?: string | null;
  callWindowOpen?: boolean | null;
  callWindowTimeZone?: string | null;
  /** Only on lists spanning several officers. null means unassigned; absent means not given. */
  ownerName?: string | null;
};

export type CallQueuePage = {
  items: CallQueueItem[];
  /** Matches the chosen category. */
  total: number;
  /** Every category. */
  allTotal: number;
  counts: CallQueueCounts;
};

export const CALL_QUEUE_FILTERS: { key: CallQueueFilter; label: string }[] = [
  { key: 'all', label: 'All contacts' },
  { key: 'overdue', label: 'Overdue callbacks' },
  { key: 'due_today', label: 'Later today' },
  { key: 'new_lead', label: 'First contact / call windows' },
  { key: 'reply_needed', label: 'Awaiting reply' },
  { key: 'follow_up', label: 'Follow-ups' },
];

export function callQueuePath(options: {
  scope: CallQueueScope;
  bucket: CallQueueFilter;
  timeZone: string;
  limit: number;
  offset: number;
  loanOfficerId?: string | null;
}): string {
  const params = new URLSearchParams({
    scope: options.scope,
    bucket: options.bucket,
    timeZone: options.timeZone,
    // Keeps optional check-ins out of Today. Older servers ignore it.
    checkIns: 'separate',
    limit: String(options.limit),
    offset: String(options.offset),
  });
  if (options.loanOfficerId) params.set('loId', options.loanOfficerId);
  return `/api/crm/call-queue?${params.toString()}`;
}

/** Null when the response is not a call list. */
export function parseCallQueuePage(body: unknown): CallQueuePage | null {
  const value = body as Partial<CallQueuePage> | null;
  if (!value || !Array.isArray(value.items) || typeof value.total !== 'number') return null;
  const counts = (value.counts ?? {}) as Partial<CallQueueCounts>;
  return {
    items: value.items,
    total: value.total,
    allTotal: typeof value.allTotal === 'number' ? value.allTotal : value.total,
    counts: {
      overdue: counts.overdue ?? 0,
      due_today: counts.due_today ?? 0,
      new_lead: counts.new_lead ?? 0,
      reply_needed: counts.reply_needed ?? 0,
      follow_up: counts.follow_up ?? 0,
      ...(typeof counts.check_in === 'number' ? { check_in: counts.check_in } : {}),
    },
  };
}

/** Never asks for check-ins unless the server has said it has them. */
export function availableBucket(bucket: CallQueueFilter, checkInCount: number | undefined): CallQueueFilter {
  return bucket === 'check_in' && checkInCount === undefined ? 'all' : bucket;
}

export function ownerLabel(item: CallQueueItem): string | null {
  if (item.ownerName === undefined) return null;
  return item.ownerName === null ? 'Unassigned' : `Loan officer: ${item.ownerName}`;
}

export function callSection(item: CallQueueItem): string {
  if (item.bucket === 'check_in') return 'Worth checking in';
  if (item.callWindowUntil && item.callWindowOpen !== false) return 'Call window open';
  switch (item.bucket) {
    case 'overdue':
      return item.priority === 5 ? 'Older missed callbacks' : 'Missed callbacks';
    case 'due_today':
      return 'Later today';
    case 'reply_needed':
      return 'Waiting for a reply';
    case 'new_lead':
      return 'First contact';
    default:
      return 'Follow-up opportunities';
  }
}

/** The call window in the lead program's time zone, not the phone's. */
export function formatOpenCallWindow(item: CallQueueItem): string | null {
  if (!item.callWindowUntil || !item.callWindowTimeZone || !Number.isFinite(Date.parse(item.callWindowUntil))) {
    return null;
  }
  try {
    const timeZone = item.callWindowTimeZone;
    const end = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
      .format(new Date(item.callWindowUntil));
    if (item.callWindowOpen === false && item.callWindowFrom && Number.isFinite(Date.parse(item.callWindowFrom))) {
      const start = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
        .format(new Date(item.callWindowFrom));
      const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' })
        .format(new Date(item.callWindowFrom));
      return `Call window ${day} · ${start}–${end}`;
    }
    return `Call window open until ${end}`;
  } catch {
    return null;
  }
}

const PROGRAM_REASONS = [
  'Program follow-up due',
  'Add a note or schedule a follow-up',
  'Review contact details for program follow-up',
];

/** Why this person is on the list. */
export function callReason(item: CallQueueItem): string {
  if (item.bucket === 'check_in') return item.reason;
  if (PROGRAM_REASONS.includes(item.reason)) return item.reason;
  if (item.callWindowOpen === false && item.reason !== 'Call window later today') return item.reason;
  return formatOpenCallWindow(item) || item.reason;
}

/** "Callback Nov 3, 2:00 PM", or null when none is scheduled. */
export function callbackWhen(item: CallQueueItem): string | null {
  if (!item.nextFollowUpAt || !Number.isFinite(Date.parse(item.nextFollowUpAt))) return null;
  const when = new Date(item.nextFollowUpAt).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  return `Callback ${when}`;
}

export type CallListRequest =
  /** Waiting to learn whether a super admin has calls of their own. */
  | { state: 'checking' }
  /** A super admin who is not a loan officer has admin items, not a call list. */
  | { state: 'none' }
  | { state: 'list'; scope: CallQueueScope; loanOfficerId: string | null };

/** Which list to ask the server for. The server still decides who is on it. */
export function callListRequest(input: {
  superAdmin: boolean;
  /** The super admin's loan officer filter: an id, 'unassigned', or null for everyone. */
  pickedLoanOfficer: string | null;
  /** The super admin's own pipeline, or null while it is being looked up. */
  ownPipeline: { hasProfile: boolean; assists: boolean } | null;
  /** Everyone else: the My leads / Assisting switch. */
  assisting: boolean;
  hasOwnSwitch: boolean;
  assistedLoanOfficerId: string | null;
}): CallListRequest {
  if (!input.superAdmin) {
    const scope = input.assisting ? 'assisting' : input.hasOwnSwitch ? 'own' : 'mine';
    return { state: 'list', scope, loanOfficerId: input.assistedLoanOfficerId };
  }
  const picked = input.pickedLoanOfficer;
  if (picked && picked !== 'unassigned') return { state: 'list', scope: 'all', loanOfficerId: picked };
  if (!input.ownPipeline) return { state: 'checking' };
  if (!input.ownPipeline.hasProfile) return { state: 'none' };
  return { state: 'list', scope: input.ownPipeline.assists ? 'own' : 'mine', loanOfficerId: null };
}
