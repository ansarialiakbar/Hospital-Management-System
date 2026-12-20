# Free Client Demo Deployment Guide (`$0 / month`)

This guide explains **where to host HMS for $0**, the exact platform trade-offs discovered for this architecture (`Next.js` frontend + `Express / Socket.IO` backend + `BullMQ` worker + `PostgreSQL` + `Redis`), and **step-by-step deployment instructions**.

---

## 1. Free Hosting Research & Best Options for HMS

### Architecture Needs of This Project

| Layer | Workspace / Service | Special Requirements in HMS |
| :--- | :--- | :--- |
| **Frontend** | `frontend/` (`@hms/frontend`) | Next.js 15 App Router (with SSR routes `/doctors/[slug]`, `/patient/bookings/[appointmentId]`) |
| **Backend** | `backend/` (`@hms/backend`) | Long-lived Node.js Express server (`PORT`), **Socket.IO WebSockets** (`/socket.io/`), **HTTP-only auth cookies**, raw-body Razorpay webhook (`/api/v1/payments/webhook/razorpay`) |
| **Worker** | `worker/` (`@hms/worker`) | BullMQ + `ioredis` background process (sends SMTP emails, expires held bookings, reconciles Razorpay payments) |
| **Database** | PostgreSQL 16 | Knex migrations + `DATABASE_SSL=true` in managed cloud |
| **Queue Store** | Redis 7 | Used by BullMQ (`rediss://` TLS in managed cloud) |
| **Email (Optional)** | SMTP | Brevo or Resend free tier for real demo confirmation emails |
| **SMS / WhatsApp** | `SMS_PROVIDER=log`, `WHATSAPP_PROVIDER=none` | Keep free log/none modes for demos (no Twilio cost) |
| **Payments** | Razorpay Test Mode | `RAZORPAY_MODE=test` (`$0`, uses test cards/UPI + webhook simulation) |

### Platform Comparison (2025/2026 Free Tiers)

| Component | Recommended Free Providers | Free Limits & Real Catches |
| :--- | :--- | :--- |
| **PostgreSQL** | **Neon** *(Recommended)* | **No credit card**, `0.5 GB` storage, `100 CU-hours/month`, **never expires**. |
| | Supabase | `500 MB`, **pauses after 7 days of inactivity** (manual unpause). |
| | Render Postgres | **Avoid for long demos**: free Postgres **expires and is deleted after 30 days**. |
| **Redis** | **Upstash Redis** *(Recommended)* | **No credit card**, `250 MB`, **500,000 commands/month**, `rediss://` TLS. Archived if inactive for 30 days. |
| | Render Key Value | `25 MB` RAM, max `50` connections, free on Render. |
| **Backend + Worker + Frontend (PaaS)** | **Railway (Free Plan)** | **$5/month free usage credit** (no card needed for Free Plan); supports Node Backend + Worker + Frontend; sleeps after 5–10 mins idle to save credit. |
| | **Render (Free Web Services)** | **No credit card**, `750 hrs/mo`; spins down after **15 mins idle** (~50s cold start). **Catch:** Render has **no free Background Worker** tier (HTTP web services only). |
| | **Koyeb (Free)** | `512 MB` RAM / `0.1 vCPU`, sleeps after 1 hr idle. **Catch:** Requires credit card verification hold. |
| | **Vercel (Hobby)** | **Not recommended for client demos:** Vercel Hobby ToS strictly forbids commercial/client-pitch demos (requires `$20/mo` Pro). |
| **All-in-One VM (Docker)** | **Oracle Cloud Always Free** *(Best Demo Experience)* | Up to **4 ARM OCPUs / 24 GB RAM** (or 2 AMD Micro VMs), **zero sleep, zero cold starts**, runs full `docker-compose.prod.yml` + Nginx + Worker. **Catch:** Requires credit/debit card verification (`$0` charged); ARM capacity varies by region. |
| **Transactional Email** | **Brevo** *(Recommended)* | **Forever free**, **300 emails/day**, SMTP included, no credit card. |
| | Resend | Free tier: **100 emails/day** (`3,000/month`), SMTP/API included. |

