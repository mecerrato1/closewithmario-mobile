import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import test from 'node:test';
import { CaptureLeadsError, captureErrorFrom, createCaptureLeadsApi, type CaptureFetch } from './captureLeadsApi';
import { createCaptureLeadsStore } from './captureLeadsStore';
import type { CaptureAttendee, CaptureEventForm } from './captureLeadsTypes';
import {
  applyAddedCohost,
  canUseCaptureLeads,
  captureLeadKey,
  captureQrFileName,
  cohostChoices,
  cohostLabel,
  defaultCaptureEventTimes,
  eventFormProblem,
  keepSelectable,
  markContactedBatches,
  newEventForm,
  saveEventBody,
  selectableAttendeeKeys,
} from './captureLeadsUi';
import { qrMatrix, qrPngBytes, qrSvgPath, QR_MARGIN } from './qrCode';
import { mergeWall, utcToZonedLocal } from './zonedTime';
import { addRealtorToMyList, escapeIlikePattern, findRealtorByEmail } from '../realtors/realtorDirectoryLink';

const URL_ = 'https://example.test/s/jane-doe';

// ---------- role gate ----------

test('only a loan officer in their own pipeline can use Capture Leads', () => {
  assert.equal(canUseCaptureLeads('loan_officer'), true);
  for (const role of ['super_admin', 'admin', 'assistant', 'realtor', 'buyer', null, undefined] as const) {
    assert.equal(canUseCaptureLeads(role), false, String(role));
  }
  assert.equal(canUseCaptureLeads('loan_officer', { assisting: true }), false);
});

