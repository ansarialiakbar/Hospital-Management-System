# Doctor Appointment Booking Platform (HMS)

Full-stack Doctor Appointment Booking Platform built with **Next.js**, **Node.js + Express**, **PostgreSQL + Knex.js**, **BullMQ + Redis**, **Socket.IO**, and **Razorpay**.

## Project Structure

- `frontend/` — Next.js (App Router) + TypeScript + Tailwind CSS
- `backend/` — Express.js + TypeScript + Knex.js + Socket.IO REST API
- `worker/` — BullMQ + Redis background workers (notifications, booking hold expiry, payment reconciliation)
- `shared/` — Shared TypeScript types and Zod validation schemas
- `infrastructure/` — Docker Compose and Redis configuration (`noeviction` + AOF)
- `docs/` — Architecture, API, and PostgreSQL schema documentation

## Documentation

- [System Architecture](docs/architecture/system-architecture.md)
- [Database Schema & Business Rules](docs/database/schema.md)
- [REST API & Realtime Contract](docs/api/rest-api.md)
