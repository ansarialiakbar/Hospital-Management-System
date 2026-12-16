import type {
  CreateDoctorServiceInput,
  DoctorAppointmentsQueryInput,
  DoctorCatalogData,
  DoctorDashboardOverview,
  DoctorFullProfile,
  DoctorQualificationInput,
  DoctorQualificationItem,
  DoctorServiceItem,
  DoctorSpecializationItem,
  DoctorSpecializationsSyncInput,
  PaginatedResponse,
  DoctorAppointmentItem,
  PublicDoctorDetail,
  PublicDoctorSummary,
  PublicDoctorsQueryInput,
  UpdateDoctorProfileSetupInput,
  UpdateDoctorServiceInput,
} from '@hms/shared';
import { NotFoundError } from '../../utils/errors';
import { doctorsRepository, type DoctorRecord } from './doctors.repository';

export class DoctorsService {
  private async requireDoctorByUserId(userId: string): Promise<DoctorRecord> {
    const doctor = await doctorsRepository.findByUserId(userId);
    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }
    return doctor;
  }

  async getDashboardOverview(userId: string): Promise<DoctorDashboardOverview> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.getDashboardOverview(doctor);
  }

  async getFullProfile(userId: string): Promise<DoctorFullProfile> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.getFullProfileByDoctorRecord(doctor);
  }

  async updateCoreProfile(
    userId: string,
    input: UpdateDoctorProfileSetupInput,
  ): Promise<DoctorFullProfile> {
    const updated = await doctorsRepository.updateByUserId(userId, input);
    return doctorsRepository.getFullProfileByDoctorRecord(updated);
  }

  async getCatalog(): Promise<DoctorCatalogData> {
    return doctorsRepository.getCatalogData();
  }

  async syncSpecializations(
    userId: string,
    input: DoctorSpecializationsSyncInput,
  ): Promise<DoctorSpecializationItem[]> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.syncSpecializations(
      doctor.id,
      input.primarySpecializationId,
      input.secondarySpecializationIds,
    );
  }

  async addQualification(
    userId: string,
    input: DoctorQualificationInput,
  ): Promise<DoctorQualificationItem> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.addQualification(doctor.id, input);
  }

  async deleteQualification(userId: string, qualificationId: string): Promise<void> {
    const doctor = await this.requireDoctorByUserId(userId);
    const removed = await doctorsRepository.deleteQualification(doctor.id, qualificationId);
    if (!removed) {
      throw new NotFoundError('Qualification entry not found');
    }
  }

  async createService(
    userId: string,
    input: CreateDoctorServiceInput,
  ): Promise<DoctorServiceItem> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.createService(doctor.id, input);
  }

  async updateService(
    userId: string,
    serviceId: string,
    input: UpdateDoctorServiceInput,
  ): Promise<DoctorServiceItem> {
    const doctor = await this.requireDoctorByUserId(userId);
    const updated = await doctorsRepository.updateService(doctor.id, serviceId, input);
    if (!updated) {
      throw new NotFoundError('Doctor service not found');
    }
    return updated;
  }

  async deleteService(userId: string, serviceId: string): Promise<void> {
    const doctor = await this.requireDoctorByUserId(userId);
    const removed = await doctorsRepository.deleteService(doctor.id, serviceId);
    if (!removed) {
      throw new NotFoundError('Doctor service not found');
    }
  }

  async listAppointments(
    userId: string,
    query: DoctorAppointmentsQueryInput,
  ): Promise<PaginatedResponse<DoctorAppointmentItem>> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.listDoctorAppointments(doctor.id, doctor.timezone, query);
  }

  async listPublicLocations(): Promise<Array<{ city: string; state: string }>> {
    return doctorsRepository.listPublicLocations();
  }

  async listPublicDoctors(
    query: PublicDoctorsQueryInput,
  ): Promise<PaginatedResponse<PublicDoctorSummary>> {
    return doctorsRepository.listPublicDoctors(query);
  }

  async getPublicDoctorBySlug(slug: string): Promise<PublicDoctorDetail> {
    const doctor = await doctorsRepository.getPublicDoctorBySlug(slug);
    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }
    return doctor;
  }
}

export const doctorsService = new DoctorsService();
