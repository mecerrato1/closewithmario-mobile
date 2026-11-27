export const SUPPORT_EMAIL = 'info@agentloconnect.com';
export const SUPPORT_URL = 'https://www.agentloconnect.com/support';
export const PRIVACY_URL = 'https://www.agentloconnect.com/privacy';

export type AppDetails = {
  version: string;
  build: string | null;
  device: string | null;
  system: string;
};

export function versionLabel({ version, build }: Pick<AppDetails, 'version' | 'build'>): string {
  return build ? `${version} (${build})` : version;
}

/** A pre-addressed email. It carries app and phone details only, never account or lead data. */
export function problemReportUrl(details: AppDetails): string {
  const body = [
    'What happened?',
    '',
    '',
    'What were you trying to do?',
    '',
    '',
    '---',
    'Please keep the details below',
    `App: ${versionLabel(details)}`,
    `Device: ${details.device ?? 'Unknown'}`,
    `System: ${details.system}`,
  ].join('\r\n');
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('App problem report')}&body=${encodeURIComponent(body)}`;
}
