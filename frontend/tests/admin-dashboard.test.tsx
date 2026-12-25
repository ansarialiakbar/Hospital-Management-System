import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPortalPage from '../src/app/admin/page';

const {
  getDashboardMock,
  listDoctorsMock,
  decideDoctorApprovalMock,
  listPatientsMock,
  listSpecializationsMock,
  listServicesMock,
  listClinicsMock,
  listAppointmentsMock,
  listIssuesMock,
  updateIssueMock,
  getContactSettingsMock,
  updateContactSettingsMock,
} = vi.hoisted(() => ({
  getDashboardMock: vi.fn(),
  listDoctorsMock: vi.fn(),
  decideDoctorApprovalMock: vi.fn(),
  listPatientsMock: vi.fn(),
  listSpecializationsMock: vi.fn(),
  listServicesMock: vi.fn(),
  listClinicsMock: vi.fn(),
  listAppointmentsMock: vi.fn(),
  listIssuesMock: vi.fn(),
  updateIssueMock: vi.fn(),
  getContactSettingsMock: vi.fn(),
  updateContactSettingsMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin',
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

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: { id: 'adm-1', email: 'admin@hms.local', role: 'ADMIN', isActive: true },
      patientProfile: null,
      doctorProfile: null,
    },
    isLoading: false,
    logout: vi.fn(),
  }),
  getDashboardPathForRole: () => '/admin',
}));

vi.mock('@/services/admin.service', () => ({
  adminService: {
    getDashboard: getDashboardMock,
    listDoctors: listDoctorsMock,
    decideDoctorApproval: decideDoctorApprovalMock,
    listPatients: listPatientsMock,
    listSpecializations: listSpecializationsMock,
    listServices: listServicesMock,
    listClinics: listClinicsMock,
    listAppointments: listAppointmentsMock,
    listIssues: listIssuesMock,
    updateIssue: updateIssueMock,
    getContactSettings: getContactSettingsMock,
    updateContactSettings: updateContactSettingsMock,
  },
}));

