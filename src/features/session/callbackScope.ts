import { isAssisting, pickedLoanOfficerId, type Workspace } from './workspace';

export type ScopedCallback = { lead_id?: string | null; meta_ad_id?: string | null };

/** Loan officer of each callback's lead, by `callbackLeadKey`. Missing means not looked up. */
export type CallbackOwners = Record<string, string | null>;

export function callbackLeadKey(callback: ScopedCallback): string | null {
  if (callback.meta_ad_id) return `meta:${callback.meta_ad_id}`;
  return callback.lead_id ? `lead:${callback.lead_id}` : null;
}

/**
 * Follows the My leads / Assisting switch. These are the person's own reminders, so one
 * whose lead owner is unknown stays visible rather than being silently hidden.
 */
export function callbacksForWorkspace<T extends ScopedCallback>(
  callbacks: T[],
  owners: CallbackOwners,
  workspace: Workspace
): T[] {
  if (!workspace.assisted.length) return callbacks;
  const assisting = isAssisting(workspace);
  const picked = pickedLoanOfficerId(workspace);
  const assisted = new Set(workspace.assisted.map((lo) => lo.id));

  return callbacks.filter((callback) => {
    const key = callbackLeadKey(callback);
    // A reminder with no lead belongs with your own work, if you have any.
    if (!key) return !assisting || !workspace.hasOwn;
    const owner = owners[key];
    if (owner === undefined) return true;
    const theirs = owner !== null && assisted.has(owner);
    if (!assisting) return !theirs;
    return picked ? owner === picked : theirs;
  });
}
