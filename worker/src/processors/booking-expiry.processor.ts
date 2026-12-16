import type { Knex } from 'knex';
import { workerDb, workerLogger } from '../config';

interface PendingAppointmentRow {
  id: string;
  slot_id: string;
  status: string;
  reservation_expires_at: Date | string | null;
}

async function releaseExpiredAppointmentInTrx(
  trx: Knex.Transaction,
  appt: { id: string; slot_id: string },
  reason: string,
): Promise<boolean> {
  const protectedPayment = await trx('payments')
    .where({ appointment_id: appt.id })
    .whereIn('status', ['AUTHORIZED', 'CAPTURED'])
    .first();

  if (protectedPayment) {
    workerLogger.warn(
      { appointmentId: appt.id },
      'Skipped expiring reservation because payment is AUTHORIZED or CAPTURED',
    );
    return false;
  }

  await trx('appointments').where({ id: appt.id }).update({ status: 'EXPIRED' });

  await trx('appointment_status_history').insert({
    appointment_id: appt.id,
    from_status: 'PENDING_PAYMENT',
    to_status: 'EXPIRED',
    reason,
  });

  await trx('appointment_slots')
    .where({ id: appt.slot_id, status: 'HELD' })
    .update({
      status: 'AVAILABLE',
      held_until: null,
      held_by_patient_id: null,
      version: trx.raw('version + 1'),
    });

  return true;
}

export async function expireBookingReservationById(
  appointmentId: string,
  db: Knex = workerDb,
): Promise<'EXPIRED' | 'SKIPPED'> {
  return db.transaction(async (trx) => {
    const appt = await trx<PendingAppointmentRow>('appointments')
      .where({ id: appointmentId })
      .forUpdate()
      .first();

    if (!appt || appt.status !== 'PENDING_PAYMENT') {
      return 'SKIPPED';
    }

    if (
      appt.reservation_expires_at &&
      new Date(appt.reservation_expires_at).getTime() > Date.now()
    ) {
      return 'SKIPPED';
    }

    const released = await releaseExpiredAppointmentInTrx(
      trx,
      appt,
      'Reservation hold expired before payment completion',
    );

    if (released) {
      workerLogger.info({ appointmentId: appt.id, slotId: appt.slot_id }, 'Expired booking hold');
      return 'EXPIRED';
    }

    return 'SKIPPED';
  });
}

export async function sweepExpiredBookingReservations(
  db: Knex = workerDb,
  limit = 50,
): Promise<number> {
  const releasedCount = await db.transaction(async (trx) => {
    const expiredRows = await trx('appointments')
      .where({ status: 'PENDING_PAYMENT' })
      .andWhere('reservation_expires_at', '<=', trx.fn.now())
      .forUpdate()
      .skipLocked()
      .select<{ id: string; slot_id: string }[]>('id', 'slot_id')
      .limit(limit);

    let count = 0;
    for (const row of expiredRows) {
      const released = await releaseExpiredAppointmentInTrx(
        trx,
        row,
        'Reservation hold expired automatically during DB sweep',
      );
      if (released) {
        count += 1;
      }
    }

    return count;
  });

  if (releasedCount > 0) {
    workerLogger.info({ count: releasedCount }, 'Released expired booking holds from DB sweep');
  }

  return releasedCount;
}
