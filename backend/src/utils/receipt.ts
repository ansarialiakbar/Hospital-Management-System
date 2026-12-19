import type { PatientReceiptData } from '@hms/shared';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInrFromPaise(amountPaise: number): string {
  return `INR ${(amountPaise / 100).toFixed(2)}`;
}

export function renderReceiptHtml(receipt: PatientReceiptData): string {
  const formattedAppointmentTime = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: receipt.timezone || 'Asia/Kolkata',
  }).format(new Date(receipt.scheduledStartUtc));

  const issuedDate = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: receipt.timezone || 'Asia/Kolkata',
  }).format(new Date(receipt.issuedAt));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Payment Receipt ${escapeHtml(receipt.receiptNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 32px; background: #ffffff; }
    .card { max-width: 680px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; padding: 28px; }
    .header { display: flex; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }
    h1 { font-size: 20px; margin: 0; color: #0f766e; }
    .muted { color: #64748b; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
    th { color: #475569; width: 42%; font-weight: 600; }
    .total { font-size: 18px; font-weight: bold; color: #0f172a; }
    .footer { margin-top: 24px; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <h1>HMS Health — Payment Receipt</h1>
        <div class="muted">Receipt #: ${escapeHtml(receipt.receiptNumber)}</div>
      </div>
      <div class="muted">Issued: ${escapeHtml(issuedDate)}</div>
    </div>

    <table>
      <tr><th>Booking Reference</th><td>${escapeHtml(receipt.bookingReference)}</td></tr>
      <tr><th>Patient Name</th><td>${escapeHtml(receipt.patientName)}</td></tr>
      <tr><th>Patient Email</th><td>${escapeHtml(receipt.patientEmail)}</td></tr>
      <tr><th>Doctor</th><td>${escapeHtml(receipt.doctorName)}${receipt.specialization ? ` (${escapeHtml(receipt.specialization)})` : ''}</td></tr>
      <tr><th>Clinic / Hospital</th><td>${escapeHtml(receipt.clinicName)} — ${escapeHtml(receipt.clinicAddress)}</td></tr>
      <tr><th>Appointment Slot</th><td>${escapeHtml(formattedAppointmentTime)} (${escapeHtml(receipt.timezone)})</td></tr>
      <tr><th>Payment Status</th><td>${escapeHtml(receipt.paymentStatus)}</td></tr>
      <tr><th>Payment Method</th><td>${escapeHtml(receipt.paymentMethod ?? 'Online Checkout')}</td></tr>
      <tr><th>Razorpay Order ID</th><td>${escapeHtml(receipt.razorpayOrderId)}</td></tr>
      <tr><th>Razorpay Payment ID</th><td>${escapeHtml(receipt.razorpayPaymentId ?? 'Pending / N/A')}</td></tr>
      <tr><th>Amount Paid</th><td class="total">${escapeHtml(formatInrFromPaise(receipt.amountPaise))}</td></tr>
    </table>

    ${
      receipt.refunds && receipt.refunds.length > 0
        ? `<table>
      <tr><th colspan="2">Refund History</th></tr>
      ${receipt.refunds
        .map(
          (r) =>
            `<tr><th>${escapeHtml(r.status)} (${escapeHtml(r.razorpayRefundId ?? r.id.slice(0, 8))})</th><td>${escapeHtml(formatInrFromPaise(r.amountPaise))} — ${escapeHtml(r.reason)}</td></tr>`,
        )
        .join('')}
    </table>`
        : ''
    }

    <div class="footer">
      This is a system-generated receipt from HMS Health. Keep your booking reference for clinic check-in.
    </div>
  </div>
</body>
</html>`;
}
