import { logger } from '../../config/logger';
import { dispatchNotificationJob } from './notifications.queue';
import {
  notificationsRepository,
  type AppointmentNotificationContext,
} from './notifications.repository';

function formatInClinicTimezone(date: Date, timeZone: string): { dateLabel: string; timeLabel: string } {
  const dateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date);

  const timeLabel = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  }).format(date);

  return { dateLabel, timeLabel };
}

function formatInrFromPaise(amountPaise: number): string {
  return `INR ${(amountPaise / 100).toFixed(2)}`;
}

async function dispatchIdsSafely(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  await Promise.allSettled(notificationIds.map((id) => dispatchNotificationJob(id)));
}

export class NotificationsService {
  private buildAppointmentWhenLabel(ctx: AppointmentNotificationContext): string {
    const start = formatInClinicTimezone(ctx.scheduledStartUtc, ctx.timezone);
    const end = formatInClinicTimezone(ctx.scheduledEndUtc, ctx.timezone);
    return `${start.dateLabel}, ${start.timeLabel} - ${end.timeLabel} (${ctx.timezone})`;
  }

  private buildClinicAddressLabel(ctx: AppointmentNotificationContext): string {
    return `${ctx.clinicName}, ${ctx.clinicAddress}, ${ctx.city}, ${ctx.state}`;
  }

  async notifyAppointmentConfirmed(appointmentId: string): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const whenLabel = this.buildAppointmentWhenLabel(ctx);
      const clinicLabel = this.buildClinicAddressLabel(ctx);
      const feeLabel = formatInrFromPaise(ctx.paymentAmountPaise ?? ctx.consultationFeePaise);
      const queuedIds: string[] = [];

