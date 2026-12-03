// Same behavior as the web's src/sections/admin/crm/utils/realtorDirectoryLink.ts: before creating
// a Realtor, look for one already using the email, and offer to add that one to the officer's list.
// Every call runs with the officer's own signed-in Supabase session; row-level security decides.

type Query = PromiseLike<{ data: unknown; error: { message?: string } | null }> & {
  select(columns: string): Query;
  ilike(column: string, pattern: string): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
  upsert(row: Record<string, unknown>, options: { onConflict: string; ignoreDuplicates: boolean }): Query;
};
export type RealtorDb = { from(table: string): unknown };

export type ExistingRealtor = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  brokerage: string | null;
  active: boolean | null;
};

const EXISTING_REALTOR_COLUMNS = 'id, first_name, last_name, email, brokerage, active';

/** `_`, `%` and `\` are wildcards to ilike; an email must match literally. */
export function escapeIlikePattern(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function realtorDisplayName(realtor: Pick<ExistingRealtor, 'first_name' | 'last_name' | 'email'>) {
  return `${realtor.first_name || ''} ${realtor.last_name || ''}`.trim() || realtor.email || 'Realtor';
}

/**
 * The Realtor already using this email, ignoring case; the oldest if there are several. Throws on
 * a failed read so a Realtor is never created twice because the check could not run.
 */
export async function findRealtorByEmail(db: RealtorDb, email: string): Promise<ExistingRealtor | null> {
  const { data, error } = await (db.from('realtors') as Query)
    .select(EXISTING_REALTOR_COLUMNS)
    .ilike('email', escapeIlikePattern(email.trim()))
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw new Error(error.message || 'Could not check for an existing Realtor.');
  return ((data as ExistingRealtor[] | null)?.[0]) ?? null;
}

/** Puts a Realtor on the officer's list. An existing link is left as it is. */
export async function addRealtorToMyList(db: RealtorDb, realtorId: string, userId: string) {
  const { error } = await (db.from('realtor_assignments') as Query).upsert(
    { realtor_id: realtorId, lo_user_id: userId },
    { onConflict: 'realtor_id,lo_user_id', ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message || 'Could not add this Realtor to your list.');
}
