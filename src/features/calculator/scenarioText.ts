// Texting a comparison image to the borrower through the website's texting line
// (POST /api/leads/scenario-mms), the same request its Scenario Builder makes.
// No React, so it can be tested.
import { CRM_API_BASE_URL, type CrmLeadSource } from '../leads/crmLeadApi';

type Requester = (input: string, init?: RequestInit) => Promise<Response>;
const defaultRequester: Requester = async (input, init) => {
  const { authenticatedFetch } = await import('../../lib/authenticatedFetch');
  return authenticatedFetch(input, init);
};

/** The website's limits for the picture. */
export const MAX_IMAGE_BYTES = 3_000_000;
export const MAX_IMAGE_WIDTH_PX = 4000;
export const MAX_CAPTION_LENGTH = 1600;
export const MAX_TEXT_SCENARIOS = 7;

export type ScenarioTextTarget = { leadId: string; leadSource: CrmLeadSource; scenarioIds: string[] };

export type ScenarioTextPreview = {
  recipient: { name: string; phone: string };
  loanOfficer: { name: string; phone: string };
  scenarioNames: string[];
  defaultCaption: string;
};

export type ScenarioTextStatus = 'text_queued' | 'waiting_for_text' | 'image_queued' | 'delivered' | 'failed' | 'unknown';

export type ScenarioTextDelivery = {
  deliveryStatus: ScenarioTextStatus;
  error: string | null;
  duplicate: boolean;
};

/** A failed request. mayHaveSent is false only when the website says nothing went out. */
export class ScenarioTextError extends Error {
  constructor(message: string, readonly status: number, readonly mayHaveSent: boolean) {
    super(message);
  }
}

/** Decoded size of base64 text, without decoding it. */
export function base64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/** The request id that makes a retry of the same send safe. */
export function newRequestId(random: () => number = Math.random): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (slot) => {
    const value = Math.floor(random() * 16);
    return (slot === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });
}

const STATUSES: ScenarioTextStatus[] = ['text_queued', 'waiting_for_text', 'image_queued', 'delivered', 'failed', 'unknown'];

function deliveryOf(payload: Record<string, unknown>): ScenarioTextDelivery {
  const status = STATUSES.includes(payload.deliveryStatus as ScenarioTextStatus)
    ? (payload.deliveryStatus as ScenarioTextStatus)
    : 'unknown';
  return {
    deliveryStatus: status,
    error: typeof payload.error === 'string' && payload.error ? payload.error : null,
    duplicate: payload.duplicate === true,
  };
}

/** Whether the website is still working on the message, so its status is worth asking again. */
export const stillSending = (status: ScenarioTextStatus) =>
  status === 'text_queued' || status === 'waiting_for_text' || status === 'image_queued';

export function statusMessage(delivery: ScenarioTextDelivery): string {
  switch (delivery.deliveryStatus) {
    case 'delivered': return 'Delivered.';
    case 'failed': return delivery.error || 'The text failed to send.';
    case 'unknown': return 'Sent to the texting line. Delivery is not confirmed yet.';
    default: return 'Sending…';
  }
}

async function post(body: Record<string, unknown>, action: string, request: Requester) {
  let response: Response;
  try {
    response = await request(`${CRM_API_BASE_URL}/api/leads/scenario-mms`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...body }),
    });
  } catch (error: any) {
    // The request may have reached the website before the connection dropped.
    throw new ScenarioTextError(error?.message || 'No connection.', 0, action === 'send');
  }
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {};
  }
  if (!response.ok) {
    const message = typeof payload.error === 'string' && payload.error
      ? payload.error
      : response.status === 413 ? 'The picture is too large to text.' : `The request failed (${response.status}).`;
    // 4xx answers are refusals: nothing was sent. Otherwise only an explicit "false" is trusted.
    const refused = response.status >= 400 && response.status < 500;
    throw new ScenarioTextError(message, response.status, action === 'send' && !refused && payload.mayHaveSent !== false);
  }
  return payload;
}

const targetBody = (target: ScenarioTextTarget) => ({
  leadId: target.leadId,
  leadSource: target.leadSource,
  scenarioIds: target.scenarioIds,
});

/** Who the text goes to and the suggested wording. Sends nothing. */
export async function previewScenarioText(target: ScenarioTextTarget, request: Requester = defaultRequester): Promise<ScenarioTextPreview> {
  const payload = await post(targetBody(target), 'bootstrap', request);
  const person = (value: unknown) => {
    const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    return { name: String(record.name ?? ''), phone: String(record.phone ?? '') };
  };
  return {
    recipient: person(payload.recipient),
    loanOfficer: person(payload.loanOfficer),
    scenarioNames: Array.isArray(payload.scenarioNames) ? payload.scenarioNames.map(String) : [],
    defaultCaption: typeof payload.defaultCaption === 'string' ? payload.defaultCaption : '',
  };
}

/** Sends the picture and caption. Repeating the call with the same requestId does not send twice. */
export async function sendScenarioText(
  input: ScenarioTextTarget & { requestId: string; caption: string; imageBase64: string },
  request: Requester = defaultRequester,
): Promise<ScenarioTextDelivery> {
  const caption = input.caption.trim();
  if (!caption) throw new ScenarioTextError('Write a message to go with the picture.', 0, false);
  if (caption.length > MAX_CAPTION_LENGTH) throw new ScenarioTextError(`The message is over ${MAX_CAPTION_LENGTH} characters.`, 0, false);
  if (base64Bytes(input.imageBase64) > MAX_IMAGE_BYTES) throw new ScenarioTextError('The picture is too large to text.', 0, false);
  const payload = await post(
    { ...targetBody(input), requestId: input.requestId, caption, imageBase64: input.imageBase64.replace(/^data:image\/png;base64,/, '') },
    'send',
    request,
  );
  return deliveryOf(payload);
}

export async function scenarioTextStatus(
  input: { leadId: string; leadSource: CrmLeadSource; requestId: string },
  request: Requester = defaultRequester,
): Promise<ScenarioTextDelivery> {
  return deliveryOf(await post({ leadId: input.leadId, leadSource: input.leadSource, requestId: input.requestId }, 'status', request));
}
