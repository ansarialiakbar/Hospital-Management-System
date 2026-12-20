import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DoctorQueueSnapshotDto, PatientQueueStatusDto } from '@hms/shared';
import { DoctorQueueConsoleClient } from '../src/components/queue/DoctorQueueConsoleClient';
import { PatientLiveQueueClient } from '../src/components/queue/PatientLiveQueueClient';

const {
  getDoctorTodayQueueMock,
  transitionAppointmentStatusMock,
  moveToNextPatientMock,
  updateDoctorQueueSettingsMock,
  getPatientAppointmentQueueMock,
  listPatientActiveQueuesMock,
  socketEmitMock,
  socketOnMock,
  socketDisconnectMock,
} = vi.hoisted(() => ({
  getDoctorTodayQueueMock: vi.fn(),
  transitionAppointmentStatusMock: vi.fn(),
  moveToNextPatientMock: vi.fn(),
  updateDoctorQueueSettingsMock: vi.fn(),
  getPatientAppointmentQueueMock: vi.fn(),
  listPatientActiveQueuesMock: vi.fn(),
  socketEmitMock: vi.fn(),
  socketOnMock: vi.fn(),
  socketDisconnectMock: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: { id: 'u1', role: 'DOCTOR', email: 'doc@hms.test' },
      doctorProfile: { timezone: 'Asia/Kolkata' },
    },
  }),
}));

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock('@/lib/socket', () => ({
  createRealtimeSocket: () => ({
    emit: socketEmitMock,
    on: socketOnMock,
    disconnect: socketDisconnectMock,
  }),
}));

vi.mock('@/services/queue.service', () => ({
  queueService: {
    getDoctorTodayQueue: getDoctorTodayQueueMock,
    transitionAppointmentStatus: transitionAppointmentStatusMock,
    moveToNextPatient: moveToNextPatientMock,
    updateDoctorQueueSettings: updateDoctorQueueSettingsMock,
    getPatientAppointmentQueue: getPatientAppointmentQueueMock,
    listPatientActiveQueues: listPatientActiveQueuesMock,
  },
}));

const sampleDoctorSnapshot: DoctorQueueSnapshotDto = {
  state: {
    doctorId: 'doc-1',
    queueDate: '2026-12-20',
    isPaused: false,
    pauseReason: null,
    estimatedConsultationMins: 15,
    delayMins: 0,
    currentServingToken: null,
    nowServingAppointmentId: null,
    updatedAt: '2026-12-20T04:00:00.000Z',
  },
  summary: {
    total: 1,
    waiting: 1,
    arrived: 0,
    inConsultation: 0,
    completed: 0,
    noShow: 0,
  },
  items: [
    {
      appointmentId: 'appt-1',
      bookingReference: 'HMS-20261220-Q001',
      queueNumber: 1,
      status: 'CONFIRMED',
      patientName: 'Rohan Das',
      patientPhone: '+919876543210',
      serviceName: 'Cardiology Consult',
      scheduledStartUtc: '2026-12-20T04:30:00.000Z',
      scheduledEndUtc: '2026-12-20T04:45:00.000Z',
      estimatedDurationMins: 15,
      checkedInAt: null,
      startedAt: null,
      completedAt: null,
      estimatedWaitMins: 0,
    },
  ],
  estimateDisclaimer:
    'Estimated wait time only — actual consultation timing may vary based on clinical needs and emergencies.',
};

describe('Queue Management & Live Tracker UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders doctor queue console, marks patient arrived, pauses queue, and calls next patient', async () => {
    getDoctorTodayQueueMock.mockResolvedValue(sampleDoctorSnapshot);
    transitionAppointmentStatusMock.mockResolvedValue({
      ...sampleDoctorSnapshot,
      summary: { ...sampleDoctorSnapshot.summary, waiting: 0, arrived: 1 },
      items: [{ ...sampleDoctorSnapshot.items[0]!, status: 'ARRIVED' }],
    });
    moveToNextPatientMock.mockResolvedValue({
      completedAppointmentId: null,
      nextAppointmentId: 'appt-1',
      snapshot: {
        ...sampleDoctorSnapshot,
        state: { ...sampleDoctorSnapshot.state, currentServingToken: 1, nowServingAppointmentId: 'appt-1' },
        summary: { ...sampleDoctorSnapshot.summary, waiting: 0, inConsultation: 1 },
        items: [{ ...sampleDoctorSnapshot.items[0]!, status: 'IN_CONSULTATION' }],
      },
    });
    updateDoctorQueueSettingsMock.mockResolvedValue({
      ...sampleDoctorSnapshot,
      state: { ...sampleDoctorSnapshot.state, isPaused: true, pauseReason: 'Temporary pause / emergency' },
    });

    render(<DoctorQueueConsoleClient />);

    expect(await screen.findByText('Rohan Das')).toBeInTheDocument();
    expect(screen.getByText('#1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mark Arrived' }));
    await waitFor(() =>
      expect(transitionAppointmentStatusMock).toHaveBeenCalledWith('appt-1', { status: 'ARRIVED' }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Move to Next Patient/i }));
    await waitFor(() => expect(moveToNextPatientMock).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /Pause Queue/i }));
    await waitFor(() =>
      expect(updateDoctorQueueSettingsMock).toHaveBeenCalledWith(
        expect.objectContaining({ isPaused: true }),
      ),
    );
    expect(await screen.findByText(/Queue Currently Paused/i)).toBeInTheDocument();
  });

  it('renders patient live token, patients ahead, wait estimate disclaimer, and subscribes via Socket.IO', async () => {
    const patientStatus: PatientQueueStatusDto = {
      appointmentId: 'appt-2',
      bookingReference: 'HMS-20261220-Q002',
      appointmentDate: '2026-12-20',
      status: 'CONFIRMED',
      queueNumber: 2,
      currentQueuePosition: 2,
      patientsAhead: 1,
      currentServingToken: 1,
      estimatedWaitMins: 18,
      estimatedConsultationMins: 15,
      delayMins: 5,
      isQueuePaused: false,
      pauseReason: null,
      estimateDisclaimer:
        'Estimated wait time only — actual consultation timing may vary based on clinical needs and emergencies.',
      scheduledStartUtc: '2026-12-20T05:00:00.000Z',
      scheduledEndUtc: '2026-12-20T05:15:00.000Z',
      doctor: {
        id: 'doc-1',
        fullName: 'Dr. Priya Verma',
        primarySpecialization: 'Cardiology',
        clinicName: 'Metro Care Clinic',
        clinicAddress: '55 Residency Rd',
        city: 'Bengaluru',
        timezone: 'Asia/Kolkata',
      },
      updatedAt: '2026-12-20T04:30:00.000Z',
    };

    getPatientAppointmentQueueMock.mockResolvedValue(patientStatus);

    render(<PatientLiveQueueClient appointmentId="appt-2" />);

    expect(await screen.findByTestId('token-number-appt-2')).toHaveTextContent('#2');
    expect(screen.getByTestId('patients-ahead-appt-2')).toHaveTextContent('1');
    expect(screen.getByTestId('estimated-wait-appt-2')).toHaveTextContent('~18 mins');
    expect(screen.getByText(/Estimated wait time only/i)).toBeInTheDocument();
    expect(screen.getByText(/running approximately 5 minutes behind schedule/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(socketEmitMock).toHaveBeenCalledWith('queue:subscribe', { appointmentId: 'appt-2' });
    });
  });
});
