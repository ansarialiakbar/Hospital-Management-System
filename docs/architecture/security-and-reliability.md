# Security, Reliability, Performance & Backup/Recovery Review

## 1. Authentication, Authorization & Session Security
- **Password Hashing**: `bcryptjs` (cost factor 12) for user passwords; opaque SHA-256 hashed refresh tokens and password-reset tokens stored in `refresh_tokens` and `password_reset_tokens`.
- **Token Handling**: Short-lived access JWTs (`15m`) + rotating refresh tokens stored in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies (`COOKIE_SECURE=true`).
- **Role-Based Access Control (RBAC)**:
  - `authenticate` validates JWT signature, active user status (`is_active = true`, `deleted_at IS NULL`) on every request.
  - `requireRole('PATIENT' | 'DOCTOR' | 'ADMIN')` enforces strict endpoint isolation across `/api/v1/patients/me/*`, `/api/v1/doctor/*`, `/api/v1/availability/*`, `/api/v1/queue/doctor/*`, `/api/v1/admin/*`, and `/api/v1/issues`.
  - Ownership checks lock queries to `patient_id` / `doctor_id` so neither patients nor doctors can access another user's private records.
- **Socket.IO Authorization**: Handshake validates JWT cookie/token and `users.is_active`; room subscriptions (`queue:subscribe`) verify appointment ownership (`patient_user_id`, `doctor_user_id`, or `ADMIN`).
- **Production Boot Guard**: `assertProductionSecurityConfig` in `backend/src/config/env.ts` blocks booting in `NODE_ENV=production` with default/identical JWT secrets or wildcard `*` CORS with credentials.

## 2. Input Validation, SQLi, XSS & CSRF Defenses
- **Input Validation**: Every body and query parameter across auth, booking, availability, payments, queue, notifications, issues, and admin endpoints is validated with strict Zod schemas (`@hms/shared`).
- **SQL Injection Prevention**: All database access uses Knex parameterized bindings (`?` bindings, query builders, typed UUID parameters). No interpolated user strings in `knex.raw()`.
- **XSS Protection**:
  - React JSX auto-escaping on all UI views.
  - HTML escaping (`escapeHtml`) on downloadable HTML payment receipts (`backend/src/utils/receipt.ts`).
  - JSON-LD metadata on `frontend/src/app/doctors/[slug]/page.tsx` escapes `<`, `>`, `&`, `\u2028`, and `\u2029`.
- **CSRF Protection**:
  - `SameSite=Lax` HttpOnly cookies.
  - `csrfOriginGuard` middleware (`backend/src/middlewares/security.ts`) validates `Origin` / `Referer` against `CORS_ORIGIN` on cookie-authenticated state-changing (`POST/PUT/PATCH/DELETE`) requests (exempting HMAC-signed Razorpay webhooks).
