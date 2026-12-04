import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCaptureLeadsApi, parseOverview, type CaptureFetch } from './captureLeadsApi';
import { createCaptureLeadsStore } from './captureLeadsStore';
import type { CaptureOverview, CaptureRealtorAdd } from './captureLeadsTypes';
import {
  captureQrFileName,
  normalizeRealtorConnectPlace,
  realtorAddBadge,
  realtorAddedLine,
  realtorConnectLink,
} from './captureLeadsUi';
import { loadRealtorQrAdds, realtorQrIds, realtorQrRows, showRealtorQrChip } from '../realtors/realtorQrFilter';
import { REMOVE_REALTOR_PATH, removeRealtorFromMyList, type RemoveRealtorFetch } from '../realtors/realtorListApi';
import type { AssignedRealtor } from '../../lib/types/realtors';

const CONNECT = 'https://www.closewithmario.com/jane-doe/connect';
const BASE = 'https://www.closewithmario.com';

const baseOverview = {
  signupUrl: 'https://www.closewithmario.com/jane-doe/signup',
  brand: 'close-with-mario',
  officerName: 'Jane Doe',
  cohostOptions: [],
  events: [],
  general: { signups: 0, needsReview: 0 },
} as CaptureOverview;

const add = (realtorId: string, extra: Partial<CaptureRealtorAdd> = {}): CaptureRealtorAdd => ({
  realtorId,
  name: `Realtor ${realtorId}`,
  addedAt: '2026-12-03T23:05:00.000Z',
  place: null,
  created: true,
  ...extra,
});

function fetchReturning(status: number, body: unknown, seen: { url: string; init?: unknown }[] = []): CaptureFetch {
  return async (url, init) => {
    seen.push({ url, init });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
}

// ---------- overview ----------

test('an overview with the Realtor QR fields keeps them', () => {
  const parsed = parseOverview({
    ...baseOverview,
    connectUrl: CONNECT,
    recentRealtors: [add('a', { place: ' Doral Chamber mixer ', created: false })],
    recentRealtorsUnavailable: false,
  });
  assert.equal(parsed.connectUrl, CONNECT);
  assert.deepEqual(parsed.recentRealtors, [add('a', { place: 'Doral Chamber mixer', created: false })]);
  assert.equal(parsed.recentRealtorsUnavailable, false);
});

test('an overview from an older server, without the Realtor QR fields, still works and hides the Realtor QR', () => {
  const parsed = parseOverview({ ...baseOverview });
  assert.equal(parsed.connectUrl, undefined);
  assert.deepEqual(parsed.recentRealtors, []);
  assert.equal(parsed.recentRealtorsUnavailable, false);
  assert.equal(parsed.signupUrl, baseOverview.signupUrl);
});

test('an overview whose Realtor list could not be read says so, and odd rows are dropped', () => {
  const parsed = parseOverview({
    ...baseOverview,
    connectUrl: CONNECT,
    recentRealtors: [{ name: 'no id' }, null, add('b')] as unknown as CaptureRealtorAdd[],
    recentRealtorsUnavailable: true,
  });
  assert.equal(parsed.recentRealtorsUnavailable, true);
  assert.deepEqual(
    parsed.recentRealtors?.map((item) => item.realtorId),
    ['b']
  );
  assert.equal(parseOverview({ ...baseOverview, connectUrl: 'javascript:alert(1)' }).connectUrl, undefined);
});

test('the overview request goes through the API client and is parsed', async () => {
  const api = createCaptureLeadsApi(fetchReturning(200, { ...baseOverview, connectUrl: CONNECT }), BASE);
  const overview = await api.overview();
  assert.equal(overview.connectUrl, CONNECT);
  assert.deepEqual(overview.recentRealtors, []);
});

// ---------- place label ----------

test('the Realtor QR link adds the place label only when there is one', () => {
  assert.equal(realtorConnectLink(CONNECT, ''), CONNECT);
  assert.equal(realtorConnectLink(CONNECT, '   '), CONNECT);
  assert.equal(realtorConnectLink(CONNECT, null), CONNECT);
  assert.equal(realtorConnectLink(CONNECT, '  Doral   Chamber  mixer '), `${CONNECT}?at=Doral%20Chamber%20mixer`);
});

test('a place label is cut to 80 characters', () => {
  const long = 'a'.repeat(81);
  assert.equal(normalizeRealtorConnectPlace(long), 'a'.repeat(80));
  assert.equal(normalizeRealtorConnectPlace(`${'b'.repeat(79)} xyz`), `${'b'.repeat(79)}`);
  assert.equal(realtorConnectLink(CONNECT, 'c'.repeat(200)), `${CONNECT}?at=${'c'.repeat(80)}`);
});

test('a place label with control characters is dropped; tabs and line breaks just become spaces', () => {
  assert.equal(normalizeRealtorConnectPlace('Doral\u0000 mixer'), null);
  assert.equal(normalizeRealtorConnectPlace('Doral\u001b[31m'), null);
  assert.equal(normalizeRealtorConnectPlace('Doral\u007f'), null);
  assert.equal(realtorConnectLink(CONNECT, 'Doral\u0007'), CONNECT);
  assert.equal(normalizeRealtorConnectPlace('Doral\tChamber\nmixer'), 'Doral Chamber mixer');
});

test('a place label is URL-encoded', () => {
  assert.equal(realtorConnectLink(CONNECT, 'Smith & Co #2'), `${CONNECT}?at=Smith%20%26%20Co%20%232`);
  assert.equal(realtorConnectLink(CONNECT, 'Mixer 🎉'), `${CONNECT}?at=Mixer%20%F0%9F%8E%89`);
  assert.equal(new URL(realtorConnectLink(CONNECT, 'a=b?c/d')).searchParams.get('at'), 'a=b?c/d');
});

test('the saved Realtor QR file is named after the link, apart from the buyer QR', () => {
  assert.equal(captureQrFileName(`${CONNECT}?at=Doral`, 'realtor'), 'jane-doe-realtor-qr.png');
  assert.equal(captureQrFileName(baseOverview.signupUrl), 'jane-doe-signup-qr.png');
  assert.equal(captureQrFileName(baseOverview.signupUrl, 'buyer'), 'jane-doe-signup-qr.png');
});

test('each added Realtor shows a badge and the date, time and place', () => {
  assert.equal(realtorAddBadge({ created: true }), 'New Realtor');
  assert.equal(realtorAddBadge({ created: false }), 'Added to your list');
  const withPlace = realtorAddedLine({ addedAt: '2026-12-03T23:05:00.000Z', place: 'Doral Chamber mixer' });
  assert.match(withPlace, /^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2}\s?[AP]M · Doral Chamber mixer$/);
  assert.doesNotMatch(realtorAddedLine({ addedAt: '2026-12-03T23:05:00.000Z', place: null }), /·/);
  assert.equal(realtorAddedLine({ addedAt: 'not a date', place: 'Doral' }), 'Doral');
});

