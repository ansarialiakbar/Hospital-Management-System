import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDoctorServiceSchema,
  doctorQualificationInputSchema,
  doctorSpecializationsSyncSchema,
  updateDoctorProfileSetupSchema,
} from '@hms/shared';
import { NotFoundError } from '../../src/utils/errors';

const {
  mockFindByUserId,
  mockDeleteQualification,
  mockUpdateService,
  mockDeleteService,
  mockGetPublicDoctorBySlug,
  mockGetFullProfileByDoctorRecord,
} = vi.hoisted(() => ({
  mockFindByUserId: vi.fn(),
  mockDeleteQualification: vi.fn(),
  mockUpdateService: vi.fn(),
  mockDeleteService: vi.fn(),
  mockGetPublicDoctorBySlug: vi.fn(),
  mockGetFullProfileByDoctorRecord: vi.fn(),
}));

vi.mock('../../src/modules/doctors/doctors.repository', () => ({
  doctorsRepository: {
    findByUserId: mockFindByUserId,
    deleteQualification: mockDeleteQualification,
    updateService: mockUpdateService,
    deleteService: mockDeleteService,
    getPublicDoctorBySlug: mockGetPublicDoctorBySlug,
    getFullProfileByDoctorRecord: mockGetFullProfileByDoctorRecord,
  },
  mapDoctorToDto: vi.fn((d) => d),
}));

import { doctorsService } from '../../src/modules/doctors/doctors.service';

describe('Doctor Profile Schemas', () => {
  it('validates profilePhotoUrl protocol and transforms empty string to null', () => {
    const bad = updateDoctorProfileSetupSchema.safeParse({
      profilePhotoUrl: 'javascript:alert(1)',
    });
    expect(bad.success).toBe(false);

    const cleared = updateDoctorProfileSetupSchema.safeParse({ profilePhotoUrl: '' });
    expect(cleared.success).toBe(true);
    if (cleared.success) {
      expect(cleared.data.profilePhotoUrl).toBeNull();
    }

    const valid = updateDoctorProfileSetupSchema.safeParse({
      profilePhotoUrl: 'https://cdn.example.com/dr.jpg',
    });
    expect(valid.success).toBe(true);

    const validDataUrl = updateDoctorProfileSetupSchema.safeParse({
      profilePhotoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    });
    expect(validDataUrl.success).toBe(true);

    const rejectedSvg = updateDoctorProfileSetupSchema.safeParse({
      profilePhotoUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(rejectedSvg.success).toBe(false);
  });

  it('validates qualification, specialization sync, and service schemas', () => {
    expect(
      doctorQualificationInputSchema.safeParse({
        degree: 'MD Cardiology',
        institution: 'AIIMS Delhi',
        yearCompleted: 2016,
      }).success,
    ).toBe(true);

    expect(
      doctorSpecializationsSyncSchema.safeParse({
        primarySpecializationId: 'not-a-uuid',
      }).success,
    ).toBe(false);

    expect(
      createDoctorServiceSchema.safeParse({
        name: 'ECG Consultation',
        durationMins: 20,
        feePaise: 80000,
      }).success,
    ).toBe(true);
  });
});

describe('DoctorsService Ownership & Public Visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindByUserId.mockResolvedValue({ id: 'doc-1', user_id: 'user-1', timezone: 'Asia/Kolkata' });
  });

  it('throws NotFoundError when deleting a qualification not owned by doctor', async () => {
    mockDeleteQualification.mockResolvedValue(false);

    await expect(doctorsService.deleteQualification('user-1', 'qual-other')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('throws NotFoundError when updating or deleting a service not owned by doctor', async () => {
    mockUpdateService.mockResolvedValue(null);
    mockDeleteService.mockResolvedValue(false);

    await expect(
      doctorsService.updateService('user-1', 'svc-other', { isActive: false }),
    ).rejects.toThrow(NotFoundError);
    await expect(doctorsService.deleteService('user-1', 'svc-other')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('throws NotFoundError for unapproved or nonexistent public doctor slug', async () => {
    mockGetPublicDoctorBySlug.mockResolvedValue(null);

    await expect(doctorsService.getPublicDoctorBySlug('dr-pending-xyz')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('returns aggregated full profile for authenticated doctor', async () => {
    const fakeFull = { id: 'doc-1', fullName: 'Dr. Test', qualifications: [], specializations: [], services: [] };
    mockGetFullProfileByDoctorRecord.mockResolvedValue(fakeFull);

    const res = await doctorsService.getFullProfile('user-1');
    expect(res).toEqual(fakeFull);
    expect(mockFindByUserId).toHaveBeenCalledWith('user-1');
  });
});
