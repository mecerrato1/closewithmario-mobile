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

/** A scenario saved on a lead, as the website lists it. */
export type LeadScenarioListItem = {
  id: string;
  name: string;
  updatedAt?: string | null;
  scenarioData: Record<string, unknown>;
  borrowerInputs: Record<string, unknown>;
  qualificationState: Record<string, unknown>;
  resultSnapshot: Record<string, unknown>;
};

/** The scenarios saved on one lead. */
export async function fetchLeadScenarios(
  input: { leadId: string; source: CrmLeadSource },
  request: Requester = authenticatedFetch,
): Promise<LeadScenarioListItem[]> {
  const query = `leadId=${encodeURIComponent(input.leadId)}&source=${encodeURIComponent(input.source)}`;
  const response = await request(`${CRM_API_BASE_URL}/api/leads/scenarios?${query}`, { headers: { Accept: 'application/json' } });
  const text = await response.text();
  let payload: Record<string, any> = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {};
  }
  if (!response.ok) throw new Error(payload.error || `The scenarios could not be loaded (${response.status}).`);
  return Array.isArray(payload.scenarios) ? payload.scenarios.filter((item: any) => item && typeof item.id === 'string') : [];
}
