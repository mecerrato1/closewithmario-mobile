// One of a lead's saved scenarios open in the app, whatever its kind.
import { getScenarioKind, type ScenarioKind } from '../../lib/websiteMortgage/lib/mortgage/scenarioKind';
import type { PurchaseScenarioRecord, PurchaseScenarioRecordLead, PurchaseScenarioRecordParts } from '../../lib/websiteMortgage/lib/mortgage/scenarioRecord';

export type { ScenarioKind };
export type SavedRecord = PurchaseScenarioRecordParts;

/** Stands for "a new purchase scenario" where a saved scenario's id is expected. */
export const NEW_SCENARIO = 'new';
export type NewScenarioId = 'new' | 'new:refinance' | 'new:second_lien';

export const newScenarioId = (kind: ScenarioKind): NewScenarioId =>
  (kind === 'purchase' ? NEW_SCENARIO : `new:${kind}`) as NewScenarioId;

/** The kind a "new scenario" id asks for, or null when the id is a saved scenario's. */
export const kindOfNewId = (id: string): ScenarioKind | null =>
  id === NEW_SCENARIO ? 'purchase' : id === 'new:refinance' ? 'refinance' : id === 'new:second_lien' ? 'second_lien' : null;

export const KIND_LABEL: Record<ScenarioKind, string> = { purchase: 'Purchase', refinance: 'Refinance', second_lien: '2nd lien' };

export type ScenarioSibling = { id: string; name: string; canOpen: boolean; kind?: ScenarioKind };

/** One of a lead's saved scenarios, or a new one for that lead. */
export type LeadScenarioSession = {
  leadName: string;
  /** Null for a new scenario. */
  scenarioName: string | null;
  /** Null for a new scenario. */
  existing: SavedRecord | null;
  /** What a new scenario is. A saved one says so itself. */
  kind?: ScenarioKind;
  lead?: PurchaseScenarioRecordLead;
  /** The lead's property state, where a new scenario starts. */
  leadState?: string | null;
  /** This scenario's id among the lead's saved scenarios. Null for a new one. */
  scenarioId?: string | null;
  /** The lead's saved scenarios, this one included, to jump between them. */
  siblings?: ScenarioSibling[];
  /** Opens another of the lead's scenarios, or a new one (a NewScenarioId), in place of this one. */
  onSwitch?: (id: string) => void;
  /** Saves to the lead. Rejects with a message to show when it fails. */
  onSave: (record: PurchaseScenarioRecord, name: string | undefined) => Promise<void>;
};

export const kindOfSession = (session: LeadScenarioSession): ScenarioKind =>
  (session.existing ? getScenarioKind(session.existing) : session.kind ?? 'purchase');

/** The id the session answers to among its siblings and the "new" choices. */
export const sessionId = (session: LeadScenarioSession) => session.scenarioId ?? newScenarioId(kindOfSession(session));

export const siblingOf = (scenario: { id: string; name?: string | null; scenarioData?: unknown; resultSnapshot?: unknown }): ScenarioSibling => ({
  id: scenario.id,
  name: scenario.name || 'Saved scenario',
  canOpen: true,
  kind: getScenarioKind(scenario),
});