// ---------- realtor-adds and the Realtors list filter ----------

test('realtorAdds() reads every Realtor the QR added', async () => {
  const seen: { url: string; init?: unknown }[] = [];
  const api = createCaptureLeadsApi(fetchReturning(200, { realtors: [add('a'), add('b', { created: false })] }, seen), BASE);
  const adds = await api.realtorAdds();
  assert.equal(seen[0].url, `${BASE}/api/crm/lead-capture?action=realtor-adds`);
  assert.deepEqual(
    adds.map((item) => [item.realtorId, item.created]),
    [
      ['a', true],
      ['b', false],
    ]
  );
});

test('if realtorAdds() fails, the Realtors list hides the filter and shows no error', async () => {
  for (const status of [401, 403, 500]) {
    const api = createCaptureLeadsApi(fetchReturning(status, { error: 'nope' }), BASE);
    const adds = await loadRealtorQrAdds(api);
    assert.equal(adds, null);
    assert.equal(showRealtorQrChip(adds), false);
    assert.equal(realtorQrIds(adds).size, 0);
  }
  const offline = createCaptureLeadsApi(async () => {
    throw new TypeError('Network request failed');
  }, BASE);
  assert.equal(showRealtorQrChip(await loadRealtorQrAdds(offline)), false);
  assert.equal(showRealtorQrChip([]), false);
  assert.equal(showRealtorQrChip([add('a')]), true);
});

const realtor = (id: string, extra: Partial<AssignedRealtor> = {}) =>
  ({
    realtor_id: id,
    first_name: `First${id}`,
    last_name: `Last${id}`,
    brokerage: 'Sample Realty',
    phone: null,
    email: null,
    relationship_stage: 'warm',
    last_touched_at: '',
    lead_count: 0,
    ...extra,
  } as AssignedRealtor);

test('the QR filter shows only QR Realtors, newest first, and respects search and stage', () => {
  const adds = [add('new'), add('mid'), add('old')];
  const fetched = [realtor('old'), realtor('new', { relationship_stage: 'hot' }), realtor('mid')];
  const loaded = [realtor('mid', { lead_count: 4 }), realtor('not-from-qr')];
  const rows = realtorQrRows(adds, fetched, loaded);
  assert.deepEqual(
    rows.map((row) => row.realtor_id),
    ['new', 'mid', 'old']
  );
  assert.equal(rows[1].lead_count, 4, 'a row already on the list keeps its lead count');
  assert.deepEqual(
    realtorQrRows(adds, fetched, loaded, { stage: 'hot' }).map((row) => row.realtor_id),
    ['new']
  );
  assert.deepEqual(
    realtorQrRows(adds, fetched, loaded, { search: 'lastold' }).map((row) => row.realtor_id),
    ['old']
  );
  // A QR Realtor no longer on the officer's list simply isn't returned.
  assert.deepEqual(realtorQrRows([add('gone')], [], loaded), []);
});

// ---------- the screen remembers the Realtor tab and place ----------