test('the app shows both entry points only behind the role gate', () => {
  const app = readFileSync(new URL('../../../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /captureLeadsAllowed = roleReady && canUseCaptureLeads\(userRole, \{ assisting \}\)/);
  assert.match(app, /showCaptureLeads = captureLeadsAllowed && /);
  // Every place that opens Capture Leads sits inside a captureLeadsAllowed check.
  const opens = [...app.matchAll(/onPress=\{openCaptureLeads\}/g)].map((m) => m.index!);
  assert.ok(opens.length >= 2, 'dashboard card and leads header button');
  for (const at of opens) {
    const before = app.slice(Math.max(0, at - 400), at);
    assert.match(before, /\{captureLeadsAllowed (&&|\?)/, 'entry point is gated');
  }
});

// ---------- on-device QR ----------

function decodePng(bytes: Uint8Array) {
  const buf = Buffer.from(bytes);
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let at = 8;
  let width = 0;
  const idat: Buffer[] = [];
  while (at < buf.length) {
    const length = buf.readUInt32BE(at);
    const type = buf.toString('ascii', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      assert.equal(data[8], 1, 'bit depth 1');
      assert.equal(data[9], 0, 'greyscale');
    }
    if (type === 'IDAT') idat.push(data);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rowBytes = Math.ceil(width / 8);
  const dark = (x: number, y: number) => ((raw[y * (rowBytes + 1) + 1 + (x >> 3)] >> (7 - (x & 7))) & 1) === 0;
  return { width, dark };
}

test('the QR is built on the device without any network call', () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (() => {
    calls += 1;
    throw new Error('network not allowed');
  }) as typeof fetch;
  try {
    const matrix = qrMatrix(URL_);
    const svg = qrSvgPath(matrix);
    const png = qrPngBytes(matrix, 512);
    assert.ok(matrix.size >= 21);
    assert.ok(svg.startsWith(`M${QR_MARGIN} ${QR_MARGIN}`), 'finder pattern starts at the quiet-zone corner');
    assert.ok(png.bytes.length > 100);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls, 0);
  for (const file of ['qrCode.ts', 'qrActions.ts', 'QrCodeView.tsx']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /fetch\(|https?:\/\/(?!www\.w3)/, `${file} reaches no outside service`);
  }
});

test('the QR PNG is a valid image whose pixels match the code', () => {
  const matrix = qrMatrix(URL_);
  const { bytes, width } = qrPngBytes(matrix, 1024);
  const png = decodePng(bytes);
  assert.equal(png.width, width);
  const scale = width / (matrix.size + QR_MARGIN * 2);
  assert.equal(scale, Math.floor(scale));
  const at = (row: number, col: number) => png.dark((col + QR_MARGIN) * scale + Math.floor(scale / 2), (row + QR_MARGIN) * scale + Math.floor(scale / 2));
  assert.equal(png.dark(1, 1), false, 'quiet zone is white');
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      assert.equal(at(row, col), matrix.dark[row * matrix.size + col], `module ${row},${col}`);
    }
  }
  // The top-left finder pattern: a dark 7×7 ring with a 3×3 dark centre.
  for (let i = 0; i < 7; i += 1) {
    assert.equal(at(0, i), true);
    assert.equal(at(6, i), true);
  }
  assert.equal(at(1, 1), false);
  assert.equal(at(3, 3), true);
});

test('the saved QR file is named after the sign-up link', () => {
  assert.equal(captureQrFileName(URL_), 's-signup-qr.png');
  assert.equal(captureQrFileName('https://example.test/jane-doe?x=1'), 'jane-doe-signup-qr.png');
  assert.equal(captureQrFileName('not a url'), 'signup-signup-qr.png');
});

// ---------- add a Realtor, then pick them as co-host ----------

const form = (patch: Partial<CaptureEventForm> = {}): CaptureEventForm => ({
  ...newEventForm(new Date('2026-12-03T15:20:00Z'), 'America/New_York'),
  name: 'Open house on Elm',
  ...patch,
});

test('a newly added Realtor joins the picker and becomes the co-host, keeping what was typed', () => {
  const overview = { signupUrl: URL_, cohostOptions: [{ id: 'b', name: 'Bea Brown' }, { id: 'z', name: 'Zed Zane' }] };
  const typed = form({ cohostRealtorId: 'b' });
  const result = applyAddedCohost(overview, typed, { id: 'new', name: 'Mia Moss' });
  assert.deepEqual(result.overview.cohostOptions.map((o) => o.name), ['Bea Brown', 'Mia Moss', 'Zed Zane']);
  assert.equal(result.overview.signupUrl, URL_);
  assert.deepEqual(result.form, { ...typed, cohostRealtorId: 'new' });
  assert.equal(cohostLabel(result.overview.cohostOptions, result.form), 'Mia Moss');
  // Adding the same Realtor again doesn't duplicate them.
  const again = applyAddedCohost(result.overview, result.form, { id: 'new', name: 'Mia Moss' });
  assert.equal(again.overview.cohostOptions.length, 3);
});

test('co-host picker: No co-host first, search, and a former partner can not be picked', () => {
  const options = Array.from({ length: 1250 }, (_, i) => ({ id: `r${i}`, name: `Realtor ${i}` }));
  const all = cohostChoices(options, { cohostRealtorId: null, savedCohostName: null });
  assert.deepEqual(all[0], { id: null, label: 'No co-host', disabled: false });
  assert.equal(all.length, 1251);
  const found = cohostChoices(options, { cohostRealtorId: null, savedCohostName: null }, ' realtor 1249');
  assert.deepEqual(found.map((c) => c.id), ['r1249']);
  const former = cohostChoices(options, { cohostRealtorId: 'gone', savedCohostName: 'Old Pal' });
  assert.deepEqual(former[1], { id: 'gone', label: 'Old Pal (no longer a partner)', disabled: true });
  assert.equal(cohostLabel(options, { cohostRealtorId: 'gone', savedCohostName: 'Old Pal' }), 'Old Pal (no longer a partner)');
});

function fakeDb(rows: unknown[], error: { message: string } | null = null) {
  const calls: unknown[][] = [];
  const query: Record<string, unknown> = {};
  for (const name of ['select', 'ilike', 'order', 'limit', 'upsert']) {
    query[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return query;
    };
  }
  query.then = (resolve: (value: unknown) => unknown) => resolve({ data: rows, error });
  return { calls, db: { from: (table: string) => { calls.push(['from', table]); return query; } } };
}

test('Add Realtor looks the email up first, literally and ignoring case', async () => {
  const { db, calls } = fakeDb([{ id: 'r1', first_name: 'Ann', last_name: 'Lee', email: 'A_B@x.com', brokerage: null, active: true }]);
  const found = await findRealtorByEmail(db, '  a_b@x.com ');
  assert.equal(found?.id, 'r1');
  assert.deepEqual(calls[0], ['from', 'realtors']);
  assert.deepEqual(calls[2], ['ilike', 'email', 'a\\_b@x.com']);
  assert.deepEqual(calls[3], ['order', 'created_at', { ascending: true }]);
  assert.equal(escapeIlikePattern('100%\\'), '100\\%\\\\');
  assert.equal(await findRealtorByEmail(fakeDb([]).db, 'none@x.com'), null);
  await assert.rejects(findRealtorByEmail(fakeDb([], { message: 'denied' }).db, 'x@x.com'), /denied/);
});

test('"Add to my Realtors" links the Realtor to the officer, leaving an existing link alone', async () => {
  const { db, calls } = fakeDb([]);
  await addRealtorToMyList(db, 'r1', 'user-1');
  assert.deepEqual(calls, [
    ['from', 'realtor_assignments'],
    ['upsert', { realtor_id: 'r1', lo_user_id: 'user-1' }, { onConflict: 'realtor_id,lo_user_id', ignoreDuplicates: true }],
  ]);
  await assert.rejects(addRealtorToMyList(fakeDb([], { message: 'nope' }).db, 'r1', 'u'), /nope/);
});

test('the Add Realtor screen never uses a service key', () => {
  for (const file of ['../../screens/realtors/AddRealtorScreen.tsx', '../realtors/realtorDirectoryLink.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /service_role|SERVICE_ROLE|serviceKey/i, file);
  }
});

// ---------- Mark Contacted ----------

const attendee = (id: string, patch: Partial<CaptureAttendee> = {}): CaptureAttendee => ({
  leadSource: 'organic',
  leadId: id,
  attendedAt: '2026-12-03T15:00:00Z',
  createdLead: true,
  marketingOptIn: false,
  sharedWithCohost: false,
  accessible: true,
  name: id,
  email: null,
  phone: null,
  status: 'new',
  canMarkContacted: true,
  ...patch,
});

test('Mark Contacted only takes leads that are before Contacted and the officer can update', () => {
  const list = [
    attendee('new1'),
    attendee('contacted', { status: 'contacted', canMarkContacted: false }),
    attendee('hidden', { accessible: false }),
    attendee('meta1', { leadSource: 'meta' }),
  ];
  assert.deepEqual([...selectableAttendeeKeys(list)], ['organic:new1', 'meta:meta1']);
  const everything = list.map(captureLeadKey);
  assert.deepEqual(keepSelectable(everything, list), ['organic:new1', 'meta:meta1']);
  assert.deepEqual(markContactedBatches(everything, list), [[
    { leadSource: 'organic', leadId: 'new1' },
    { leadSource: 'meta', leadId: 'meta1' },
  ]]);
});

test('Mark Contacted sends at most 200 leads per request', () => {
  const list = Array.from({ length: 450 }, (_, i) => attendee(`l${i}`));
  const batches = markContactedBatches(list.map(captureLeadKey), list);
  assert.deepEqual(batches.map((b) => b.length), [200, 200, 50]);
  assert.equal(new Set(batches.flat().map((l) => l.leadId)).size, 450);
});

// ---------- errors show the server's text ----------

const reply = (status: number, body: unknown): CaptureFetch => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test('server error messages are shown as the server wrote them', async () => {
  const cases: [number, string, string][] = [
    [401, 'Sign in again to use Capture Leads.', 'signin'],
    [403, 'Only a loan officer can capture leads into their own pipeline.', 'not_officer'],
    [400, 'The event has to end after it starts.', 'rejected'],
    [402, 'Your plan does not include Capture Leads.', 'rejected'],
    [500, 'Capture Leads is temporarily unavailable. Try again.', 'retryable'],
    [503, 'Down for maintenance.', 'retryable'],
  ];
  for (const [status, message, kind] of cases) {
    const api = createCaptureLeadsApi(reply(status, { error: message }), 'https://example.test');
    await assert.rejects(api.overview(), (error: unknown) => {
      assert.ok(error instanceof CaptureLeadsError);
      assert.equal(error.message, message);
      assert.equal(error.kind, kind);
      assert.equal(error.retryable, kind === 'retryable');
      return true;
    });
  }
});

test('errors without server text fall back to plain words; network failures are retryable', async () => {
  assert.equal(captureErrorFrom(502, null).message, 'Capture Leads is temporarily unavailable. Try again.');
  assert.equal(captureErrorFrom(400, { error: '   ' }).message, 'Something went wrong. Try again.');
  const offline = createCaptureLeadsApi(async () => { throw new TypeError('Network request failed'); }, 'https://example.test');
  await assert.rejects(offline.detail('general'), (error: CaptureLeadsError) => error.retryable && /reach the server/.test(error.message));
  const expired = createCaptureLeadsApi(async () => { throw new Error('Your session expired. Please sign in again.'); }, 'https://example.test');
  await assert.rejects(expired.overview(), (error: CaptureLeadsError) => error.kind === 'signin' && error.message === 'Your session expired. Please sign in again.');
});

test('requests go to the lead-capture API with the documented shapes', async () => {
  const seen: { url: string; init?: Parameters<CaptureFetch>[1] }[] = [];
  const api = createCaptureLeadsApi(async (url, init) => {
    seen.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ id: 'e1', updated: 2, skipped: 1 }) };
  }, 'https://example.test/');
  await api.overview();
  await api.detail('general');
  await api.saveEvent(saveEventBody(form()));
  await api.cancelEvent('e1');
  await api.resolveCheckin({ checkinId: 'c1', decision: 'dismiss' });
  assert.deepEqual(await api.markContacted('e1', [{ leadSource: 'organic', leadId: 'l1' }]), { updated: 2, skipped: 1 });
  assert.equal(seen[0].url, 'https://example.test/api/crm/lead-capture?action=overview');
  assert.equal(seen[1].url, 'https://example.test/api/crm/lead-capture?action=event&eventId=general');
  const actions = seen.slice(2).map((s) => JSON.parse(s.init!.body!).action);
  assert.deepEqual(actions, ['save-event', 'cancel-event', 'resolve-checkin', 'mark-contacted']);
  assert.ok(seen.slice(2).every((s) => s.init?.method === 'POST'));
});

