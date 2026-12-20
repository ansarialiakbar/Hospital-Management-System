# HMS Production Deployment Guide

This guide covers deploying the Doctor Appointment Booking Platform (`HMS`) across `frontend`, `backend`, `worker`, `PostgreSQL`, `Redis`, and `Nginx` (TLS + WebSockets).

---

## 1. Architecture & Components

| Service | Workspace / Path | Port (Internal) | Responsibility |
| :--- | :--- | :--- | :--- |
| **Nginx** | `infrastructure/nginx/hms.conf.template` | `80`, `443` (public) | TLS termination, HTTPS redirect, HSTS, `/api/` proxy, `/socket.io/` WebSocket upgrade |
| **Frontend** | `frontend/` (`@hms/frontend`) | `3000` | Next.js App Router SSR/client UI (`NEXT_STANDALONE=true` in Docker) |
| **Backend** | `backend/` (`@hms/backend`) | `4000` | Express REST API, Socket.IO server, Razorpay verification & webhooks, Knex migrations |
| **Worker** | `worker/` (`@hms/worker`) | — | BullMQ processors (`notification.processor`, `booking-expiry.processor`, `payment-reconciliation.processor`) and scheduled reminders |
| **PostgreSQL** | Managed Cloud PG or Docker `postgres:16-alpine` | `5432` | Primary relational database (`DATABASE_SSL=true` recommended in production) |
| **Redis** | Managed Cloud Redis (`rediss://`) or Docker `redis:7-alpine` | `6379` | BullMQ job queue and rate-limiter / runtime coordination |

---

## 2. Production Environment Configuration

Copy the environment templates and populate secrets strictly via your secrets manager or server `.env.production` files (never commit populated `.env*` files):

- Backend: `backend/.env.production.example` -> `backend/.env.production`
- Worker: `worker/.env.production.example` -> `worker/.env.production`
- Frontend: `frontend/.env.production.example` -> `frontend/.env.production`

### Critical Security Variables

1. **JWT Secrets (`backend/.env.production`)**:
   - Generate two distinct, cryptographically random secrets (>= 64 hex chars):
     ```bash
     openssl rand -hex 32
     ```
   - Set distinct values for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. Backend startup (`assertProductionSecurityConfig`) blocks default dev secrets or identical secrets when `NODE_ENV=production`.
2. **HTTPS, Cookies & Trusted Origins (`backend` & `frontend`)**:
   - Set `FRONTEND_URL=https://care.example.com` and `CORS_ORIGIN=https://care.example.com` (comma-separated list if multiple trusted web origins exist; trailing slashes are normalized by `parseTrustedOrigins`; wildcard `*` is rejected in production).
   - Set `COOKIE_SECURE=true` and `TRUST_PROXY_HOPS=1` (when behind Nginx or a single cloud load balancer).
   - In `frontend`, set `NEXT_PUBLIC_API_URL=https://care.example.com/api/v1`. Never place secrets, `KEY_SECRET`, or webhook secrets in `NEXT_PUBLIC_*` variables.
3. **Database & Redis TLS**:
   - Set `DATABASE_URL` to managed PostgreSQL credentials and `DATABASE_SSL=true` (`DATABASE_SSL_REJECT_UNAUTHORIZED=true` unless using custom CA bundles).
   - Set `REDIS_URL` with password auth (`rediss://:...` for managed TLS Redis).

### Pre-flight Validation

Run the backend production-readiness pre-flight check before deploying:

```bash
npm --workspace=@hms/backend run check:prod
```

It validates `validateProductionReadiness(env)`:
- Blocking errors: default/duplicate JWT secrets, wildcard or non-`https://` `CORS_ORIGIN`, non-`https://` `FRONTEND_URL`, `COOKIE_SECURE=false`, or invalid Razorpay keys for the selected mode.
- Warnings: non-`production` `NODE_ENV`, `RAZORPAY_MODE=test`, `SMS_PROVIDER=log`, localhost `DATABASE_URL`, or `DATABASE_SSL=false`.

---

## 3. Razorpay Test vs Live Mode Separation

Keep `RAZORPAY_MODE=test` in both `backend/.env.production` and `worker/.env.production` during staging/pre-launch QA until every test-mode payment, webhook, reconciliation, and refund scenario passes.

| Environment | Mode | Key Prefix | Webhook Endpoint |
| :--- | :--- | :--- | :--- |
| Staging / Pre-launch QA | `RAZORPAY_MODE=test` | `rzp_test_...` | `https://your-staging-domain/api/v1/payments/webhook/razorpay` |
| Live Production | `RAZORPAY_MODE=live` | `rzp_live_...` | `https://care.example.com/api/v1/payments/webhook/razorpay` |

Startup enforcement:
- Backend (`assertProductionSecurityConfig`) requires `RAZORPAY_LIVE_KEY_ID` starting with `rzp_live_`, non-empty `RAZORPAY_LIVE_KEY_SECRET`, and non-empty `RAZORPAY_LIVE_WEBHOOK_SECRET` when `NODE_ENV=production` and `RAZORPAY_MODE=live`.
- Worker (`assertWorkerProductionConfig`) similarly requires `RAZORPAY_LIVE_KEY_ID` (`rzp_live_...`) and `RAZORPAY_LIVE_KEY_SECRET` when `NODE_ENV=production` and `RAZORPAY_MODE=live`.
- Webhook signature verification runs against exact raw request bytes (`express.raw({ type: 'application/json', limit: '1mb' })` mounted on `/api/v1/payments/webhook/razorpay` before `express.json()`). Nginx must forward `/api/` bodies without rewriting JSON payloads.

