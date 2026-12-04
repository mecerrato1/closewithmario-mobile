// The Realtors list's "From your Realtor QR" filter. Pure rules, so they run in node tests.
import type { AssignedRealtor } from '../../lib/types/realtors';
import { filterAndSortRealtors, type RealtorDirectoryFilters } from './realtorDirectoryState';

export type RealtorQrAdd = { realtorId: string; addedAt: string };

export const realtorQrIds = (adds: readonly RealtorQrAdd[] | null) => new Set((adds ?? []).map((add) => add.realtorId));

/** The chip shows only when the QR added at least one Realtor. */
export const showRealtorQrChip = (adds: readonly RealtorQrAdd[] | null) => (adds?.length ?? 0) > 0;

/**
 * The officer's QR Realtors, newest first, with the list's search and stage filters applied.
 * A row already loaded on the list wins, since it carries the lead count.
 */
export function realtorQrRows(
  adds: readonly RealtorQrAdd[],
  fetched: readonly AssignedRealtor[],
  loaded: readonly AssignedRealtor[],
  filters: RealtorDirectoryFilters = {}
): AssignedRealtor[] {
  const order = new Map(adds.map((add, index) => [add.realtorId, index]));
  const byId = new Map<string, AssignedRealtor>();
  for (const realtor of [...fetched, ...loaded]) {
    if (order.has(realtor.realtor_id)) byId.set(realtor.realtor_id, realtor);
  }
  const matching = filterAndSortRealtors(Array.from(byId.values()), filters);
  return matching.sort((a, b) => (order.get(a.realtor_id) ?? 0) - (order.get(b.realtor_id) ?? 0));
}

/** Loads the adds, or null when the call fails: the list then shows no chip and no tags. */
export async function loadRealtorQrAdds<T extends RealtorQrAdd>(api: { realtorAdds(): Promise<T[]> }): Promise<T[] | null> {
  try {
    return await api.realtorAdds();
  } catch {
    return null;
  }
}
