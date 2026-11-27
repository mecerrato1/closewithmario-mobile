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

export const MIN_MESSAGE_LENGTH = 5;
export const MAX_MESSAGE_LENGTH = 4000;
/** The server accepts a 2 MB image, which is this many base64 characters. */
export const MAX_SCREENSHOT_BASE64 = Math.ceil((2 * 1024 * 1024) / 3) * 4;

/** App and phone details only. The server adds who sent it; no lead data goes along. */
export function reportPayload(message: string, details: AppDetails, screenshot: string | null) {
  return {
    message: message.trim(),
    app: {
      version: details.version.slice(0, 40),
      build: (details.build ?? '').slice(0, 40),
      device: (details.device ?? '').slice(0, 80),
      system: details.system.slice(0, 40),
    },
    ...(screenshot ? { screenshot } : {}),
  };
}

/** The server words its own refusals; anything else gets the address to write to. */
export function reportErrorMessage(body: unknown): string {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === 'string' && error ? error : `We could not send your report. Please email ${SUPPORT_EMAIL}.`;
}
