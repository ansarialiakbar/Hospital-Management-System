import type { Knex } from 'knex';
import type {
  DoctorApprovalStatus,
  DoctorProfile,
  UpdateDoctorProfileSetupInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { NotFoundError } from '../../utils/errors';

export interface DoctorRecord {
  id: string;
  user_id: string;
  slug: string;
  full_name: string;
  profile_photo_url: string | null;
  registration_number: string;
  bio: string | null;
  expertise: string[];
  experience_years: number;
  consultation_fee_paise: number;
  consultation_duration_mins: number;
  languages_spoken: string[];
  clinic_name: string;
  clinic_address: string;
  city: string;
  state: string;
  postal_code: string | null;
  timezone: string;
  approval_status: DoctorApprovalStatus;
  approved_by: string | null;
  approved_at: Date | null;
  rejection_reason: string | null;
  is_accepting_bookings: boolean;
}

export function mapDoctorToDto(row: DoctorRecord): DoctorProfile {
  return {
    id: row.id,
    userId: row.user_id,
    slug: row.slug,
    fullName: row.full_name,
    profilePhotoUrl: row.profile_photo_url,
    registrationNumber: row.registration_number,
    bio: row.bio,
    expertise: row.expertise ?? [],
    experienceYears: row.experience_years,
    consultationFeePaise: row.consultation_fee_paise,
    consultationDurationMins: row.consultation_duration_mins,
    languagesSpoken: row.languages_spoken ?? ['English'],
    clinicName: row.clinic_name,
    clinicAddress: row.clinic_address,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    timezone: row.timezone,
    approvalStatus: row.approval_status,
    approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
    rejectionReason: row.rejection_reason,
    isAcceptingBookings: row.is_accepting_bookings,
  };
}

export class DoctorsRepository {
  async create(
    input: {
      userId: string;
      slug: string;
      fullName: string;
      registrationNumber: string;
      clinicName: string;
      clinicAddress: string;
      city: string;
      state: string;
      postalCode: string | null;
      consultationFeePaise: number;
      consultationDurationMins: number;
      experienceYears: number;
      bio: string | null;
      languagesSpoken: string[];
      timezone: string;
    },
    trx: Knex | Knex.Transaction = db,
  ): Promise<DoctorRecord> {
    const [created] = await trx<DoctorRecord>('doctors')
      .insert({
        user_id: input.userId,
        slug: input.slug,
        full_name: input.fullName,
        registration_number: input.registrationNumber,
        clinic_name: input.clinicName,
        clinic_address: input.clinicAddress,
        city: input.city,
        state: input.state,
        postal_code: input.postalCode,
        consultation_fee_paise: input.consultationFeePaise,
        consultation_duration_mins: input.consultationDurationMins,
        experience_years: input.experienceYears,
        bio: input.bio,
        languages_spoken: input.languagesSpoken,
        timezone: input.timezone,
        approval_status: 'PENDING',
      })
      .returning('*');

    if (!created) {
      throw new Error('Failed to create doctor profile');
    }
    return created;
  }

  async findByUserId(
    userId: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<DoctorRecord | undefined> {
    return trx<DoctorRecord>('doctors').where({ user_id: userId }).first();
  }

  async findById(id: string, trx: Knex | Knex.Transaction = db): Promise<DoctorRecord | undefined> {
    return trx<DoctorRecord>('doctors').where({ id }).first();
  }

  async findByRegistrationNumber(
    registrationNumber: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<DoctorRecord | undefined> {
    return trx<DoctorRecord>('doctors').where({ registration_number: registrationNumber }).first();
  }

  async updateByUserId(
    userId: string,
    input: UpdateDoctorProfileSetupInput,
  ): Promise<DoctorRecord> {
    const updates: Record<string, unknown> = {};
    if (input.fullName !== undefined) updates.full_name = input.fullName;
    if (input.profilePhotoUrl !== undefined) updates.profile_photo_url = input.profilePhotoUrl;
    if (input.bio !== undefined) updates.bio = input.bio;
    if (input.expertise !== undefined) updates.expertise = input.expertise;
    if (input.experienceYears !== undefined) updates.experience_years = input.experienceYears;
    if (input.consultationFeePaise !== undefined) {
      updates.consultation_fee_paise = input.consultationFeePaise;
    }
    if (input.consultationDurationMins !== undefined) {
      updates.consultation_duration_mins = input.consultationDurationMins;
    }
    if (input.languagesSpoken !== undefined) updates.languages_spoken = input.languagesSpoken;
    if (input.clinicName !== undefined) updates.clinic_name = input.clinicName;
    if (input.clinicAddress !== undefined) updates.clinic_address = input.clinicAddress;
    if (input.city !== undefined) updates.city = input.city;
    if (input.state !== undefined) updates.state = input.state;
    if (input.postalCode !== undefined) updates.postal_code = input.postalCode;
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.isAcceptingBookings !== undefined) {
      updates.is_accepting_bookings = input.isAcceptingBookings;
    }

    if (Object.keys(updates).length === 0) {
      const existing = await this.findByUserId(userId);
      if (!existing) throw new NotFoundError('Doctor profile not found');
      return existing;
    }

    const [updated] = await db<DoctorRecord>('doctors')
      .where({ user_id: userId })
      .update(updates)
      .returning('*');

    if (!updated) {
      throw new NotFoundError('Doctor profile not found');
    }
    return updated;
  }
}

export const doctorsRepository = new DoctorsRepository();
