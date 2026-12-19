'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, MapPin, Stethoscope } from 'lucide-react';
import type { PatientAppointmentItem } from '@hms/shared';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getPaymentStatusMeta,
  getRefundStatusMeta,
} from '@/lib/format';

interface AppointmentCardProps {
  appointment: PatientAppointmentItem;
  onCancel?: (appointment: PatientAppointmentItem) => void;
  onReschedule?: (appointment: PatientAppointmentItem) => void;
}

export function AppointmentCard({ appointment, onCancel, onReschedule }: AppointmentCardProps) {
  const statusMeta = getAppointmentStatusMeta(appointment.status);
  const [isFuture, setIsFuture] = useState(false);

  useEffect(() => {
    setIsFuture(new Date(appointment.scheduledStartUtc).getTime() > Date.now());
  }, [appointment.scheduledStartUtc]);

  const canModify =
    (appointment.status === 'CONFIRMED' || appointment.status === 'PENDING_PAYMENT') && isFuture;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-500">
              {appointment.bookingReference}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
              {statusMeta.label}
            </span>
            {appointment.queueNumber !== null && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                Token #{appointment.queueNumber}
              </span>
            )}
          </div>
          <h3 className="mt-2 text-lg font-semibold text-slate-900">
            {appointment.doctor.fullName}
          </h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-teal-700">
            <Stethoscope className="h-4 w-4" />
            <span>{appointment.doctor.specialization ?? 'General Consultation'}</span>
          </p>
        </div>

        <div className="text-right">
          <div className="text-base font-bold text-slate-900">
            {formatCurrencyFromPaise(appointment.consultationFeePaise)}
          </div>
          {appointment.payment && (
            <div className="text-xs text-slate-500">
              Payment: {getPaymentStatusMeta(appointment.payment.status).label}
            </div>
          )}
          {appointment.payment?.latestRefundStatus && (
            <div className="mt-1 flex justify-end">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getRefundStatusMeta(appointment.payment.latestRefundStatus).badgeClass}`}
              >
                {getRefundStatusMeta(appointment.payment.latestRefundStatus).label}
                {appointment.payment.refundedAmountPaise
                  ? ` · ${formatCurrencyFromPaise(appointment.payment.refundedAmountPaise)}`
                  : ''}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-sm text-slate-600 sm:grid-cols-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
          <span>{formatAppointmentDate(appointment.scheduledStartUtc, appointment.doctor.timezone)}</span>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-slate-400" />
          <span>
            {formatAppointmentTimeRange(
              appointment.scheduledStartUtc,
              appointment.scheduledEndUtc,
              appointment.doctor.timezone,
            )}
          </span>
        </div>
        <div className="flex items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <span>
            {appointment.doctor.clinicName}, {appointment.doctor.city}
          </span>
        </div>
      </div>

      {appointment.cancellationReason && (
        <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          Cancellation reason: {appointment.cancellationReason}
        </div>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        <Link
          href={`/patient/bookings/${appointment.id}`}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Details &amp; History
        </Link>
        {(appointment.status === 'CONFIRMED' ||
          appointment.status === 'ARRIVED' ||
          appointment.status === 'IN_CONSULTATION') && (
          <Link
            href={`/patient/queue?appointmentId=${appointment.id}`}
            className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100"
          >
            Live Queue Tracker
          </Link>
        )}
        {canModify && onReschedule && (
          <button
            type="button"
            onClick={() => onReschedule(appointment)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Reschedule
          </button>
        )}
        {canModify && onCancel && (
          <button
            type="button"
            onClick={() => onCancel(appointment)}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            Cancel Appointment
          </button>
        )}
      </div>
    </div>
  );
}
