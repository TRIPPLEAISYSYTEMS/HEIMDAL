import QRCode from 'qrcode';
import {
  HEIMDAL_GITHUB_PAGES_URL,
  HEIMDAL_RELEASES_URL,
} from '../androidBridge';
import type { PairingSession } from './platformRiskClient';

const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOCAL_PAIRING_TTL_MS = 5 * 60 * 1000;

export interface LocalPairingSession extends PairingSession {
  webUrl: string;
  isLocalFallback: true;
}

export function generateClientPairingCode(): string {
  const randomBytes = new Uint8Array(6);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = 'HEIM-';
  for (let i = 0; i < 6; i++) {
    code += PAIRING_ALPHABET[randomBytes[i] % PAIRING_ALPHABET.length];
  }
  return code;
}

export function buildPairingDeepLink(code: string): string {
  return `heimdal://pair?code=${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function buildPairingWebUrl(code: string, baseUrl: string = HEIMDAL_GITHUB_PAGES_URL): string {
  try {
    const parsed = new URL(baseUrl);
    parsed.searchParams.set('action', 'pair');
    parsed.searchParams.set('code', code.trim().toUpperCase());
    return parsed.toString();
  } catch {
    return `${HEIMDAL_GITHUB_PAGES_URL}?action=pair&code=${encodeURIComponent(code.trim().toUpperCase())}`;
  }
}

export async function renderQrDataUrl(payload: string, width = 240): Promise<string> {
  return QRCode.toDataURL(payload, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#041621',
      light: '#E6F8FC',
    },
  });
}

export async function buildLocalPairingSession(
  existingCode?: string,
  baseUrl?: string
): Promise<LocalPairingSession> {
  const normalizedCode = (existingCode?.trim().toUpperCase() || generateClientPairingCode()).slice(0, 16);
  const qrUri = buildPairingDeepLink(normalizedCode);
  const webUrl = buildPairingWebUrl(normalizedCode, baseUrl);
  const qrSvgDataUrl = await renderQrDataUrl(qrUri, 240);

  return {
    code: normalizedCode,
    qrUri,
    webUrl,
    qrSvgDataUrl,
    expiresAt: new Date(Date.now() + LOCAL_PAIRING_TTL_MS).toISOString(),
    isLocalFallback: true,
  };
}

export function getPhoneQrTargets(): Array<{ id: 'web' | 'apk'; label: string; url: string; hint: string }> {
  const currentUrl =
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    !window.location.hostname.includes('localhost')
      ? `${window.location.origin}${window.location.pathname}`
      : HEIMDAL_GITHUB_PAGES_URL;

  return [
    {
      id: 'web',
      label: 'Web App',
      url: currentUrl,
      hint: 'Scan with your phone camera to open Heimdal directly.',
    },
    {
      id: 'apk',
      label: 'Android APK',
      url: HEIMDAL_RELEASES_URL,
      hint: 'Scan to open GitHub Releases and download the latest Heimdal APK.',
    },
  ];
}
