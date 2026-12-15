# System Architecture

## 1. Repository Structure

This platform follows a workspace-based monorepo layout at the root of `HMS/`:

```text
HMS/
├── frontend/                    # Next.js (App Router) + TypeScript + Tailwind CSS
│   ├── public/
│   └── src/
│       ├── app/
│       │   ├── (auth)/          # Login, Register, Forgot/Reset Password
│       │   ├── (public)/        # Home, Specializations, Policies
│       │   ├── patient/         # Patient Dashboard, Appointments, Payments, Profile
│       │   ├── doctor/          # Doctor Dashboard, Profile, Availability, Queue
│       │   ├── admin/           # Admin Portal (Approvals, Catalog, Payments, Logs)
│       │   └── doctors/         # Public SEO Doctor Directory & /doctors/[slug]
│       ├── components/          # Reusable UI primitives & domain widgets
│       ├── hooks/               # Custom React hooks (auth, queue socket, booking)
│       ├── services/            # Typed REST API client modules
│       ├── lib/                 # Formatters (paise->INR, timezones), socket client
│       ├── types/               # Frontend-specific view models
│       └── styles/              # Global CSS & Tailwind theme
│
├── backend/                     # Node.js + Express.js + TypeScript + Knex.js + Socket.IO
│   └── src/
│       ├── config/              # Zod-validated env, Knex DB, Redis, Razorpay, Pino logger
│       ├── database/
│       │   ├── migrations/      # Knex PostgreSQL schema migrations
│       │   └── seeds/           # Reference specializations, services, bootstrap admin
│       ├── modules/             # Domain modules (controller -> service -> repository)
│       │   ├── auth/
│       │   ├── users/
│       │   ├── patients/
│       │   ├── doctors/
│       │   ├── availability/
│       │   ├── appointments/
│       │   ├── payments/
│       │   ├── queue/
│       │   ├── notifications/
│       │   └── admin/
│       ├── middlewares/         # JWT cookie auth, RBAC, rate-limit, Zod validate, raw-body, errors
│       ├── routes/              # Versioned /api/v1 router assembly
│       ├── utils/               # Crypto, slugify, booking ref generator, pagination
│       └── app.ts               # Express app factory + server bootstrap
│
├── worker/                      # BullMQ + Redis background job processors
│   └── src/
│       ├── queues/              # BullMQ Queue definitions (notifications, booking-expiry, payment-reconciliation)
│       ├── processors/          # Email, SMS, WhatsApp, Slot Hold Expiry, Reconciliation processors
│       ├── jobs/                # Enqueue helpers & repeatable schedulers
│       └── index.ts             # Worker runtime entrypoint
│
├── shared/                      # Shared TypeScript contracts & Zod schemas (@hms/shared)
│   ├── types/
│   └── validations/
│
├── infrastructure/
│   ├── docker/                  # docker-compose.yml (PostgreSQL + Redis + Mailpit), Dockerfiles
│   └── redis/                   # redis.conf (AOF persistence, BullMQ eviction policy noeviction)
│
└── docs/
    ├── architecture/            # System & worker architecture docs
    ├── api/                     # REST & Socket.IO contracts
    └── database/                # PostgreSQL ERD, tables, constraints & rules
```

## 2. Runtime Architecture & Data Flow

```mermaid
flowchart LR
    Web["frontend/\nNext.js + TypeScript"]
    API["backend/\nExpress + Knex + Socket.IO"]
    PG["PostgreSQL\n(ACID + Row Locks + Unique Constraints)"]
    Redis["Redis\n(BullMQ Broker, noeviction)"]
    Worker["worker/\nBullMQ Processors"]
    RZP["Razorpay API & Webhooks"]
    Channels["Email / SMS / WhatsApp Providers"]

    Web -- "HTTPS + HttpOnly Cookies" --> API
    Web -- "Socket.IO (Queue & Notifications)" --> API
    Web -- "Razorpay Standard Checkout" --> RZP
    RZP -- "Signed Raw-Body Webhook" --> API
    API -- "Knex Transactions (FOR UPDATE)" --> PG
    API -- "Enqueue Delayed / Async Jobs" --> Redis
    Redis --> Worker
    Worker -- "Update Delivery / Expiry / Reconcile" --> PG
    Worker -- "Reconcile Order/Payment" --> RZP
    Worker -- "Deliver + Retry" --> Channels
```

## 3. Core Architectural Rules

1. **BullMQ + Redis Reliability**:
   - `infrastructure/redis/redis.conf` configures `appendonly yes` and `maxmemory-policy noeviction` (mandatory for BullMQ job safety).
   - `backend/` persists domain state in PostgreSQL first (e.g., `notifications` record in `PENDING` state, `appointments` with `reservation_expires_at`), then dispatches a BullMQ job to `worker/`.
   - A safety sweeper repeatable job in `worker/` also scans PostgreSQL for any missed `PENDING` notifications, expired `PENDING_PAYMENT` holds, or uncertain `CREATED`/`AUTHORIZED` payments, guaranteeing zero lost jobs even if Redis briefly restarts.
2. **Backend Clean Layering**:
   - `routes/` -> `middlewares/` -> `modules/<domain>/<domain>.controller.ts` -> `<domain>.service.ts` -> `<domain>.repository.ts`.
   - Business rules, `knex.transaction(...)` boundaries, and state-machine checks live strictly in services.
3. **Security & Auth**:
   - `bcryptjs` / Argon2 password hashing, short-lived JWT Access Token + Rotating Refresh Token in `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookies backed by `auth_sessions`.
   - Strict RBAC (`PATIENT`, `DOCTOR`, `ADMIN`) plus resource ownership verification on every controller/service call.
   - Express rate limiting on `/api/v1/auth/*`, booking hold endpoints, and payment endpoints.
   - Raw body parser (`express.raw`) mounted specifically on `/api/v1/payments/webhook/razorpay` prior to `express.json()`.
4. **Timezone & Currency Standards**:
   - All DB instants stored as `TIMESTAMPTZ` (UTC); doctor schedules converted via the doctor's IANA `timezone` (default `Asia/Kolkata`).
   - All monetary values stored as `INTEGER` in smallest currency unit (**INR paise**).
