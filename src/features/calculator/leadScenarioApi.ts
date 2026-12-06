// Saving a scenario to a lead through the website's API, the same call its
// Scenario Builder makes.
import { authenticatedFetch } from '../../lib/authenticatedFetch';
import { CRM_API_BASE_URL, type CrmLeadSource } from '../leads/crmLeadApi';
import type { PurchaseScenarioRecord } from '../../lib/websiteMortgage/lib/mortgage/scenarioRecord';

type Requester = (input: string, init?: RequestInit) => Promise<Response>;

/** Creates a scenario on the lead, or replaces the one named by scenarioId. */
export async function saveLeadScenario(
  input: {
    leadId: string;
    source: CrmLeadSource;
    scenarioId?: string | null;
    name?: string;
    record: PurchaseScenarioRecord;
  },
  request: Requester = authenticatedFetch,
): Promise<Record<string, any>> {
  const response = await request(`${CRM_API_BASE_URL}/api/leads/scenarios`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'save',
      leadId: input.leadId,
      source: input.source,
      ...(input.scenarioId ? { scenarioId: input.scenarioId } : {}),
      ...(input.name ? { name: input.name } : {}),
      ...input.record,
    }),
  });
  const text = await response.text();
  let payload: Record<string, any> = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {};
  }
  if (!response.ok) throw new Error(payload.error || `The scenario was not saved (${response.status}).`);
  return payload;
}
