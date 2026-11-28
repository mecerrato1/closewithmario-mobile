/** Info for a lead not reached yet, so the first call has their details; otherwise Activity. */
export function openingTab(status: string | null | undefined): 'info' | 'activity' {
  return !status || status === 'new' || status === 'attempting_contact' ? 'info' : 'activity';
}
