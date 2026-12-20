# HMS Production Readiness Checklist

Complete and verify every item below before admitting live patient traffic or switching `RAZORPAY_MODE` to `live`.

---

## 1. Environment & Secrets Security

- [ ] Distinct, randomly generated `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (>= 64 hex chars) set in `backend/.env.production`.
- [ ] `NODE_ENV=production` set in `backend/.env.production`, `worker/.env.production`, and container builds.
- [ ] `COOKIE_SECURE=true`, `FRONTEND_URL=https://<domain>`, and `CORS_ORIGIN=https://<domain>` configured (no wildcard `*`, no `http://`).
- [ ] `TRUST_PROXY_HOPS` matches reverse proxy / load balancer hop count (`1` for single Nginx reverse proxy).
- [ ] `DATABASE_SSL=true` (`DATABASE_SSL_REJECT_UNAUTHORIZED=true`) and TLS `rediss://` configured for managed PostgreSQL and Redis.
- [ ] Zero secrets placed in `NEXT_PUBLIC_*` frontend variables or committed to Git.
- [ ] `npm --workspace=@hms/backend run check:prod` exits with code `0` on the target production `.env`.

## 2. Database, Migrations & Backups

- [ ] Latest Knex migrations applied cleanly (`migrate:latest`) and verified in target database.
- [ ] Seeded reference data verified (specializations, initial admin user with rotated password).
- [ ] Daily automated backups configured (`infrastructure/scripts/backup-postgres.sh` or managed snapshot/PITR).
- [ ] Backup restore drill verified end-to-end (`infrastructure/scripts/restore-postgres.sh`).

## 3. Infrastructure, HTTPS & Monitoring

- [ ] Valid TLS certificate mounted in Nginx (`infrastructure/nginx/hms.conf.template`), HTTP `:80` redirects `301` to HTTPS `:443`.
- [ ] Security headers active (`Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, Helmet CSP).
- [ ] `GET /api/v1/health` returns `200` (`db: connected`).
- [ ] `GET /api/v1/ready` returns `200` (`db: connected`, `redis: connected`).
- [ ] Real-time WebSocket queue updates work over HTTPS (`wss://` via `/socket.io/`).
- [ ] Log aggregation monitors `5xx` responses, failed worker jobs, and Redis/Postgres alerts (no PII/secrets logged).

## 4. Notifications & Background Worker

- [ ] Production SMTP TLS tested end-to-end (`worker` delivers booking confirmation & receipt email).
- [ ] `SMS_PROVIDER` (`twilio` or `webhook`) tested in staging/production without falling back to `log`.
- [ ] `WHATSAPP_PROVIDER` configured and tested (or explicitly `none` if disabled).
- [ ] BullMQ scheduled jobs verified running (`booking-expiry`, appointment reminders, daily doctor summary, payment reconciliation).

## 5. End-to-End Test Mode Verification Gate (REQUIRED BEFORE LIVE MODE)

Keep `RAZORPAY_MODE=test` and verify all flows against your deployed staging/production domain:

- [ ] Patient registration, login, password reset, and profile update work over HTTPS with `Secure; HttpOnly` cookies.
- [ ] Doctor registration, Admin approval, profile update, and session schedule setup work cleanly.
- [ ] Patient books appointment -> temporary reservation created -> Razorpay Test Checkout succeeds -> signature verified -> token assigned -> confirmation & receipt available.
- [ ] Failed checkout / cancelled checkout / browser close scenarios tested and payment reconciliation verified.
- [ ] Razorpay Test Mode webhook (`https://<domain>/api/v1/payments/webhook/razorpay`) tested for delivery, raw-body signature verification, duplicate delivery idempotency, and invalid-signature rejection.
- [ ] Cancellation & refund flow verified end-to-end in Test Mode with Razorpay refund status tracking.
- [ ] Live queue transitions (Arrived -> In Consultation -> Completed / No-show / Pause / Resume) propagate to Patient Live Queue without page refresh.

## 6. Controlled Cutover to Razorpay Live Mode

Only after Section 5 passes 100%:

- [ ] Populate `RAZORPAY_LIVE_KEY_ID` (`rzp_live_...`), `RAZORPAY_LIVE_KEY_SECRET`, and `RAZORPAY_LIVE_WEBHOOK_SECRET` in `backend/.env.production`.
- [ ] Populate `RAZORPAY_LIVE_KEY_ID` (`rzp_live_...`) and `RAZORPAY_LIVE_KEY_SECRET` in `worker/.env.production`.
- [ ] Configure the Live Mode webhook URL `https://<domain>/api/v1/payments/webhook/razorpay` and webhook secret in Razorpay Dashboard (Live Mode).
- [ ] Switch `RAZORPAY_MODE=live` in both `backend/.env.production` and `worker/.env.production`.
- [ ] Re-run `npm --workspace=@hms/backend run check:prod` and restart `backend` and `worker` services.
- [ ] Verify `/api/v1/ready` returns `razorpayMode: "live"` and perform one small controlled real-INR smoke booking + refund test.
