import { describe, expect, it } from 'vitest';
import { publicDoctorsQuerySchema } from '@hms/shared';

describe('Public Doctor Search Query Schema', () => {
  it('accepts valid multi-criteria filters and sort options', () => {
    const parsed = publicDoctorsQuerySchema.safeParse({
      q: 'Sharma',
      specialization: 'cardiology',
      location: 'Bengaluru',
      minFeePaise: '30000',
      maxFeePaise: '100000',
      availability: 'next_7_days',
      sort: 'fee_asc',
      page: '1',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.minFeePaise).toBe(30000);
      expect(parsed.data.maxFeePaise).toBe(100000);
      expect(parsed.data.sort).toBe('fee_asc');
    }
  });

  it('rejects maxFeePaise lower than minFeePaise', () => {
    const parsed = publicDoctorsQuerySchema.safeParse({
      minFeePaise: 100000,
      maxFeePaise: 50000,
    });
    expect(parsed.success).toBe(false);
  });

  it('rejects invalid availableDate format and unknown sort mode', () => {
    expect(
      publicDoctorsQuerySchema.safeParse({ availableDate: '16-12-2026' }).success,
    ).toBe(false);
    expect(
      publicDoctorsQuerySchema.safeParse({ sort: 'random_sort' }).success,
    ).toBe(false);
  });
});