// ---------- event form ----------

test('a new event starts at the next whole hour for two hours', () => {
  const times = defaultCaptureEventTimes(new Date('2026-12-03T15:20:00Z'), 'America/New_York');
  assert.deepEqual(times, { startsLocal: '2026-12-03T11:00', endsLocal: '2026-12-03T13:00' });
  assert.equal(utcToZonedLocal('2026-07-01T16:00:00Z', 'America/Los_Angeles'), '2026-07-01T09:00');
});

test('the event form checks name, times and zone before sending', () => {
  assert.equal(eventFormProblem(form()), null);
  assert.equal(eventFormProblem(form({ name: '  ' })), 'Enter an event name.');
  assert.match(eventFormProblem(form({ name: 'x'.repeat(121) }))!, /under 120/);
  assert.equal(eventFormProblem(form({ endsLocal: '2026-12-03T10:00' })), 'The event has to end after it starts.');
  assert.equal(eventFormProblem(form({ timeZone: 'Mars/Base' })), 'Choose a time zone.');
  assert.deepEqual(saveEventBody(form({ name: ' Open house ' })), {
    action: 'save-event',
    name: 'Open house',
    startsLocal: '2026-12-03T11:00',
    endsLocal: '2026-12-03T13:00',
    timeZone: 'America/New_York',
    cohostRealtorId: null,
  });
  assert.equal(mergeWall('2026-12-03T11:00', new Date(2026, 11, 24, 18, 45), 'date'), '2026-12-24T11:00');
  assert.equal(mergeWall('2026-12-03T11:00', new Date(2026, 11, 24, 18, 45), 'time'), '2026-12-03T18:45');
});