### Razorpay Dashboard Webhook Configuration

In Razorpay Dashboard -> **Developers -> Webhooks -> Add New Webhook**:
1. **Webhook URL**: `https://care.example.com/api/v1/payments/webhook/razorpay`
2. **Secret**: Set to the exact value configured in `RAZORPAY_TEST_WEBHOOK_SECRET` (Test Mode) or `RAZORPAY_LIVE_WEBHOOK_SECRET` (Live Mode).
3. **Active Events**:
   - `payment.captured`
   - `payment.failed`
   - `order.paid`
   - `refund.processed`
   - `refund.failed`

---

## 4. Notification Providers (`worker`)

Configure live transport channels in `worker/.env.production` and keep `SMS_PROVIDER` aligned in `backend/.env.production`:
- **Email (SMTP TLS)**: Set `SMTP_HOST`, `SMTP_PORT=465` (or `587`), `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`.
- **SMS**: Configure `SMS_PROVIDER=twilio` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`) or `SMS_PROVIDER=webhook` (`SMS_WEBHOOK_URL`, optional `SMS_WEBHOOK_TOKEN`).
- **WhatsApp** (optional): Set `WHATSAPP_PROVIDER=meta` (`WHATSAPP_META_ACCESS_TOKEN`, `WHATSAPP_META_PHONE_NUMBER_ID`) or `WHATSAPP_PROVIDER=twilio` (`TWILIO_WHATSAPP_FROM`).

When `NODE_ENV=production`, `assertWorkerProductionConfig` fails fast if required credentials for the selected `SMS_PROVIDER` or `WHATSAPP_PROVIDER` are missing.

---

## 5. Database Migrations, Backups & Recovery

### Running Migrations

Run migrations before starting updated `backend` and `worker` containers:

```bash
# Using compiled backend inside container or built dist:
NODE_ENV=production npx knex --knexfile backend/dist/knexfile.js migrate:latest

# Or via workspace script when source + tsx are available:
npm --workspace=@hms/backend run migrate:latest
```

### Automated Backups & Restore Verification

- Backup script: `infrastructure/scripts/backup-postgres.sh`
  ```bash
  DATABASE_URL="postgresql://..." BACKUP_DIR="/var/backups/hms" RETENTION_DAYS=30 \
    bash infrastructure/scripts/backup-postgres.sh
  ```
- Restore verification script: `infrastructure/scripts/restore-postgres.sh`
  ```bash
  TARGET_DATABASE_URL="postgresql://..." \
    bash infrastructure/scripts/restore-postgres.sh /var/backups/hms/hms_pg_YYYYMMDDTHHMMSSZ.dump
  ```
- Schedule daily automated dumps (cron/systemd/cloud snapshots) and test restores into an isolated database before production launch (target RPO <= 5 minutes with WAL/PITR on managed PG, RTO <= 30 minutes).

---

## 6. Docker & Nginx Deployment

1. Provision TLS certificates (e.g., Let's Encrypt in `/etc/letsencrypt/live/<domain>/`).
2. Update `care.example.com` and certificate paths in `infrastructure/nginx/hms.conf.template`.
3. Create `.env` or export Compose variables (`POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME`, `SSL_CERT_DIR`) alongside `backend/.env.production` and `worker/.env.production`.
4. Build and start the production stack:
   ```bash
   docker compose -f infrastructure/docker/docker-compose.prod.yml build
   docker compose -f infrastructure/docker/docker-compose.prod.yml up -d postgres redis
   # Run database migrations against production Postgres
   docker compose -f infrastructure/docker/docker-compose.prod.yml run --rm backend \
     npx knex --knexfile dist/knexfile.js migrate:latest
   docker compose -f infrastructure/docker/docker-compose.prod.yml up -d backend worker frontend nginx
   ```

---

## 7. Health Checks, Logging & Monitoring

- **Liveness**: `GET /api/v1/health` checks PostgreSQL (`SELECT 1`) and returns `{ status: 'ok', db: 'connected', razorpayMode, uptimeSeconds }`, or HTTP `503 DB_UNAVAILABLE`.
- **Readiness**: `GET /api/v1/ready` checks both PostgreSQL and Redis (`PING`) and returns HTTP `200` when ready or `503 SERVICE_UNAVAILABLE` with safe per-dependency status (`connected` / `unavailable`, zero secrets).
- **Log Redaction & Levels**: Both `backend/src/config/logger.ts` and `worker/src/config.ts` support `LOG_LEVEL` (`info` default in production) and automatically redact authorization headers, cookies, passwords, JWT/reset tokens, webhook secrets, SMTP credentials, and Twilio/Meta tokens.
- **Production Error Handling**: Unhandled exceptions are mapped through `backend/src/middlewares/errorHandler.ts`, returning sanitized `500 INTERNAL_SERVER_ERROR` JSON responses to clients without stack traces or internal SQL details.
