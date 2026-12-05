export const REALTOR_SHARE_UPDATE_STATUS_OPTIONS = [
  { value: 'qualification_in_progress', label: 'Qualification in progress' },
  { value: 'preapproved', label: 'Pre-approved' },
  { value: 'home_search', label: 'Home search' },
  { value: 'offer_submitted', label: 'Offer submitted' },
  { value: 'under_contract', label: 'Under contract' },
  { value: 'loan_in_process', label: 'Loan in process' },
  { value: 'clear_to_close', label: 'Clear to close' },
  { value: 'on_hold', label: 'On hold' },
] as const;

export type RealtorShareUpdateStatus =
  (typeof REALTOR_SHARE_UPDATE_STATUS_OPTIONS)[number]['value'];

export type RealtorShareUpdateDraft = {
  status: RealtorShareUpdateStatus | null;
  nextStep: string | null;
};

export const REALTOR_SHARE_NEXT_STEP_MAX_LENGTH = 280;

const statusLabels = new Map<RealtorShareUpdateStatus, string>(
  REALTOR_SHARE_UPDATE_STATUS_OPTIONS.map((option) => [option.value, option.label])
);

export function getRealtorShareUpdateStatusLabel(value: unknown) {
  return typeof value === 'string'
    ? statusLabels.get(value as RealtorShareUpdateStatus) ?? null
    : null;
}

export function parseRealtorShareUpdateDraft(input: {
  status?: unknown;
  nextStep?: unknown;
}): RealtorShareUpdateDraft {
  const rawStatus = typeof input.status === 'string' ? input.status.trim() : '';
  const nextStep = typeof input.nextStep === 'string' ? input.nextStep.trim() : '';

  if (rawStatus && !statusLabels.has(rawStatus as RealtorShareUpdateStatus)) {
    throw new Error('Choose a valid realtor update status.');
  }

  if (nextStep.length > REALTOR_SHARE_NEXT_STEP_MAX_LENGTH) {
    throw new Error(`Next action must be ${REALTOR_SHARE_NEXT_STEP_MAX_LENGTH} characters or fewer.`);
  }

  if (!rawStatus && nextStep) {
    throw new Error('Choose a status before publishing a next action.');
  }

  return {
    status: rawStatus ? rawStatus as RealtorShareUpdateStatus : null,
    nextStep: nextStep || null,
  };
}