- **Secure HTTP Headers**:
  - Express `helmet` (`Cross-Origin-Resource-Policy: same-site`, strict `Referrer-Policy`, `HSTS`).
  - `sensitiveNoCacheHeaders` emits `Cache-Control: no-store, no-cache, must-revalidate, private` on authenticated/PHI/payment endpoints.
  - Next.js `headers()` (`frontend/next.config.ts`) sets `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## 3. Rate Limiting
- Auth endpoints (`/login`, `/register/*`, `/refresh`): `20 req / 15m` per IP.
- Password reset (`/forgot-password`, `/reset-password`): `5 req / 1h` per IP.
- Booking / payment / reconciliation endpoints: `30 req / 15m` per IP.
- Issue submissions (`/api/v1/issues`): `10 req / 15m` per IP.
- Baseline API limiter (`apiRateLimiter`): `300 req / 15m` per IP (excluding signed Razorpay webhooks).

## 4. Concurrency, Payment & Webhook Reliability
- **Double-Booking Prevention**:
  - Transactional row-level `FOR UPDATE` locking on parent `doctors` / `appointment_slots` rows in deterministic UUID order.
  - Partial unique index `uq_appointments_active_slot` on `appointments (slot_id)` and `uq_appointments_queue_number` on `(doctor_id, appointment_date, queue_number)`.
- **Idempotent Payments & Webhooks**:
  - Razorpay webhook verifies HMAC-SHA256 using exact **raw request body bytes** (`express.raw`) before JSON parsing.
  - Duplicate webhooks deduplicated by `payment_webhook_events.razorpay_event_id` unique constraint.
  - Monotonic state progression (`canAdvancePaymentStatus`) prevents out-of-order webhooks from regressing payment status.
  - Partial unique index `uq_payments_active_per_appointment` prevents duplicate active payment intents per booking; `reconcile` checks gateway state before retrying uncertain payments.
- **Duplicate Refund Prevention**:
  - Refunds lock parent `payments` row (`FOR UPDATE`), sum existing `INITIATED` + `PROCESSED` refunds, verify remaining refundable balance, and check gateway `notes.hmsRefundId` prior to invoking `POST /payments/:id/refund`.
- **Non-Fatal Notifications**:
  - Booking confirmations and refunds remain committed even if BullMQ/SMTP/SMS providers encounter transient failures; BullMQ exponential retries track delivery state in `notifications`.

## 5. PII / PHI Minimization & Log Redaction
- Only minimum viable booking/contact demographics are stored in MVP (`full_name`, `date_of_birth`, `gender`, optional `blood_group`, emergency contact, city/state, `reason_for_visit`). Clinical diagnoses/EMR records are intentionally excluded in MVP.
- Pino logger redacts `authorization`, `cookie`, `set-cookie`, passwords, password hashes, JWT/reset tokens, token hashes, Razorpay secrets, and signatures (`remove: true`).
- Global error handler maps PostgreSQL SQLSTATE codes (`23505`, `23503`, `22P02`, `23502`, `23514`, `40001`, `40P01`) into safe JSON error codes without exposing SQL/table internals.

## 6. Database Indexes & Query Performance
- Key indexes verified across migrations (`202612150001`–`202612190006`):
  - `idx_appointments_patient_time`, `idx_appointments_doctor_date_status`, `idx_appointments_expiry`, `idx_appointments_scheduled_start_desc`, `uq_appointments_active_slot`, `uq_appointments_queue_number`.
  - `idx_payments_patient`, `idx_payments_status`, `idx_payments_appointment_status`, `uq_payments_active_per_appointment`.
  - `idx_refunds_payment`, `idx_refunds_appointment`, `idx_refunds_status_created`.
  - `idx_notifications_user_inbox`, `idx_notifications_pending_retry`, `idx_notifications_appt_event`.
  - `idx_audit_logs_actor`, `idx_audit_logs_entity`, `idx_audit_logs_entity_created`.

## 7. Backup & Recovery Strategy
- **PostgreSQL Automated Backups**:
  - Daily full logical/physical snapshots (`pg_dump --format=custom --no-owner` or managed cloud automated snapshots) retained for 30 days in encrypted off-site object storage (SSE-KMS / AES-256).
  - Continuous WAL archiving for Point-in-Time Recovery (PITR) targeting **RPO <= 5 minutes** and **RTO <= 30 minutes**.
  - Example manual backup & restore verification commands:
    - Backup: `pg_dump --format=custom --file=hms_$(date +%F).dump "$DATABASE_URL"`
    - Restore (staging/DR verification): `pg_restore --clean --if-exists --no-owner --dbname="$TARGET_DATABASE_URL" hms_YYYY-MM-DD.dump`
- **Redis Persistence**:
  - Enable AOF (`appendonly yes` configured in `infrastructure/redis/redis.conf`) so queued BullMQ notification/expiry/reconciliation jobs survive Redis restarts.
- **Recovery Drill Policy**:
  - Test restore from latest backup into staging PostgreSQL monthly, verify `knex migrate:status`, and confirm Razorpay webhook reconciliation repairs any mid-flight payments.
