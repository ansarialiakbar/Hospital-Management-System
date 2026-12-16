import crypto from 'node:crypto';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomAlphanumericSuffix(length: number): string {
  const bytes = crypto.randomBytes(length);
  let suffix = '';
  for (let i = 0; i < length; i++) {
    suffix += ALPHABET[(bytes[i] ?? 0) % ALPHABET.length];
  }
  return suffix;
}

export function generateBookingReference(dateStr: string): string {
  const compactDate = dateStr.replace(/-/g, '').slice(0, 8);
  return `HMS-${compactDate}-${randomAlphanumericSuffix(6)}`;
}

export function generateReceiptNumber(dateStr: string): string {
  const compactDate = dateStr.replace(/-/g, '').slice(0, 8);
  return `RCP-${compactDate}-${randomAlphanumericSuffix(6)}`;
}
