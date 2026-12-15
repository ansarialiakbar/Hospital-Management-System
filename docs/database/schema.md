# Database Schema & Business Rules (PostgreSQL + Knex.js)

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o| patients : "has profile"
    users ||--o| doctors : "has profile"
    users ||--o{ auth_sessions : "owns"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "performs"

    doctors ||--o{ doctor_qualifications : "holds"
    doctors ||--o{ doctor_specializations : "listed under"
    specializations ||--o{ doctor_specializations : "categorizes"
    doctors ||--o{ doctor_services : "offers"
    services_catalog ||--o{ doctor_services : "standardizes"
    doctors ||--o{ doctor_availability : "configures"
    doctor_availability ||--o{ appointment_slots : "generates"
    doctors ||--o{ doctor_queue_states : "manages daily queue"

    patients ||--o{ appointments : "books"
    doctors ||--o{ appointments : "consults"
    appointment_slots ||--o{ appointments : "assigned to (1 active max)"
    appointments ||--o{ appointment_status_history : "audits"
    appointments ||--o{ payments : "paid via"
    payments ||--o{ refunds : "refunded via"
    payment_webhook_events }o..o| payments : "correlates by order/payment id"
```

## 2. PostgreSQL Enums

| Enum | Values |
| :--- | :--- |
| `user_role` | `PATIENT`, `DOCTOR`, `ADMIN` |
| `doctor_approval_status` | `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED` |
| `availability_type` | `WEEKLY_RECURRING`, `EXTRA_HOURS`, `BLOCKED_DATE`, `HOLIDAY` |
| `slot_status` | `AVAILABLE`, `HELD`, `BOOKED`, `BLOCKED`, `CANCELLED` |
| `appointment_status` | `PENDING_PAYMENT`, `CONFIRMED`, `ARRIVED`, `IN_CONSULTATION`, `COMPLETED`, `CANCELLED_BY_PATIENT`, `CANCELLED_BY_DOCTOR`, `NO_SHOW`, `EXPIRED`, `RESCHEDULED` |
| `payment_status` | `CREATED`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED` |
| `refund_status` | `INITIATED`, `PROCESSED`, `FAILED` |
| `webhook_processing_status` | `RECEIVED`, `PROCESSED`, `IGNORED`, `FAILED` |
| `notification_channel` | `IN_APP`, `EMAIL`, `SMS`, `WHATSAPP` |
| `notification_status` | `PENDING`, `PROCESSING`, `SENT`, `FAILED`, `READ` |

## 3. Core 12 Entities

Every table uses `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, and `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` maintained by a `BEFORE UPDATE` trigger (`set_updated_at()`).

1. **`users`**: `id`, `email` (`CITEXT`, unique), `phone` (partial unique where not null), `password_hash`, `role` (`user_role`), `is_active`, `email_verified_at`, `last_login_at`, `deleted_at`, `created_at`, `updated_at`.
2. **`patients`**: `id`, `user_id` (unique FK -> `users.id`), `full_name`, `date_of_birth`, `gender`, `blood_group`, `emergency_contact_name`, `emergency_contact_phone`, `address_line`, `city`, `state`, `postal_code`, `preferred_language`, `created_at`, `updated_at`.
3. **`doctors`**: `id`, `user_id` (unique FK -> `users.id`), `slug` (unique SEO slug), `full_name`, `profile_photo_url`, `registration_number` (unique), `bio`, `expertise` (`TEXT[]`), `experience_years`, `consultation_fee_paise` (`>= 0`), `consultation_duration_mins` (`5..180`), `languages_spoken` (`TEXT[]`), `clinic_id` (FK -> `clinics.id`), `clinic_name`, `clinic_address`, `city`, `state`, `postal_code`, `timezone` (`Asia/Kolkata`), `approval_status`, `approved_by`, `approved_at`, `rejection_reason`, `is_accepting_bookings`, `created_at`, `updated_at`.
4. **`doctor_qualifications`**: `id`, `doctor_id` (FK -> `doctors.id`), `degree`, `institution`, `year_completed`, `created_at`, `updated_at`. Unique `(doctor_id, degree, institution, year_completed)`.
5. **`specializations`** (+ `doctor_specializations`): `specializations` (`id`, `name` unique, `slug` unique, `description`, `icon`, `is_active`, `created_at`, `updated_at`); `doctor_specializations` (`doctor_id`, `specialization_id`, `is_primary`, PK `(doctor_id, specialization_id)`, partial unique `(doctor_id) WHERE is_primary = true`).
6. **`doctor_services`**: `id`, `doctor_id` (FK -> `doctors.id`), `catalog_service_id` (nullable FK -> `services_catalog.id`), `name`, `description`, `duration_mins`, `fee_paise`, `is_active`, `created_at`, `updated_at`. Unique `(doctor_id, name)`.
7. **`doctor_availability`**: `id`, `doctor_id` (FK -> `doctors.id`), `schedule_type`, `day_of_week` (`0..6`), `specific_date`, `start_time`, `end_time`, `break_start_time`, `break_end_time`, `slot_duration_mins`, `max_appointments`, `effective_from`, `effective_until`, `reason`, `is_active`, `created_at`, `updated_at`. Check constraints enforce weekly vs date-specific rules and valid time/break intervals.
8. **`appointment_slots`**: `id`, `doctor_id` (FK -> `doctors.id`), `availability_id` (nullable FK -> `doctor_availability.id`), `slot_date`, `start_time_utc`, `end_time_utc`, `status` (`slot_status`), `held_until`, `held_by_patient_id`, `version`, `created_at`, `updated_at`. Unique `(doctor_id, start_time_utc)`.
9. **`appointments`**: `id`, `booking_reference` (unique), `patient_id`, `doctor_id`, `slot_id`, `service_id`, `appointment_date`, `scheduled_start_utc`, `scheduled_end_utc`, `status` (`appointment_status`), `queue_number`, `estimated_duration_mins`, `consultation_fee_paise`, `reason_for_visit`, `cancellation_reason`, `cancelled_by`, `cancelled_at`, `rescheduled_from_id`, `reservation_expires_at`, `checked_in_at`, `started_at`, `completed_at`, `created_at`, `updated_at`.
   - **Double-booking prevention**: `CREATE UNIQUE INDEX uq_appointments_active_slot ON appointments (slot_id) WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED', 'ARRIVED', 'IN_CONSULTATION', 'COMPLETED');`
   - **Queue uniqueness**: `CREATE UNIQUE INDEX uq_appointments_queue_number ON appointments (doctor_id, appointment_date, queue_number) WHERE queue_number IS NOT NULL;`
10. **`payments`**: `id`, `appointment_id`, `patient_id`, `razorpay_order_id` (unique), `razorpay_payment_id` (unique nullable), `razorpay_signature`, `amount_paise` (`> 0`), `currency` (`INR`), `status` (`payment_status`), `method`, `receipt_number` (unique), `failure_code`, `failure_description`, `captured_at`, `last_reconciled_at`, `created_at`, `updated_at`.
    - **Active order guard**: `CREATE UNIQUE INDEX uq_payments_active_per_appointment ON payments (appointment_id) WHERE status IN ('CREATED', 'AUTHORIZED', 'CAPTURED');`
11. **`payment_webhook_events`**: `id`, `razorpay_event_id` (unique idempotency key), `event_type`, `razorpay_order_id`, `razorpay_payment_id`, `payload` (`JSONB`), `signature_valid`, `processing_status`, `error_message`, `received_at`, `processed_at`, `created_at`, `updated_at`.
12. **`notifications`**: `id`, `user_id`, `appointment_id`, `channel`, `event_type`, `recipient`, `subject`, `body`, `payload` (`JSONB`), `status`, `attempts`, `max_attempts`, `next_retry_at`, `provider_message_id`, `last_error`, `sent_at`, `read_at`, `created_at`, `updated_at`.

## 4. Supporting Tables (Phases 2, 10, 11, 12, 13)
- `auth_sessions`, `password_reset_tokens`
- `clinics`, `services_catalog`
- `appointment_status_history`, `refunds`
- `doctor_queue_states`, `reported_issues`, `audit_logs`

## 5. Critical Business Rules
- **Double-booking defense in depth**: `SELECT ... FOR UPDATE` on `appointment_slots` inside `knex.transaction` + `uq_appointments_active_slot` partial unique index.
- **10-minute payment hold**: `HELD` slots expire automatically via BullMQ delayed job + periodic reconciliation sweeper.
- **Monotonic payment transitions**: Out-of-order webhooks never downgrade `CAPTURED` or `REFUNDED` payments.
- **Schedule safety**: Editing/deleting future availability never deletes `HELD` or `BOOKED` slots.