// ---------- nothing typed is lost ----------

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => { data.set(key, value); },
    removeItem: async (key: string) => { data.delete(key); },
  };
}

test('an open draft comes back after the app restarts, and only for the same account', async () => {
  const storage = memoryStorage();
  const first = createCaptureLeadsStore(storage, 0);
  await first.load('user-1');
  first.set({ open: true, view: { kind: 'form', returnTo: 'home' }, form: form(), selection: { e1: ['organic:l1'] } });
  await new Promise((resolve) => setTimeout(resolve, 5));

  const restarted = createCaptureLeadsStore(storage, 0);
  await restarted.load('user-1');
  assert.equal(restarted.getState().open, true);
  assert.deepEqual(restarted.getState().view, { kind: 'form', returnTo: 'home' });
  assert.equal(restarted.getState().form?.name, 'Open house on Elm');
  assert.deepEqual(restarted.getState().selection, { e1: ['organic:l1'] });

  await restarted.load('user-2');
  assert.equal(restarted.getState().form, null);
  await restarted.clear();
  await restarted.load('user-1');
  assert.equal(restarted.getState().form?.name, 'Open house on Elm', 'clearing user-2 leaves user-1 alone');
  await restarted.clear();
  assert.equal(storage.data.size, 0, 'sign-out forgets the saved draft');
});
