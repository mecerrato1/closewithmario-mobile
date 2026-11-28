// When the person sent in their details, so the loan officer can say where and
// when on a call. Same rule as the website: created_time, then created_at.

type Intake = { created_time?: string | null; created_at?: string | null };

/** "Nov 27, 2026 at 4:12 PM" in the phone's time zone, or null without a usable date. */
export function submittedAtLabel(lead: Intake, timeZone?: string): string | null {
  const date = [lead.created_time, lead.created_at]
    .map((value) => new Date(value || ''))
    .find((value) => !Number.isNaN(value.getTime()));
  if (!date) return null;
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  return `${day} at ${time}`;
}
