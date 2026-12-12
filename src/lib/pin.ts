const PIN_STORAGE_KEY = 'khatastock_pin_hash_v1';
const PIN_SALT = 'khatastock-local-salt-v1';

export function isValidSixDigitPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

function hashPin(pin: string): string {
  const input = `${PIN_SALT}:${pin}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function hasConfiguredPin(): boolean {
  try {
    return Boolean(window.localStorage.getItem(PIN_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function setStoredPin(pin: string): void {
  if (!isValidSixDigitPin(pin)) {
    throw new Error('INVALID_SIX_DIGIT_PIN');
  }
  window.localStorage.setItem(PIN_STORAGE_KEY, hashPin(pin));
}

export function verifyStoredPin(pin: string): boolean {
  if (!isValidSixDigitPin(pin)) return false;
  try {
    const saved = window.localStorage.getItem(PIN_STORAGE_KEY);
    if (!saved) return false;
    return saved === hashPin(pin);
  } catch {
    return false;
  }
}

export function clearStoredPin(): void {
  try {
    window.localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
