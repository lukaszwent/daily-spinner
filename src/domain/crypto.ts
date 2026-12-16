const PIN_REGEX = /^\d{4}$/;

export function isValidPinFormat(pin: string): boolean {
  return PIN_REGEX.test(pin);
}

export async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(pin);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPin(
  candidatePin: string,
  expectedHash: string,
): Promise<boolean> {
  if (!isValidPinFormat(candidatePin)) {
    return false;
  }
  const candidateHash = await hashPin(candidatePin);
  return candidateHash === expectedHash;
}