describe('Admin Dashboard UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getDashboardMock.mockResolvedValue({
      stats: {
        totalPatients: 14,
        activePatients: 13,
        totalDoctors: 5,
        approvedDoctors: 4,
        pendingDoctors: 1,
        totalClinics: 3,
        totalSpecializations: 8,
        totalServices: 10,
        totalAppointments: 25,
        todayAppointments: 6,
        confirmedAppointments: 11,
        cancelledAppointments: 2,
        totalRevenuePaise: 1250000,
        refundedTotalPaise: 50000,
        pendingRefundsCount: 0,
        openIssuesCount: 1,
      },
      pendingDoctorApprovals: [
        {
          id: 'doc-pending-1',
          userId: 'u-doc-1',
          slug: 'dr-ravi-patel',
          fullName: 'Dr. Ravi Patel',
          email: 'ravi@hms.local',
          phone: '+919999999999',
          userIsActive: true,
          primarySpecialization: 'Dermatology',
          totalAppointments: 0,
          profilePhotoUrl: null,
          registrationNumber: 'MCI-998877',
          bio: null,
          expertise: [],
          experienceYears: 6,
          consultationFeePaise: 60000,
          consultationDurationMins: 15,
          languagesSpoken: ['English'],
          clinicName: 'Skin Care Clinic',
          clinicAddress: '10 Residency Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: null,
          timezone: 'Asia/Kolkata',
          approvalStatus: 'PENDING',
          approvedAt: null,
          rejectionReason: null,
          isAcceptingBookings: true,
        },
      ],
      recentIssues: [
        {
          id: 'issue-1',
          reportedByUserId: 'u-pat-1',
          reporterName: 'Rahul Kumar',
          reporterEmail: 'rahul@gmail.com',
          reporterRole: 'PATIENT',
          appointmentId: null,
          bookingReference: null,
          category: 'BILLING',
          subject: 'Invoice correction needed',
          description: 'Need GST address updated',
          status: 'OPEN',
          resolutionNotes: null,
          resolvedByName: null,
          resolvedAt: null,
          createdAt: new Date().toISOString(),
        },
      ],
      recentAuditLogs: [],
    });

    listDoctorsMock.mockResolvedValue([
      {
        id: 'doc-pending-1',
        userId: 'u-doc-1',
        slug: 'dr-ravi-patel',
        fullName: 'Dr. Ravi Patel',
        email: 'ravi@hms.local',
        phone: '+919999999999',
        userIsActive: true,
        primarySpecialization: 'Dermatology',
        totalAppointments: 0,
        profilePhotoUrl: null,
        registrationNumber: 'MCI-998877',
        bio: null,
        expertise: [],
        experienceYears: 6,
        consultationFeePaise: 60000,
        consultationDurationMins: 15,
        languagesSpoken: ['English'],
        clinicName: 'Skin Care Clinic',
        clinicAddress: '10 Residency Rd',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: null,
        timezone: 'Asia/Kolkata',
        approvalStatus: 'PENDING',
        approvedAt: null,
        rejectionReason: null,
        isAcceptingBookings: true,
      },
    ]);

    decideDoctorApprovalMock.mockResolvedValue({});
    getContactSettingsMock.mockResolvedValue({
      phone: '+91 98765 00001',
      whatsapp: '+91 98765 00002',
      email: 'support@hms.local',
      address: null,
    });
    updateContactSettingsMock.mockResolvedValue({
      phone: '+91 98765 12345',
      whatsapp: '+91 98765 67890',
      email: 'care@hms.local',
      address: '22 Health Ave',
    });
  });

  it('renders platform statistics and allows approving a pending doctor', async () => {
    render(<AdminPortalPage />);

    expect(await screen.findByText('13 / 14 active')).toBeInTheDocument();
    expect(screen.getByText('Appointment Distribution')).toBeInTheDocument();
    expect(screen.getByText('Platform Health & Net Revenue')).toBeInTheDocument();
    expect(screen.getByText('Dr. Ravi Patel')).toBeInTheDocument();
    expect(screen.getByText('Invoice correction needed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Doctors & Patients' }));
    expect(await screen.findByText('MCI-998877')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(decideDoctorApprovalMock).toHaveBeenCalledWith('doc-pending-1', {
        status: 'APPROVED',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('Deactivate Doctor Account?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('loads and updates footer phone, whatsapp, email, and address in Contact & Footer tab', async () => {
    render(<AdminPortalPage />);

    await screen.findByText('13 / 14 active');
    fireEvent.click(screen.getByRole('button', { name: 'Contact & Footer' }));

    const phoneInput = (await screen.findByLabelText('Support Phone Number')) as HTMLInputElement;
    const whatsappInput = screen.getByLabelText('WhatsApp Number') as HTMLInputElement;
    const emailInput = screen.getByLabelText('Support Email') as HTMLInputElement;
    const addressInput = screen.getByLabelText('Office / Helpdesk Address (Optional)') as HTMLTextAreaElement;

    expect(phoneInput.value).toBe('+91 98765 00001');
    expect(whatsappInput.value).toBe('+91 98765 00002');
    expect(emailInput.value).toBe('support@hms.local');

    fireEvent.change(phoneInput, { target: { value: '+91 98765 12345' } });
    fireEvent.change(whatsappInput, { target: { value: '+91 98765 67890' } });
    fireEvent.change(emailInput, { target: { value: 'care@hms.local' } });
    fireEvent.change(addressInput, { target: { value: '22 Health Ave' } });

    fireEvent.click(screen.getByRole('button', { name: /save contact settings/i }));

    await waitFor(() => {
      expect(updateContactSettingsMock).toHaveBeenCalledWith({
        phone: '+91 98765 12345',
        whatsapp: '+91 98765 67890',
        email: 'care@hms.local',
        address: '22 Health Ave',
      });
    });
  });
});
