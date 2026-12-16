import type {
  BookingDetailResponse,
  BookingReservationResponse,
  ReserveBookingInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const bookingService = {
  reserve(input: ReserveBookingInput) {
    return apiFetch<BookingReservationResponse>('/appointments/reserve', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  getDetail(appointmentId: string) {
    return apiFetch<BookingDetailResponse>(`/appointments/${appointmentId}`);
  },
  release(appointmentId: string) {
    return apiFetch<{ released: true }>(`/appointments/${appointmentId}/release`, {
      method: 'POST',
    });
  },
};