---

## 2. Important Architecture Notes Before Deploying

1. **Cross-Domain Cookie Rule (`sameSite: 'lax'`)**:
   - Currently, [`backend/src/modules/auth/auth.controller.ts`](../../backend/src/modules/auth/auth.controller.ts) sets JWT auth cookies with `httpOnly: true, sameSite: 'lax', secure: env.COOKIE_SECURE`.
   - Browsers **block `SameSite=Lax` cookies** if your Frontend and Backend are on **different root domains** (for example `hms-web.onrender.com` and `hms-api.onrender.com` or `*.up.railway.app` — both are on the browser Public Suffix List!).
   - **Three clean ways to avoid login failures**:
     - **Way 1 (Best — No code change):** Deploy on **one domain** using Nginx/reverse proxy (Option B below: Oracle Cloud VM + DuckDNS/domain + `hms.conf.template`). Both frontend and `/api/` + `/socket.io/` share `https://your-demo.duckdns.org`.
     - **Way 2 (No code change if you own a cheap domain):** Point `demo.yourdomain.com` to Frontend and `api.yourdomain.com` to Backend (same parent site, so `SameSite=Lax` works).
     - **Way 3 (Separate free PaaS subdomains):** Set `COOKIE_SECURE=true` and update `sameSite` in `auth.controller.ts` to `'none'` in HTTPS production (`csrfOriginGuard` in `security.ts` still enforces `CORS_ORIGIN`).

2. **Upstash Free Redis Quota (`500k commands/month`)**:
   - `worker/src/index.ts` runs a database/queue sweep every `30s`. Running a worker 24/7 against Upstash consumes Redis commands steadily. For a free client demo, either:
     - Run the worker on Railway (sleeps when idle) or **Oracle Cloud VM using the bundled local `redis` container** (unlimited commands, `$0`), **or**
     - Only keep the worker running during active demo windows (without the worker running, bookings and receipts still work via PostgreSQL — only background emails stay `PENDING`).

---

## 3. Which Option Should You Choose?

- **Option A — 100% Zero Credit Card (Cloud PaaS):** **Neon (Postgres) + Upstash (Redis) + Railway Free Plan (Backend + Frontend + Worker)**. Best if you do not want to enter any card and want git-push deployment in ~15–20 minutes. *(Use Way 2 or Way 3 above for auth cookies if using separate domains.)*
- **Option B — Best Client Demo Quality (Zero Sleep, Zero Cookie Issues, Unlimited Redis):** **Oracle Cloud Always Free VM + DuckDNS (`$0`) + Docker Compose (`docker-compose.prod.yml`)**. Best if you have a card for `$0` identity verification and want instant responses, full Socket.IO live queue updates, and working emails with zero cold starts.

---

## Option A: Step-by-Step Free Deployment (Zero Credit Card)

Stack: **Neon** (PostgreSQL) + **Upstash** (Redis) + **Brevo** (Email SMTP) + **Railway Free Plan** (Backend, Worker, Frontend) *(or **Render Free Web Services** for Frontend + Backend)*.

