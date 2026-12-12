/** Current agency name. Persisted PHCD/phcd IDs remain stable for existing scenarios and requests. */
export function dpaProgramLabel(value: string): string {
  return value.replace(/\bPHCD\b/gi, 'HCD');
}
