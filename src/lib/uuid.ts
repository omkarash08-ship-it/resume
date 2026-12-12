const DEVICE_ID_STORAGE_KEY = 'khatastock_device_id';
let fallbackDeviceId: string | null = null;

/**
 * Generates an RFC 4122 v4 UUID on the device.
 * Falls back to crypto.getRandomValues when crypto.randomUUID is unavailable
 * (e.g., non-HTTPS local network origins on older Android WebViews).
 */
export function generateUUID(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // Version 4 & variant 10xx bits per RFC 4122
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = globalThis.localStorage?.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) {
      return existing;
    }
    const created = generateUUID();
    globalThis.localStorage?.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    if (!fallbackDeviceId) {
      fallbackDeviceId = generateUUID();
    }
    return fallbackDeviceId;
  }
}

export function setDeviceIdForTest(deviceId: string): void {
  fallbackDeviceId = deviceId;
  try {
    globalThis.localStorage?.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
  } catch {
    // Ignore when localStorage is unavailable
  }
}