### Step A1 — Create Free PostgreSQL on Neon
1. Sign up at [neon.tech](https://neon.tech) (no credit card required).
2. Create a project (e.g., `hms-demo`, PostgreSQL 16, region nearest your client, e.g., Mumbai / Singapore / Frankfurt).
3. Copy the **Connection String** (`postgresql://<user>:<password>@<host>/<db>?sslmode=require`).

### Step A2 — Create Free Redis on Upstash
1. Sign up at [upstash.com](https://upstash.com) (no credit card required).
2. Click **Create Database** -> choose the same region as Neon -> Free plan.
3. Copy the **`rediss://`** URL (starts with `rediss://default:<password>@<host>:6379`).

### Step A3 — Create Free Email SMTP on Brevo (Optional, for Demo Emails)
1. Sign up at [brevo.com](https://www.brevo.com) (no credit card required, 300 emails/day free).
2. Go to **SMTP & API -> SMTP** and generate an **SMTP Key**.
3. Note:
   - `SMTP_HOST=smtp-relay.brevo.com`
   - `SMTP_PORT=587`
   - `SMTP_SECURE=false`
   - `SMTP_USER=<your Brevo login email>`
   - `SMTP_PASS=<your generated Brevo SMTP key>`

### Step A4 — Generate Strong JWT Secrets & Prepare Razorpay Test Keys
Run in PowerShell/terminal locally:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Save the two outputs for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
In Razorpay Dashboard (**Test Mode**), copy:
- `RAZORPAY_TEST_KEY_ID` (`rzp_test_...`)
- `RAZORPAY_TEST_KEY_SECRET`

### Step A5 — Run Database Migrations & Seed Data (From Your Laptop)
Point your local terminal once at the Neon URL to initialize all tables and default specializations/admin account:
```powershell
$env:NODE_ENV="production"
$env:DATABASE_URL="YOUR_NEON_POSTGRES_URL"
$env:DATABASE_SSL="true"
npm run build:shared
npm --workspace=@hms/backend run build
npx --workspace=@hms/backend knex --knexfile dist/knexfile.js migrate:latest
npx --workspace=@hms/backend knex --knexfile dist/knexfile.js seed:run
```
*(Verify in Neon SQL Editor that tables `users`, `specializations`, `doctors`, `patients`, `appointments`, `payments` exist.)*

### Step A6 — Deploy Services on Railway Free Plan (`$5/mo` Credit, No Card)
Push this repository to GitHub (make sure `.env` files are NOT committed).

1. Go to [railway.com](https://railway.com) -> **Login with GitHub** -> **New Project -> Deploy from GitHub repo** -> select your `HMS` repository.
2. Create **Service 1: `hms-backend`**:
   - **Root Directory**: keep repo root `/` (monorepo workspaces `@hms/shared` + `@hms/backend`).
   - **Build Command**:
     ```bash
     npm ci && npm run build:shared && npm --workspace=@hms/backend run build
     ```
   - **Start Command**:
     ```bash
     npm --workspace=@hms/backend run start
     ```
   - **Networking**: Generate a public Railway domain (e.g., `https://hms-backend-demo.up.railway.app`). Note: Railway injects `PORT`.
   - **Variables**:
     ```env
     NODE_ENV=production
     LOG_LEVEL=info
     TRUST_PROXY_HOPS=1
     DATABASE_URL=<NEON_POSTGRES_URL>
     DATABASE_SSL=true
     DATABASE_SSL_REJECT_UNAUTHORIZED=true
     REDIS_URL=<UPSTASH_REDISS_URL>
     COOKIE_SECURE=true
     CORS_ORIGIN=https://<YOUR_FRONTEND_DOMAIN>
     FRONTEND_URL=https://<YOUR_FRONTEND_DOMAIN>
     JWT_ACCESS_SECRET=<64-hex-access-secret>
     JWT_REFRESH_SECRET=<64-hex-refresh-secret>
     JWT_ACCESS_EXPIRES_IN=15m
     JWT_REFRESH_EXPIRES_IN_DAYS=7
     PASSWORD_RESET_EXPIRES_MINUTES=30
     RAZORPAY_MODE=test
     RAZORPAY_TEST_KEY_ID=<rzp_test_...>
     RAZORPAY_TEST_KEY_SECRET=<test_secret>
     RAZORPAY_TEST_WEBHOOK_SECRET=<your_webhook_secret>
     SMS_PROVIDER=log
     WHATSAPP_PROVIDER=none
     ```
   - **Serverless / App Sleeping**: Enable **App Sleeping** under Service Settings so Railway pauses the container when idle and preserves your `$5` monthly credit.

3. Create **Service 2: `hms-frontend`** (Add Service -> GitHub Repo -> same `HMS` repo):
   - **Build Command**:
     ```bash
     npm ci && npm run build:shared && npm --workspace=@hms/frontend run build
     ```
   - **Start Command**:
     ```bash
     npm --workspace=@hms/frontend run start
     ```
   - **Variables**:
     ```env
     NODE_ENV=production
     NEXT_PUBLIC_API_URL=https://<YOUR_BACKEND_DOMAIN>/api/v1
     NEXT_PUBLIC_APP_NAME=HMS Health
     ```
   - Generate a public domain (e.g., `https://hms-frontend-demo.up.railway.app`), then copy that URL back into `hms-backend`'s `CORS_ORIGIN` and `FRONTEND_URL` variables and redeploy `hms-backend`.

4. *(Optional during live email demos)* Create **Service 3: `hms-worker`** (same `HMS` repo):
   - **Build Command**:
     ```bash
     npm ci && npm run build:shared && npm --workspace=@hms/worker run build
     ```
   - **Start Command**:
     ```bash
     npm --workspace=@hms/worker run start
     ```
   - **Variables**: Copy `worker/.env.production.example` values using Neon `DATABASE_URL` (`DATABASE_SSL=true`), Upstash `REDIS_URL`, Brevo SMTP settings, `RAZORPAY_MODE=test`, and test keys.

5. **Fix Auth Cookies if Using Two Different `*.up.railway.app` / `*.onrender.com` Domains**:
   - Either attach a custom domain (`hms.yourdomain.com` + `api.hms.yourdomain.com`) in Railway/Render networking, **OR** if you do not have a custom domain, update `sameSite: 'lax'` in `backend/src/modules/auth/auth.controller.ts` so cross-site HTTPS subdomains receive cookies (`sameSite: env.COOKIE_SECURE ? 'none' : 'lax'`).

6. **Configure Razorpay Test Webhook**:
   - Razorpay Dashboard (**Test Mode**) -> **Developers -> Webhooks -> Add New Webhook**:
     - **URL**: `https://<YOUR_BACKEND_DOMAIN>/api/v1/payments/webhook/razorpay`
     - **Secret**: `<RAZORPAY_TEST_WEBHOOK_SECRET>`
     - **Events**: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.

> **Alternative without Railway (`Render` + `Neon` + `Upstash`):**
> On [render.com](https://render.com), deploy `hms-backend` and `hms-frontend` as two **Free Web Services** using the exact same Build/Start commands and env vars above (set `PORT=4000` on backend, `PORT=3000` on frontend). Just note that Render has **no free Worker**, and Render free web services sleep after 15 minutes of inactivity (~50s wake-up delay).

---

## Option B: Step-by-Step Always-On Docker Stack (Oracle Cloud Free VM + DuckDNS)

If you want **zero cold starts**, **no cross-domain cookie changes**, **unlimited local Redis**, and **full `@hms/worker` emails**, deploy the repository's existing Docker stack on Oracle Cloud Always Free.

### Step B1 — Provision Free Domain (`DuckDNS`)
1. Go to [duckdns.org](https://www.duckdns.org) -> sign in -> create a free domain (e.g., `hms-client-demo.duckdns.org`).
2. Keep the tab open; you will point it to your VM's public IP in Step B2.

### Step B2 — Provision Oracle Cloud Always Free Ubuntu VM
1. Create an Oracle Cloud Free Tier account ([oracle.com/cloud/free](https://www.oracle.com/cloud/free)).
2. Create an **Always Free** Ubuntu 24.04 VM (`VM.Standard.A1.Flex` 2 OCPU / 12 GB RAM, or `VM.Standard.E2.1.Micro`).
3. In **VCN -> Security List -> Ingress Rules**, open TCP ports **`22`**, **`80`**, and **`443`** (`0.0.0.0/0`).
4. Point `hms-client-demo.duckdns.org` in DuckDNS to your VM's public IPv4 address.

### Step B3 — SSH into VM, Open OS Firewall & Install Docker
```bash
sudo apt-get update && sudo apt-get install -y git curl ca-certificates certbot
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# Open ports 80/443 in Ubuntu iptables if netfilter/iptables blocks them
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save || true
newgrp docker
```

### Step B4 — Clone Repo & Issue Free HTTPS Certificate (Let's Encrypt)
```bash
git clone <YOUR_GITHUB_REPO_URL> hms
cd hms
sudo certbot certonly --standalone -d hms-client-demo.duckdns.org --agree-tos -m <your-email> --non-interactive
```

### Step B5 — Configure Domain & `.env.production` Files
1. Replace `care.example.com` in Nginx config with your DuckDNS domain:
   ```bash
   sed -i 's/care.example.com/hms-client-demo.duckdns.org/g' infrastructure/nginx/hms.conf.template
   ```
2. Create `backend/.env.production` from `backend/.env.production.example`:
   - `DATABASE_URL=postgresql://hms_prod:<STRONG_PG_PASS>@postgres:5432/hms_prod`
   - `DATABASE_SSL=false` *(using internal Docker network Postgres container)*
   - `REDIS_URL=redis://:<STRONG_REDIS_PASS>@redis:6379`
   - `CORS_ORIGIN=https://hms-client-demo.duckdns.org`
   - `FRONTEND_URL=https://hms-client-demo.duckdns.org`
   - `COOKIE_SECURE=true`
   - Distinct 64-char `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`
   - `RAZORPAY_MODE=test` + test keys/webhook secret
3. Create `worker/.env.production` from `worker/.env.production.example`:
   - Same `DATABASE_URL`, `DATABASE_SSL=false`, `REDIS_URL`, Brevo/Resend SMTP credentials, `RAZORPAY_MODE=test` + test keys.
4. Create root `.env` for Docker Compose build args:
   ```env
   POSTGRES_USER=hms_prod
   POSTGRES_PASSWORD=<STRONG_PG_PASS>
   POSTGRES_DB=hms_prod
   REDIS_PASSWORD=<STRONG_REDIS_PASS>
   NEXT_PUBLIC_API_URL=https://hms-client-demo.duckdns.org/api/v1
   NEXT_PUBLIC_APP_NAME=HMS Health
   SSL_CERT_DIR=/etc/letsencrypt
   ```

### Step B6 — Build, Migrate & Launch All Containers
```bash
docker compose -f infrastructure/docker/docker-compose.prod.yml build
docker compose -f infrastructure/docker/docker-compose.prod.yml up -d postgres redis

# Run migrations and seeds inside backend container
docker compose -f infrastructure/docker/docker-compose.prod.yml run --rm backend \
  npx knex --knexfile dist/knexfile.js migrate:latest
docker compose -f infrastructure/docker/docker-compose.prod.yml run --rm backend \
  npx knex --knexfile dist/knexfile.js seed:run

# Verify production config
docker compose -f infrastructure/docker/docker-compose.prod.yml run --rm backend \
  node dist/src/scripts/check-prod-readiness.js

# Start backend, worker, frontend, and HTTPS Nginx
docker compose -f infrastructure/docker/docker-compose.prod.yml up -d backend worker frontend nginx
```

### Step B7 — Set Razorpay Test Webhook & Verify Live Health
1. In Razorpay Dashboard (**Test Mode**), set Webhook URL to:
   `https://hms-client-demo.duckdns.org/api/v1/payments/webhook/razorpay`
2. Verify endpoints in your browser:
   - Health: `https://hms-client-demo.duckdns.org/api/v1/health` -> `"status": "ok"`, `"db": "connected"`
   - Readiness: `https://hms-client-demo.duckdns.org/api/v1/ready` -> `"status": "ready"`, `"redis": "connected"`
   - App UI: `https://hms-client-demo.duckdns.org`

---

## 4. Client Demo Walkthrough Checklist (15 Minutes Before Meeting)

1. Open `/api/v1/ready` in your browser first (wakes up Railway/Render containers if using Option A so the client sees zero cold-start delay).
2. Log into `/admin` *(using the seeded admin credentials from `seed:run`)* and confirm at least 2 approved doctors have future availability schedules.
3. Have a test **Patient** and **Doctor** account ready in two separate browser profiles/incognito windows to demonstrate:
   - Patient discovery -> booking a session -> Razorpay Test Mode Checkout (`rzp_test_...`) -> instant confirmation & receipt.
   - Doctor Live Queue -> marking Arrived / In Consultation / Completed -> real-time Socket.IO update on Patient Queue Tracker without page refresh.
   - Cancellation/Reschedule + Refund tracking + Admin overview.
