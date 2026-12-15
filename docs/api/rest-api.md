# REST API & Realtime Contract (`/api/v1`)

## 1. Module-to-Route Mapping (`backend/src/routes/`)

| Module | Base Path | Key Endpoints | Access / Security |
| :--- | :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | `POST /register/patient`, `POST /register/doctor`, `POST /login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `GET /me` | Rate-limited; HttpOnly JWT cookies |
| **Users / Patients** | `/api/v1/patients` | `GET /me/dashboard`, `GET/PATCH /me/profile`, `GET /me/appointments`, `GET /me/payments`, `GET /me/payments/:id/receipt` | `PATIENT` (own data only) |
| **Public Doctors** | `/api/v1/doctors` | `GET /` (search + filters), `GET /:slug`, `GET /:id/slots?date=YYYY-MM-DD`, `GET /specializations` | Public (`APPROVED` doctors only) |
| **Doctor Portal** | `/api/v1/doctor` | `GET/PUT /profile`, `POST/DELETE /qualifications/:id`, `POST/PATCH/DELETE /services/:id`, `GET /appointments` | `DOCTOR` (own data only) |
| **Availability** | `/api/v1/availability` | `GET/POST /`, `PATCH/DELETE /:id`, `POST /generate-slots` | `DOCTOR` (approved) |
| **Appointments** | `/api/v1/appointments` | `POST /reserve`, `GET /:id`, `POST /:id/cancel`, `POST /:id/reschedule` | `PATIENT` / `DOCTOR` (verified ownership) |
| **Payments** | `/api/v1/payments` | `POST /orders`, `POST /verify`, `POST /reconcile/:appointmentId`, `POST /webhook/razorpay` | `PATIENT` + Razorpay raw-body HMAC webhook |
| **Queue** | `/api/v1/queue` | `GET /doctor/:doctorId/today`, `GET /appointments/:id/position`, `PATCH /doctor/appointments/:id/status`, `PATCH /doctor/state` | `PATIENT` (own) / `DOCTOR` (own) |
| **Notifications** | `/api/v1/notifications` | `GET /`, `PATCH /:id/read`, `PATCH /read-all` | Authenticated user |
| **Admin** | `/api/v1/admin` | `GET /stats`, `GET/PATCH /doctors/:id/approval`, `GET/PATCH /patients`, `CRUD /specializations`, `CRUD /services`, `CRUD /clinics`, `GET /appointments`, `GET /payments`, `POST /refunds`, `GET /audit-logs`, `GET/PATCH /issues` | `ADMIN` only |

## 2. Socket.IO Realtime Events
- Rooms: `doctor:{doctorId}:queue:{YYYY-MM-DD}`, `user:{userId}:notifications`, `appointment:{appointmentId}`
- Handshake authenticates using the `HttpOnly` access cookie and checks room authorization before joining.
- Events emitted: `queue:updated`, `appointment:status_changed`, `notification:new`.
