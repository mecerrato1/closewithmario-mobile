// "Check rates" under the Rate row of a saved Florida purchase scenario with a
// Florida Housing program: reads the published rates once per tap and applies the
// rate of the offering the scenario uses, or asks which offering when more than one
// could apply. Mirrors the website's useScenarioFloridaHousingRate.
import { useEffect, useRef, useState } from 'react';
import {
  PROGRAM_LABELS, decideCheck, newerSheet, rateChoices, rateSourceOf,
  type FloridaHousingRateRecord, type FloridaHousingRateSnapshot, type RateContext, type RateKey,
} from './floridaHousingRate';
import { fetchFloridaHousingRates } from './floridaHousingRatesApi';

export type InlineCheck = 'checking' | 'choose' | 'unavailable' | 'older';

export function useFloridaHousingRateCheck({
  enabled, context, enteredRate, savedRate, savedRateSource, applyRate, fetchSheet = fetchFloridaHousingRates,
}: {
  /** A saved purchase scenario that can be edited. */
  enabled: boolean;
  context: RateContext;
  /** The rate on screen, or null while today's market rate is used. */
  enteredRate: number | null;
  /** The rate the scenario was saved with. */
  savedRate: number | null;
  /** scenarioData.calculatorState.floridaHousingRate as saved. */
  savedRateSource: unknown;
  applyRate: (rate: number) => void;
  fetchSheet?: (signal: AbortSignal) => Promise<FloridaHousingRateSnapshot>;
}) {
  const { key, options, program } = context;
  const [applied, setApplied] = useState<FloridaHousingRateRecord & { key: string }>();
  const [selection, setSelection] = useState<{ key: string; value: RateKey }>();
  const [inlineCheck, setInlineCheck] = useState<InlineCheck>();
  const [sheet, setSheet] = useState<FloridaHousingRateSnapshot>();
  const latestSheet = useRef<FloridaHousingRateSnapshot | undefined>(undefined);
  const pending = useRef<AbortController | null>(null);

  const canLookUp = options.length > 0;
  const rateSource = rateSourceOf(options, applied?.key === key ? applied : savedRateSource, enteredRate);
  const selectedKey = selection?.key === key ? selection.value : rateSource?.offering;

  // A check still out when the rate, the offering or anything that decides which
  // offerings apply changes is dropped, as it is when the screen closes.
  const signature = `${key}|${enteredRate}|${selectedKey}`;
  useEffect(() => {
    setInlineCheck(undefined);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [signature]);

  const apply = (from: FloridaHousingRateSnapshot, offering: RateKey) => {
    const rate = from.rates[offering];
    if (typeof rate !== 'number') return;
    setApplied({ key, offering, rate, publishedOn: from.publishedOn });
    setInlineCheck(undefined);
    applyRate(rate);
  };

  const check = async () => {
    if (pending.current || !canLookUp) return;
    const request = new AbortController();
    pending.current = request;
    setInlineCheck('checking');
    let latest: FloridaHousingRateSnapshot | undefined;
    try {
      latest = newerSheet(latestSheet.current, await fetchSheet(request.signal));
    } catch {
      latest = undefined;
    }
    if (request.signal.aborted) return;
    pending.current = null;
    if (latest) {
      latestSheet.current = latest;
      setSheet(latest);
    }
    const outcome = decideCheck({ options, selectedKey, rateSource, sheet: latest });
    if (outcome.kind === 'apply' && latest) apply(latest, outcome.offering);
    else setInlineCheck(outcome.kind === 'apply' ? undefined : outcome.kind);
  };

  const choices = sheet ? rateChoices(context, sheet) : [];
  const selected = choices.length === 1 && !choices[0].disabled
    ? choices[0]
    : choices.find((choice) => choice.value === selectedKey && !choice.disabled);
  const sheetRate = selected?.rate ?? null;
  const publishedOn = rateSource?.publishedOn;
  const savedRateMatchesDraft = savedRate !== null && enteredRate !== null && savedRate === enteredRate;
  // Offered until a check shows the rate on screen is already the latest published one.
  const canCheck = enabled && canLookUp && savedRateMatchesDraft && Boolean(
    inlineCheck || !publishedOn || !sheet || publishedOn !== sheet.publishedOn || (sheetRate !== null && sheetRate !== enteredRate),
  );

  return {
    /** What to save at calculatorState.floridaHousingRate; null removes it. */
    rateSource,
    publishedOn,
    /** Show the date line under the Rate row. */
    visible: enabled && canLookUp && Boolean(publishedOn || canCheck),
    canCheck,
    inlineCheck,
    programLabel: program ? PROGRAM_LABELS[program] : '',
    choices: inlineCheck === 'choose' ? choices : [],
    sheet,
    check,
    choose: (value: RateKey) => {
      const choice = choices.find((item) => item.value === value && !item.disabled);
      if (inlineCheck !== 'choose' || !sheet || !choice
        || (rateSource?.publishedOn && rateSource.publishedOn > sheet.publishedOn)) return;
      setSelection({ key, value: choice.value });
      apply(sheet, choice.value);
    },
    /** Closes the list of offerings without changing the rate. */
    dismissChoice: () => setInlineCheck((current) => (current === 'choose' ? undefined : current)),
  };
}
