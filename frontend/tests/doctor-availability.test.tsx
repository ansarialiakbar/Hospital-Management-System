import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DoctorAvailabilityPage from '../src/app/doctor/availability/page';

const { listRulesMock, getCalendarMonthMock, getDaySlotsMock } = vi.hoisted(() => ({
  listRulesMock: vi.fn(),
  getCalendarMonthMock: vi.fn(),
  getDaySlotsMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/doctor/availability',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: { id: 'u2', email: 'doc@hms.local', role: 'DOCTOR', isActive: true },
      patientProfile: null,
      doctorProfile: null,
    },
    isLoading: false,
    logout: vi.fn(),
  }),
  getDashboardPathForRole: () => '/doctor',
}));

vi.mock('@/services/availability.service', () => ({
  availabilityService: {
    listRules: listRulesMock,
    getCalendarMonth: getCalendarMonthMock,
    getDaySlots: getDaySlotsMock,
  },
}));

describe('Doctor Availability & Calendar UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders weekly rules, calendar day counts, and day slot inspector', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);

    listRulesMock.mockResolvedValue([
      {
        id: 'rule-1',
        doctorId: 'doc-1',
        scheduleType: 'WEEKLY_RECURRING',
        dayOfWeek: 1,
        specificDate: null,
        startTime: '09:00',
        endTime: '17:00',
        breakStartTime: '13:00',
        breakEndTime: '14:00',
        slotDurationMins: 15,
        maxAppointments: 20,
        effectiveFrom: null,
        effectiveUntil: null,
        reason: null,
        isActive: true,
      },
    ]);

    getCalendarMonthMock.mockResolvedValue({
      month,
      timezone: 'Asia/Kolkata',
      days: [
        {
          date: today,
          availableCount: 3,
          heldCount: 0,
          bookedCount: 1,
          blockedCount: 0,
          isBlockedOrHoliday: false,
          blockReason: null,
          hasExtraHours: false,
          hasWeeklySchedule: true,
        },
      ],
    });

    getDaySlotsMock.mockResolvedValue([
      {
        id: 'slot-1',
        doctorId: 'doc-1',
        availabilityId: 'rule-1',
        slotDate: today,
        startTimeUtc: `${today}T03:30:00.000Z`,
        endTimeUtc: `${today}T03:45:00.000Z`,
        status: 'AVAILABLE',
        heldUntil: null,
      },
      {
        id: 'slot-2',
        doctorId: 'doc-1',
        availabilityId: 'rule-1',
        slotDate: today,
        startTimeUtc: `${today}T03:45:00.000Z`,
        endTimeUtc: `${today}T04:00:00.000Z`,
        status: 'BOOKED',
        heldUntil: null,
      },
    ]);

    render(<DoctorAvailabilityPage />);

    expect(await screen.findByText(/Monday · 09:00–17:00/i)).toBeInTheDocument();
    expect(screen.getByText('3 open')).toBeInTheDocument();
    expect(screen.getByText('1 booked')).toBeInTheDocument();
    expect(await screen.findByText('AVAILABLE')).toBeInTheDocument();
    expect(screen.getByText('BOOKED')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Block' })).toHaveLength(1);
  });
});
