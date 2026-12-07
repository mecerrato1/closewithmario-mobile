// src/lib/mortgage/scenarioKind.ts
//
// One way to tell a saved scenario's kind. React-free, no imports: the app's sync script
// copies it with the record builders.

export type ScenarioKind = 'purchase' | 'refinance' | 'second_lien';

type RecordPart = Record<string, unknown>;

function asRecord(value: unknown): RecordPart | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordPart) : null;
}

function asKind(value: unknown): ScenarioKind | null {
  return value === 'refinance' || value === 'second_lien' || value === 'purchase' ? value : null;
}

/**
 * The kind of a saved scenario: scenarioData.scenarioKind, then the result snapshot's.
 * Purchase scenarios saved before the kind was written, and any record without one, are
 * purchases.
 */
export function getScenarioKind(
  record: { scenarioData?: unknown; resultSnapshot?: unknown } | null | undefined
): ScenarioKind {
  return (
    asKind(asRecord(record?.scenarioData)?.scenarioKind) ??
    asKind(asRecord(record?.resultSnapshot)?.scenarioKind) ??
    'purchase'
  );
}