test('the chosen QR tab and the place label survive an app restart', async () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: async (key: string) => {
      data.delete(key);
    },
  };
  const first = createCaptureLeadsStore(storage, 0);
  await first.load('officer-1');
  first.set({ qrTab: 'realtor', realtorPlace: 'Doral Chamber mixer' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = createCaptureLeadsStore(storage, 0);
  await second.load('officer-1');
  assert.equal(second.getState().qrTab, 'realtor');
  assert.equal(second.getState().realtorPlace, 'Doral Chamber mixer');
  await second.load('officer-2');
  assert.equal(second.getState().qrTab, 'buyer', 'Buyer QR is the default');
  assert.equal(second.getState().realtorPlace, '');
});

// ---------- Remove from my list ----------

function removeFetch(status: number | 'offline' | 'signin', body: unknown = {}) {
  const seen: { url: string; init: Parameters<RemoveRealtorFetch>[1] }[] = [];
  const fetcher: RemoveRealtorFetch = async (url, init) => {
    seen.push({ url, init });
    if (status === 'offline') throw new TypeError('Network request failed');
    if (status === 'signin') throw new Error('Your session expired. Please sign in again.');
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fetcher, seen };
}

const V4 = '0b6f8f3e-6a2b-4c55-9d1e-2f4a7c9b1e00';
const V8 = '01936f7a-8b2c-8d3e-9f40-a1b2c3d4e5f6';

test('Remove from my list sends exactly the realtor ID and scope to /api/delete-realtor', async () => {
  const { fetcher, seen } = removeFetch(200, { success: true, action: 'unassigned', message: 'Removed from your list' });
  const result = await removeRealtorFromMyList(V4, fetcher, `${BASE}/`);
  assert.equal(seen[0].url, `${BASE}${REMOVE_REALTOR_PATH}`);
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(seen[0].init.body), { realtorId: V4, scope: 'my-list' });
  assert.deepEqual(Object.keys(JSON.parse(seen[0].init.body)), ['realtorId', 'scope']);
  assert.deepEqual(result, { ok: true, message: 'Removed from your list' });
});

test('a v7 or v8 realtor ID is sent as is; the app does not check UUID versions', async () => {
  const { fetcher, seen } = removeFetch(200, { success: true });
  assert.equal((await removeRealtorFromMyList(V8, fetcher, BASE)).ok, true);
  assert.equal(JSON.parse(seen[0].init.body).realtorId, V8);
});

test('404, 403, 400 and 5xx keep the screen open with the server text', async () => {
  const cases: [number, string, string, boolean][] = [
    [404, 'This Realtor is not on your list.', 'not_on_list', false],
    [403, 'Only loan officers have a Realtors list', 'forbidden', false],
    [400, 'Realtor ID is required', 'rejected', false],
    [500, 'Could not remove this Realtor. Try again.', 'retryable', true],
    [503, 'Down for maintenance', 'retryable', true],
  ];
  for (const [status, error, kind, retryable] of cases) {
    const result = await removeRealtorFromMyList(V4, removeFetch(status, { error }).fetcher, BASE);
    assert.equal(result.ok, false);
    if (result.ok) continue;
    assert.equal(result.message, error, `status ${status} shows the server text`);
    assert.equal(result.kind, kind);
    assert.equal(result.retryable, retryable);
  }
});

test('401 asks to sign in again; a network failure shows the offline message with Retry', async () => {
  const unauthorized = await removeRealtorFromMyList(V4, removeFetch(401, {}).fetcher, BASE);
  assert.equal(!unauthorized.ok && unauthorized.kind, 'signin');
  const expired = await removeRealtorFromMyList(V4, removeFetch('signin').fetcher, BASE);
  assert.equal(!expired.ok && expired.kind, 'signin');
  const offline = await removeRealtorFromMyList(V4, removeFetch('offline').fetcher, BASE);
  assert.equal(offline.ok, false);
  if (!offline.ok) {
    assert.equal(offline.message, 'Could not reach the server. Check your connection and try again.');
    assert.equal(offline.retryable, true);
  }
});

test('the app no longer deletes Realtor rows itself', () => {
  for (const file of ['../../screens/realtors/RealtorDetailScreen.tsx', '../../lib/supabase/realtors.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /from\(\s*['"]realtors['"]\s*\)[\s\S]{0,80}?\.delete\(/, `${file} deletes realtors`);
    assert.doesNotMatch(
      source,
      /from\(\s*['"]realtor_assignments['"]\s*\)[\s\S]{0,80}?\.delete\(/,
      `${file} deletes realtor_assignments`
    );
    assert.doesNotMatch(source, /deleteRealtor\b/);
  }
  const detail = readFileSync(new URL('../../screens/realtors/RealtorDetailScreen.tsx', import.meta.url), 'utf8');
  assert.match(detail, /Remove from my list/);
  assert.match(detail, /canRemoveFromList = userRole === 'loan_officer'/);
  assert.match(detail, /'Remove from your list\?', 'They stay in the shared directory and on your leads\.'/);
});
