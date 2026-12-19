'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, Calendar, Clock, FileText, MapPin, Stethoscope } from 'lucide-react';
import type { PatientAppointmentItem } from '@hms/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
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
  const isQueueEligible =
    appointment.status === 'CONFIRMED' ||
    appointment.status === 'ARRIVED' ||
    appointment.status === 'IN_CONSULTATION';

  return (
    <Card className="transition-colors hover:border-slate-300">
      <CardContent className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-muted-foreground">
                {appointment.bookingReference}
              </span>
              <StatusBadge meta={statusMeta} />
              {appointment.queueNumber !== null && (
                <Badge variant="navy" className="tabular-nums">
                  Token #{appointment.queueNumber}
                </Badge>
              )}
            </div>
            <h3 className="mt-2.5 text-lg font-semibold text-navy">
              {appointment.doctor.fullName}
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-primary">
              <Stethoscope className="h-4 w-4 shrink-0" />
              <span>{appointment.doctor.specialization ?? 'General Consultation'}</span>
            </p>
          </div>

          <div className="text-right">
            <div className="text-base font-bold tabular-nums text-navy">
              {formatCurrencyFromPaise(appointment.consultationFeePaise)}
            </div>
            {appointment.payment && (
              <div className="mt-1 flex justify-end">
                <StatusBadge meta={getPaymentStatusMeta(appointment.payment.status)} />
              </div>
            )}
            {appointment.payment?.latestRefundStatus && (
              <div className="mt-1 flex justify-end">
                <Badge variant={getRefundStatusMeta(appointment.payment.latestRefundStatus).tone}>
                  {getRefundStatusMeta(appointment.payment.latestRefundStatus).label}
                  {appointment.payment.refundedAmountPaise
                    ? ` · ${formatCurrencyFromPaise(appointment.payment.refundedAmountPaise)}`
                    : ''}
                </Badge>
              </div>
            )}
          </div>
        </div>

        <Separator className="my-4" />

        <div className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-primary" />
            <span className="text-foreground">
              {formatAppointmentDate(appointment.scheduledStartUtc, appointment.doctor.timezone)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-primary" />
            <span>
              {formatAppointmentTimeRange(
                appointment.scheduledStartUtc,
                appointment.scheduledEndUtc,
                appointment.doctor.timezone,
              )}
            </span>
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              {appointment.doctor.clinicName}, {appointment.doctor.city}
            </span>
          </div>
        </div>

        {appointment.cancellationReason && (
          <Alert variant="destructive" className="mt-3 px-3.5 py-2.5 text-xs">
            <AlertDescription>
              Cancellation reason: {appointment.cancellationReason}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>

      <CardFooter className="flex flex-wrap justify-end gap-2 border-t border-border/80 bg-muted/25 px-5 py-3">
        <Button asChild variant="outline" size="sm">
          <Link href={`/patient/bookings/${appointment.id}`}>
            <FileText className="h-3.5 w-3.5" />
            <span>Details &amp; History</span>
          </Link>
        </Button>

        {isQueueEligible && (
          <Button asChild variant="secondary" size="sm" className="border border-teal-200 bg-accent text-navy hover:bg-accent/80">
            <Link href={`/patient/queue?appointmentId=${appointment.id}`}>
              <Activity className="h-3.5 w-3.5 text-primary" />
              <span>Live Queue Tracker</span>
            </Link>
          </Button>
        )}

        {canModify && onReschedule && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onReschedule(appointment)}
          >
            Reschedule
          </Button>
        )}

        {canModify && onCancel && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-red-200 text-destructive hover:bg-red-50 hover:text-destructive"
            onClick={() => onCancel(appointment)}
          >
            Cancel Appointment
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
