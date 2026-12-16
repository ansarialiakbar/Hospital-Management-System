import crypto from 'node:crypto';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateBookingReference(dateStr: string): string {
  const compactDate = dateStr.replace(/-/g, '').slice(0, 8);
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += ALPHABET[(bytes[i] ?? 0) % ALPHABET.length];
  }
  return `HMS-${compactDate}-${suffix}`;
}
