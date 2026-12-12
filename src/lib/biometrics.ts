const BIOMETRIC_CRED_KEY = 'khatastock_biometric_cred_v1';

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function isSecureBiometricContext(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.isSecureContext) &&
    typeof PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export async function checkPlatformBiometricAvailable(): Promise<boolean> {
  if (!isSecureBiometricContext()) return false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function hasConfiguredBiometric(): boolean {
  try {
    return Boolean(window.localStorage.getItem(BIOMETRIC_CRED_KEY));
  } catch {
    return false;
  }
}

export function clearBiometricCredential(): void {
  try {
    window.localStorage.removeItem(BIOMETRIC_CRED_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function registerBiometricCredential(shopLabel = 'KhataStock'): Promise<void> {
  if (!isSecureBiometricContext()) {
    throw new Error('BIOMETRIC_INSECURE_CONTEXT');
  }

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: {
        name: shopLabel.trim() || 'KhataStock',
        id: window.location.hostname,
      },
      user: {
        id: randomBytes(16),
        name: 'shopkeeper@khatastock.local',
        displayName: shopLabel.trim() || 'Shopkeeper',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('BIOMETRIC_REGISTRATION_FAILED');
  }

  window.localStorage.setItem(BIOMETRIC_CRED_KEY, bufferToBase64Url(credential.rawId));
}

export async function authenticateBiometricCredential(): Promise<boolean> {
  if (!isSecureBiometricContext()) {
    throw new Error('BIOMETRIC_INSECURE_CONTEXT');
  }

  const savedId = window.localStorage.getItem(BIOMETRIC_CRED_KEY);
  if (!savedId) {
    throw new Error('BIOMETRIC_NOT_CONFIGURED');
  }

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: base64UrlToUint8Array(savedId),
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  });

  return Boolean(assertion);
}
