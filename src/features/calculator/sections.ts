// The lines of a breakdown, as plain data, so each kind of scenario can describe its own.
export type SectionLine = {
  label: string;
  amount?: number;
  /** Shown instead of an amount: a rate, a percentage. */
  text?: string;
  /** Left out when the amount is zero. */
  hideZero?: boolean;
  /** Something taken away, shown with a minus sign. */
  negative?: boolean;
  total?: boolean;
  /** The amount came from the live quote. */
  live?: boolean;
  /** Lines behind this one, shown when it is opened. */
  details?: SectionLine[];
};

export type Section = { title: string; lines: SectionLine[] };

export const shownLines = (lines: SectionLine[]) =>
  lines.filter((line) => !(line.hideZero && !(Math.abs(line.amount ?? 0) > 0.004)));