      const confirmIds = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.patientUserId,
        email: ctx.patientEmail,
        phone: ctx.patientPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'APPOINTMENT_CONFIRMED',
        subject: `Appointment Confirmed (${ctx.bookingReference}) · ${ctx.doctorName}`,
        body: [
          `Hello ${ctx.patientName},`,
          `Your appointment (${ctx.bookingReference}) with ${ctx.doctorName} is confirmed.`,
          `Date & Time: ${whenLabel}`,
          `Clinic: ${clinicLabel}`,
          ctx.serviceName ? `Consultation: ${ctx.serviceName}` : null,
          `Amount Paid: ${feeLabel}${ctx.receiptNumber ? ` (Receipt: ${ctx.receiptNumber})` : ''}`,
        ]
          .filter(Boolean)
          .join('\n'),
        shortText: `HMS Confirmed: Ref ${ctx.bookingReference} with ${ctx.doctorName} on ${whenLabel} at ${ctx.clinicName}. Paid ${feeLabel}.`,
        payload: {
          bookingReference: ctx.bookingReference,
          doctorName: ctx.doctorName,
          clinicAddress: clinicLabel,
          scheduledStartUtc: ctx.scheduledStartUtc.toISOString(),
          receiptNumber: ctx.receiptNumber,
          amountPaise: ctx.paymentAmountPaise ?? ctx.consultationFeePaise,
        },
        dedupeByEventAndAppointment: true,
      });
      queuedIds.push(...confirmIds);

      if (ctx.receiptNumber && ctx.razorpayPaymentId) {
        const receiptIds = await notificationsRepository.enqueueMultiChannelNotifications({
          userId: ctx.patientUserId,
          email: ctx.patientEmail,
          phone: null,
          appointmentId: ctx.appointmentId,
          eventType: 'PAYMENT_RECEIPT',
          subject: `Payment Receipt ${ctx.receiptNumber} · ${ctx.bookingReference}`,
          body: [
            `Payment Receipt: ${ctx.receiptNumber}`,
            `Booking Reference: ${ctx.bookingReference}`,
            `Amount Paid: ${feeLabel}`,
            `Payment ID: ${ctx.razorpayPaymentId}`,
            `Order ID: ${ctx.razorpayOrderId ?? 'N/A'}`,
            `Doctor: ${ctx.doctorName} (${clinicLabel})`,
            `Appointment: ${whenLabel}`,
          ].join('\n'),
          payload: {
            receiptNumber: ctx.receiptNumber,
            razorpayPaymentId: ctx.razorpayPaymentId,
            razorpayOrderId: ctx.razorpayOrderId,
            amountPaise: ctx.paymentAmountPaise ?? ctx.consultationFeePaise,
          },
          dedupeByEventAndAppointment: true,
        });
        queuedIds.push(...receiptIds);
      }

      const doctorIds = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.doctorUserId,
        email: ctx.doctorEmail,
        phone: ctx.doctorPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'DOCTOR_NEW_APPOINTMENT',
        subject: `New Confirmed Appointment (${ctx.bookingReference}) · ${ctx.patientName}`,
        body: [
          `Hello ${ctx.doctorName},`,
          `New appointment confirmed with patient ${ctx.patientName} (${ctx.bookingReference}).`,
          `Date & Time: ${whenLabel}`,
          ctx.serviceName ? `Service: ${ctx.serviceName}` : null,
          `Fee: ${feeLabel}`,
        ]
          .filter(Boolean)
          .join('\n'),
        shortText: `HMS New Booking: ${ctx.patientName} (${ctx.bookingReference}) on ${whenLabel}.`,
        payload: {
          bookingReference: ctx.bookingReference,
          patientName: ctx.patientName,
          scheduledStartUtc: ctx.scheduledStartUtc.toISOString(),
        },
        dedupeByEventAndAppointment: true,
      });
      queuedIds.push(...doctorIds);

      await dispatchIdsSafely(queuedIds);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching appointment confirmation notifications',
      );
    }
  }

  async notifyDoctorAppointmentCancelled(
    appointmentId: string,
    cancellationReason: string,
  ): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const whenLabel = this.buildAppointmentWhenLabel(ctx);
      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.doctorUserId,
        email: ctx.doctorEmail,
        phone: ctx.doctorPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'DOCTOR_APPOINTMENT_CANCELLED',
        subject: `Appointment Cancelled (${ctx.bookingReference}) · ${ctx.patientName}`,
        body: [
          `Hello ${ctx.doctorName},`,
          `Appointment ${ctx.bookingReference} for ${ctx.patientName} (${whenLabel}) was cancelled.`,
          `Reason: ${cancellationReason}`,
        ].join('\n'),
        shortText: `HMS Cancelled: ${ctx.bookingReference} (${ctx.patientName}) on ${whenLabel}.`,
        payload: {
          bookingReference: ctx.bookingReference,
          patientName: ctx.patientName,
          reason: cancellationReason,
        },
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching doctor cancellation notification',
      );
    }
  }

  async notifyDoctorAppointmentRescheduled(
    appointmentId: string,
    previousStartUtc: Date,
    newStartUtc: Date,
  ): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const prevFmt = formatInClinicTimezone(previousStartUtc, ctx.timezone);
      const nextFmt = formatInClinicTimezone(newStartUtc, ctx.timezone);

      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.doctorUserId,
        email: ctx.doctorEmail,
        phone: ctx.doctorPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'DOCTOR_APPOINTMENT_RESCHEDULED',
        subject: `Appointment Rescheduled (${ctx.bookingReference}) · ${ctx.patientName}`,
        body: [
          `Hello ${ctx.doctorName},`,
          `Appointment ${ctx.bookingReference} for ${ctx.patientName} was rescheduled.`,
          `Previous: ${prevFmt.dateLabel}, ${prevFmt.timeLabel} (${ctx.timezone})`,
          `New Time: ${nextFmt.dateLabel}, ${nextFmt.timeLabel} (${ctx.timezone})`,
        ].join('\n'),
        shortText: `HMS Rescheduled: ${ctx.bookingReference} moved to ${nextFmt.dateLabel}, ${nextFmt.timeLabel}.`,
        payload: {
          bookingReference: ctx.bookingReference,
          patientName: ctx.patientName,
          previousStartUtc: previousStartUtc.toISOString(),
          newStartUtc: newStartUtc.toISOString(),
        },
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching doctor reschedule notification',
      );
    }
  }

  async notifyAppointmentDelay(
    appointmentId: string,
    delayMins: number,
    reason?: string,
  ): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const whenLabel = this.buildAppointmentWhenLabel(ctx);
      const clinicLabel = this.buildClinicAddressLabel(ctx);

      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.patientUserId,
        email: ctx.patientEmail,
        phone: ctx.patientPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'APPOINTMENT_DELAYED',
        subject: `Schedule Delay Update (${ctx.bookingReference}) · ${ctx.doctorName}`,
        body: [
          `Hello ${ctx.patientName},`,
          `Your appointment (${ctx.bookingReference}) with ${ctx.doctorName} originally scheduled for ${whenLabel} is running approximately ${delayMins} minutes behind schedule.`,
          reason ? `Note: ${reason}` : null,
          `Clinic: ${clinicLabel}`,
        ]
          .filter(Boolean)
          .join('\n'),
        shortText: `HMS Delay Alert: Ref ${ctx.bookingReference} with ${ctx.doctorName} delayed by ~${delayMins} mins.`,
        payload: {
          bookingReference: ctx.bookingReference,
          delayMins,
          reason: reason ?? null,
        },
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching appointment delay notification',
      );
    }
  }

  async notifyTurnApproaching(
    appointmentId: string,
    patientsAhead: number,
    estimatedWaitMins: number | null,
  ): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const clinicLabel = this.buildClinicAddressLabel(ctx);
      const waitLabel =
        estimatedWaitMins !== null ? `Estimated wait: ~${estimatedWaitMins} mins.` : '';
      const positionText =
        patientsAhead === 0
          ? 'You are next in line for consultation.'
          : `Only ${patientsAhead} patient(s) are ahead of you.`;

      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.patientUserId,
        email: ctx.patientEmail,
        phone: ctx.patientPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'TURN_APPROACHING',
        subject: `Your Turn Is Approaching (${ctx.bookingReference}) · ${ctx.doctorName}`,
        body: [
          `Hello ${ctx.patientName},`,
          `Your consultation with ${ctx.doctorName} (${ctx.bookingReference}) is approaching soon.`,
          `${positionText} ${waitLabel}`.trim(),
          `Please ensure you are ready at ${clinicLabel}.`,
        ].join('\n'),
        shortText: `HMS Queue Alert: Ref ${ctx.bookingReference} — ${positionText} ${waitLabel}`.trim(),
        payload: {
          bookingReference: ctx.bookingReference,
          patientsAhead,
          estimatedWaitMins,
        },
        dedupeByEventAndAppointment: true,
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching turn approaching notification',
      );
    }
  }

  async notifyPatientDoctorCancelled(
    appointmentId: string,
    cancellationReason: string,
    refundAmountPaise: number,
  ): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const whenLabel = this.buildAppointmentWhenLabel(ctx);
      const clinicLabel = this.buildClinicAddressLabel(ctx);
      const refundNote =
        refundAmountPaise > 0
          ? `A full refund of ${formatInrFromPaise(refundAmountPaise)} has been initiated to your original payment method.`
          : 'No payment charge applies.';

      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.patientUserId,
        email: ctx.patientEmail,
        phone: ctx.patientPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'APPOINTMENT_CANCELLED',
        subject: `Appointment Cancelled by Clinic (${ctx.bookingReference}) · ${ctx.doctorName}`,
        body: [
          `Hello ${ctx.patientName},`,
          `Your appointment (${ctx.bookingReference}) with ${ctx.doctorName} on ${whenLabel} at ${clinicLabel} has been cancelled by the clinic.`,
          `Reason: ${cancellationReason}`,
          refundNote,
        ].join('\n'),
        shortText: `HMS Update: ${ctx.bookingReference} with ${ctx.doctorName} on ${whenLabel} was cancelled. ${refundNote}`,
        payload: {
          bookingReference: ctx.bookingReference,
          cancelledBy: 'DOCTOR',
          reason: cancellationReason,
          refundAmountPaise,
        },
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching patient notification for doctor cancellation',
      );
    }
  }

  async notifyPatientDoctorRescheduled(
    appointmentId: string,
    previousStartUtc: Date,
    newStartUtc: Date,
    reason?: string,
    newQueueNumber?: number | null,
  ): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(appointmentId);
      if (!ctx) return;

      const prevFmt = formatInClinicTimezone(previousStartUtc, ctx.timezone);
      const nextFmt = formatInClinicTimezone(newStartUtc, ctx.timezone);
      const clinicLabel = this.buildClinicAddressLabel(ctx);

      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.patientUserId,
        email: ctx.patientEmail,
        phone: ctx.patientPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'APPOINTMENT_RESCHEDULED',
        subject: `Appointment Rescheduled by Clinic (${ctx.bookingReference}) · ${ctx.doctorName}`,
        body: [
          `Hello ${ctx.patientName},`,
          `Your appointment (${ctx.bookingReference}) with ${ctx.doctorName} at ${clinicLabel} has been rescheduled.`,
          `Previous: ${prevFmt.dateLabel}, ${prevFmt.timeLabel} (${ctx.timezone})`,
          `New Session: ${nextFmt.dateLabel}, ${nextFmt.timeLabel} (${ctx.timezone})`,
          newQueueNumber ? `Updated Token Number: #${newQueueNumber}` : null,
          reason ? `Clinic Note: ${reason}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        shortText: `HMS Rescheduled: ${ctx.bookingReference} moved to ${nextFmt.dateLabel}, ${nextFmt.timeLabel}${newQueueNumber ? ` (Token #${newQueueNumber})` : ''}.`,
        payload: {
          bookingReference: ctx.bookingReference,
          rescheduledBy: 'DOCTOR',
          previousStartUtc: previousStartUtc.toISOString(),
          newStartUtc: newStartUtc.toISOString(),
          newQueueNumber: newQueueNumber ?? null,
          reason: reason ?? null,
        },
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId },
        'Non-fatal error dispatching patient notification for doctor reschedule',
      );
    }
  }

  async notifyRefundProcessed(params: {
    appointmentId: string;
    refundAmountPaise: number;
    razorpayRefundId: string | null;
  }): Promise<void> {
    try {
      const ctx = await notificationsRepository.findAppointmentNotificationContext(
        params.appointmentId,
      );
      if (!ctx) return;

      const amountLabel = formatInrFromPaise(params.refundAmountPaise);
      const ids = await notificationsRepository.enqueueMultiChannelNotifications({
        userId: ctx.patientUserId,
        email: ctx.patientEmail,
        phone: ctx.patientPhone,
        appointmentId: ctx.appointmentId,
        eventType: 'REFUND_PROCESSED',
        subject: `Refund Processed (${ctx.bookingReference}) · ${amountLabel}`,
        body: [
          `Hello ${ctx.patientName},`,
          `Your refund of ${amountLabel} for appointment ${ctx.bookingReference} with ${ctx.doctorName} has been processed.`,
          params.razorpayRefundId ? `Razorpay Refund ID: ${params.razorpayRefundId}` : null,
          `It typically reflects in your original payment account within 5-7 business days.`,
        ]
          .filter(Boolean)
          .join('\n'),
        shortText: `HMS Refund Processed: ${amountLabel} for ${ctx.bookingReference}${params.razorpayRefundId ? ` (${params.razorpayRefundId})` : ''}.`,
        payload: {
          bookingReference: ctx.bookingReference,
          refundAmountPaise: params.refundAmountPaise,
          razorpayRefundId: params.razorpayRefundId,
        },
      });
      await dispatchIdsSafely(ids);
    } catch (err) {
      logger.error(
        { err, appointmentId: params.appointmentId },
        'Non-fatal error dispatching refund processed notification',
      );
    }
  }
}

export const notificationsService = new NotificationsService();
