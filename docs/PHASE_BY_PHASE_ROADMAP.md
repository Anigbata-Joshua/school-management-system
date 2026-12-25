# School Management System — Phase-by-Phase Build Roadmap

**Stack:** Node.js (ESM) · Express 5 · MySQL 8+ (InnoDB) · Prisma ORM · Zod · JWT · Paystack (NGN, live)  
**Architecture Reference:** [BACKEND_ARCHITECTURE_PLAN.md](./BACKEND_ARCHITECTURE_PLAN.md)

Every phase below is sized to be built, tested, and merged as **one clean Git branch and pull request**. Each phase ends with a concrete **Done When** gate so nothing fragile leaks into the next phase.

---

## Roadmap Overview

```mermaid
flowchart LR
    P0["Phase 0: Repo & MySQL Setup"] --> P1["Phase 1: Core Architecture"]
    P1 --> P2["Phase 2: Auth & RBAC"]
    P2 --> P3["Phase 3: School Setup & People"]
    P3 --> P4["Phase 4: Attendance & Scores"]
    P4 --> P5["Phase 5: Publishing & Report Cards"]
    P3 --> P6["Phase 6: Fees & Paystack Live"]
    P5 --> P7["Phase 7: Tests, Deploy & Go-Live"]
    P6 --> P7
```

> **Tip:** Phases 4–5 (academics) and Phase 6 (fees) both depend only on Phase 3. Build them sequentially if solo (recommended order: **0 → 1 → 2 → 3 → 4 → 5 → 6 → 7**), or in parallel if working with a teammate.

| Phase | Branch | Core Deliverable | Main Risk Prevented |
| :--- | :--- | :--- | :--- |
| **Phase 0** | `chore/mysql-prisma-setup` | Dependencies, `prisma/` init, env template, MySQL 8 connection | Wrong ORM/DB wiring before code starts |
| **Phase 1** | `feat/core-architecture` | `src/app.js`, `src/server.js`, `config/`, `errors/`, `utils/`, `middlewares/` | Inconsistent errors, leaks, messy controllers |
| **Phase 2** | `feat/auth-rbac` | `User`, `RefreshToken`, JWT login (`admissionNumber`/email), role guards | Unauthorized data access across roles |
| **Phase 3** | `feat/school-setup` | Sessions, terms, classes, streams, subjects, enrollments, grade scale, people | Bad relationships & double enrollments |
| **Phase 4** | `feat/daily-academics` | Bulk attendance (`classTeacher`/`admin`) & bulk CA/exam scores | Timezone duplicates & wrong-teacher edits |
| **Phase 5** | `feat/results-report-cards` | Term publish, frozen report cards, cumulative Term 3, promotion, audit log | Retroactive grade tampering |
| **Phase 6** | `feat/fees-paystack` | Invoices, Paystack checkout, `Paystack-Signature` webhook, SSE, receipts, reports | Double-credits, lost webhooks, float bugs |
| **Phase 7** | `chore/testing-and-launch` | Unit/integration tests, OpenAPI docs, deploy, Paystack live smoke test | Production surprises with real money |

---

## Phase 0 — Repository & MySQL Environment Setup
- **Branch:** `chore/mysql-prisma-setup`
- **Goal:** Prepare a clean ESM project wired to MySQL 8+ (InnoDB) with Prisma ORM, removing MongoDB/Mongoose and unused packages.
- **Work Breakdown:**
  1. Remove `mongoose` and unused `express-handlebars` from `package.json`.
  2. Install runtime dependencies: `@prisma/client`, `zod`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, structured logger (e.g. `pino` + `pino-http`), and `cookie-parser` (if using HttpOnly refresh/SSE cookies).
  3. Install dev dependencies: `prisma`, `eslint`, formatter, test runner (e.g. `vitest` or Node test runner + `supertest`).
  4. Verify latest Prisma version's MySQL driver adapter configuration for Node ESM before writing the first migration.
  5. Initialize `prisma/` (`schema.prisma` targeting MySQL, initial empty connection test) and create `.env.example` documenting `PORT`, `NODE_ENV`, `DATABASE_URL`, `CORS_ORIGINS`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_BASE_URL`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`.
  6. Add `package.json` scripts: `start`, `dev`, `lint`, `test`, `db:generate`, `db:migrate`, `db:deploy`, `db:seed`, `db:studio`.
  7. Confirm local MySQL 8+ (InnoDB) or cloud dev MySQL database is reachable and supports UTF8MB4 (`utf8mb4_unicode_ci`).
- **Done When:**
  - `mongoose` and `express-handlebars` are gone.
  - Prisma connects cleanly to MySQL using `DATABASE_URL` from `.env`.
  - `.env` is ignored by Git and `.env.example` is committed.

---

## Phase 1 — Core Architecture Foundation
- **Branch:** `feat/core-architecture`
- **Goal:** Build the reusable backend skeleton (`src/app.js`, `src/server.js`, `config/`, `errors/`, `utils/`, `middlewares/`) before adding domain endpoints.
- **Files Created:**
  - `src/app.js` — Express 5 wiring (security headers, CORS allowlist, request ID/logger, raw-body hook slot for `/webhooks/paystack`, JSON parser with body cap, `/health`, `/api/v1` router, `404` handler, global error handler). Does **not** call `listen`.
  - `src/server.js` — Bootstraps env validation → DB connect → HTTP server listen → background job slot → graceful shutdown (`SIGTERM`, `SIGINT`, `unhandledRejection`, `uncaughtException`).
  - `src/config/env.js`, `src/config/db.js`, `src/config/constants.js`, `src/config/logger.js`
  - `src/errors/AppError.js`, `src/errors/httpErrors.js`, `src/errors/errorHandler.js` (maps Prisma `P2002`, `P2025`, `P2003`, `P2000`/`P2006`, `P2034`, Zod errors, JWT errors, upstream `502`, generic `500`)
  - `src/utils/apiResponse.js` (with `BigInt`-safe JSON handling), `src/utils/pagination.js`, `src/utils/date.js` (Africa/Lagos `YYYY-MM-DD`), `src/utils/money.js` (whole-kobo guards), `src/utils/password.js`, `src/utils/jwt.js`, `src/utils/crypto.js`, `src/utils/withTransaction.js`, `src/utils/counter.js` (interface ready for Phase 6), `src/utils/sseRegistry.js` (interface ready for Phase 6)
  - `src/middlewares/requestId.js`, `src/middlewares/validate.js`, `src/middlewares/rateLimit.js`, `src/middlewares/notFound.js`
  - `src/routes/index.js`
- **Endpoints Delivered:**
  - `GET /health` (returns app status + MySQL ping status + request ID)
- **Done When:**
  - Starting `src/server.js` fails fast if any required env var is missing.
  - Unknown route returns standard `404` JSON envelope with `requestId`.
  - Invalid request body/query hits Zod middleware and returns standard `400` JSON envelope.
  - `src/app.js` can be imported in a test file without binding a port.

---

## Phase 2 — Authentication, RBAC & Account Management
- **Branch:** `feat/auth-rbac`
- **Goal:** Establish secure identity, login flows, rotating refresh tokens, and role-based access control. **No public registration — Admin creates all accounts.**
- **Prisma Tables & Migration:**
  - `User` (`id`, `loginId` unique, nullable unique `email`, `passwordHash`, `role` enum: `ADMIN | TEACHER | BURSAR | PARENT | STUDENT`, `isActive`, `passwordChangedAt`, `lastLoginAt`, timestamps)
  - `RefreshToken` (`id`, `userId` FK → `User` with `CASCADE`, `tokenHash` unique, `expiresAt`, `revokedAt`, `createdAt`)
  - `SequenceCounter` (`key` PK, `seq` BIGINT) — reusable for admission numbers, invoices, and receipts
- **Files Created:**
  - `src/middlewares/authenticate.js` (verifies access JWT, confirms active user & `passwordChangedAt`)
  - `src/middlewares/authorize.js` (`requireRole(...)` + reusable ownership check stubs)
  - `src/modules/auth/` (`auth.validator.js`, `auth.service.js`, `auth.controller.js`, `auth.routes.js`)
  - `src/modules/users/` (`users.validator.js`, `users.service.js`, `users.controller.js`, `users.routes.js`)
  - `prisma/seed.js` (idempotent Admin account seed)
- **Endpoints Delivered (`/api/v1`):**
  - `POST /auth/login` (accepts `loginId` = `admissionNumber` for students or lowercase `email` for staff/parents + `password`)
  - `POST /auth/refresh` (rotates hashed refresh token, rejects revoked/expired tokens)
  - `POST /auth/logout` (revokes current refresh token)
  - `PATCH /auth/change-password` (verifies current password, updates `passwordChangedAt`, revokes all existing refresh tokens)
  - `GET /auth/me` (returns authenticated user profile without `passwordHash`)
  - `PATCH /users/:id/status` (Admin activate/deactivate account)
- **Key Rules:**
  - Rate-limit `/auth/login` strictly.
  - Never expose `passwordHash` in any response (`select` projection required everywhere).
  - Deactivated users (`isActive = false`) are immediately blocked on authenticated routes.
- **Done When:**
  - Seeded Admin logs in, refreshes token, hits protected route, logs out (old refresh token rejected), and changes password (old tokens rejected).
  - Student login works with `admissionNumber` and no email; non-Admin cannot create users or deactivate accounts (`403`).

---

## Phase 3 — School Structure & People Setup
- **Branch:** `feat/school-setup`
- **Goal:** Model the complete Nigerian secondary school structure (JSS/SS, 3 terms, ~12 subjects, general/science/art streams) and link Admins, Teachers, Parents, and Students.
- **Prisma Tables & Migration:**
  - `Session` (`name` unique, `startDate`, `endDate`, `isCurrent`)
  - `Term` (`sessionId`, `name`/`number` 1–3, `startDate`, `endDate`, `feeDeadline` `@db.Date`, `caMax` default 40, `examMax` default 60, `minPartPaymentKobo` `BIGINT`, `isCurrent`, `resultsPublished`, `publishedAt`, unique `(sessionId, number)`)
  - `ClassRoom` (`name`, `level` JSS1–SS3, `stream` GENERAL/SCIENCE/ART, nullable `classTeacherId` → `Teacher`)
  - `Subject` (`name`, `code` unique uppercase, `stream` GENERAL/SCIENCE/ART, `levelGroup` JSS/SS/BOTH)
  - `SubjectAssignment` (`classRoomId`, `subjectId`, `teacherId`, `termId`, unique `(classRoomId, subjectId, termId)`)
  - `Teacher` (`userId` unique, `fullName`, `phone` unique)
  - `Parent` (`userId` unique, `fullName`, `phone` unique)
  - `Student` (`userId` unique, `admissionNumber` unique, `firstName`, `lastName`, `gender`, `dob` `@db.Date`)
  - `StudentParent` (`studentId`, `parentId`, `relationship`, unique `(studentId, parentId)`)
  - `Enrollment` (`studentId`, `classRoomId`, `termId`, `status`, unique `(studentId, termId)`)
  - `GradeScale` (`minScore`, `maxScore`, `grade`, `remark`)
- **Modules Created:**
  - `src/modules/academics/` (sessions, terms, classrooms, subjects, subject assignments, enrollments, grade scale)
  - `src/modules/students/`, `src/modules/teachers/`, `src/modules/parents/`
  - Cleanly retires old Mongoose `models/`, `controllers/`, `routes/`, `config/school.database.js`, and root `index.js`.
- **Endpoints Delivered (`/api/v1`, Admin writes; scoped reads):**
  - CRUD + activate for `/sessions`, `/terms`, `/classes`, `/subjects`, `/subject-assignments`, `/grade-scale`
  - CRUD + deactivate + parent linking for `/students`, `/teachers`, `/parents`, `/enrollments`
  - Bulk student enrollment helper for promoting/enrolling a class into the next term
- **Key Rules:**
  - Switching `isCurrent` on `Session` or `Term` runs inside `prisma.$transaction` (only one current row at a time).
  - Grade scale bands must cover `0–100` with zero gaps or overlaps.
  - Validate subject stream/level compatibility when creating `SubjectAssignment` (JSS gets `general` + `jss`/`both`; SS gets `general` + matching `stream` + `ss`/`both`).
  - Auto-generate `admissionNumber` via `SequenceCounter` when not provided.
  - Strict DOB validation (rejects invalid/future dates and underage edge cases) and duplicate email/phone checks return clean `409`.
- **Done When:**
  - Admin can create a session, 3 terms, JSS/SS classes, ~12 subjects, grade scale, teachers, parents, students (linked to parents), subject assignments, and term enrollments.
  - Duplicate enrollment in the same term or duplicate `(classRoom, subject, term)` assignment fails cleanly with `409`.
  - Empty list endpoints return `200` with `data: []` and pagination metadata.

---

## Phase 4 — Daily Academic Operations (Attendance & Scores)
- **Branch:** `feat/daily-academics`
- **Goal:** Power daily classroom workflows with strict teacher ownership and timezone-safe uniqueness.
- **Prisma Tables & Migration:**
  - `Attendance` (`studentId`, `classRoomId`, `date` `@db.Date`, `status`: `PRESENT | ABSENT | LATE | EXCUSED`, `recordedById` → `User`, unique `(studentId, date)`)
  - `Score` (`studentId`, `assignmentId` → `SubjectAssignment`, `ca` int, `exam` int, `total` int, `grade` string, `updatedById` → `User`, unique `(studentId, assignmentId)`)
- **Modules Created:**
  - `src/modules/attendance/`
  - `src/modules/scores/`
- **Endpoints Delivered (`/api/v1`):**
  - `POST /attendance/bulk` (`classTeacher` of that class or `admin` only; upserts whole class roster for one `YYYY-MM-DD` date)
  - `GET /attendance/class/:classRoomId` (filter by `date` or date range)
  - `GET /attendance/student/:studentId` (self for student, linked child for parent, class teacher, or admin; includes term attendance totals)
  - `POST /scores/bulk` (assigned `SubjectAssignment.teacher` or `admin` only; validates `0 <= ca <= term.caMax` and `0 <= exam <= term.examMax`, computes `total` and `grade` from active `GradeScale`)
  - `GET /scores/assignment/:assignmentId` (teacher/admin only while term is unpublished)
- **Key Rules:**
  - **Only `classTeacher` and `admin`** can mark daily attendance — subject teachers get `403`.
  - Verify every student in a bulk attendance or bulk score request is actually enrolled in that class/term.
  - **Reject score edits** if `term.resultsPublished === true` (`409` / locked).
  - **Hide scores completely** from students and parents until the term is published.
- **Done When:**
  - Marking attendance twice on the same `YYYY-MM-DD` updates cleanly without duplicate rows.
  - Non-class-teacher gets `403` on attendance; unassigned teacher gets `403` on scores.
  - Out-of-range CA (`> 40`) or Exam (`> 60`) returns `400`; editing after publish returns `409`.

---

## Phase 5 — Term Publishing, Report Cards & Promotion
- **Branch:** `feat/results-report-cards`
- **Goal:** Freeze immutable term report cards on publish, build the **cumulative 3-term Term 3 report card**, log post-publish amendments, and support end-of-session promotions.
- **Prisma Tables & Migration:**
  - `ReportCard` (`studentId`, `termId`, `className`, `term1Average`, `term2Average`, `term3Average`, `sessionAverage`, `daysPresent`, `daysAbsent`, `daysLate`, `daysExcused`, `teacherRemark`, `adminRemark`, `promotionStatus`, `publishedAt`, `publishedById`, unique `(studentId, termId)`)
  - `ReportCardItem` (`reportCardId`, `subjectCode`, `subjectName`, `ca`, `exam`, `total`, `grade`, `remark`, nullable `term1Total`, `term2Total`, `term3Total`, nullable `annualAverage`, unique `(reportCardId, subjectCode)`)
  - `AuditLog` (`id`, `actorId`, `action`, `entityType`, `entityId`, `beforeJson`, `afterJson`, `reason`, `approvedById`, `createdAt`)
- **Modules Created:**
  - `src/modules/reportCards/`
  - `src/modules/audit/` (Admin read-only audit log endpoint)
- **Endpoints Delivered (`/api/v1`):**
  - `POST /terms/:termId/publish` (Admin only; atomic transaction that validates grade scale, generates frozen `ReportCard` + `ReportCardItem` snapshots for all enrolled students, flips `term.resultsPublished = true`)
  - `GET /report-cards/:studentId/:termId` (Student self, linked Parent, Admin, class teacher; returns `404`/`403` while unpublished for students/parents)
  - `PATCH /report-cards/:id/amend` (Admin only; requires `reason`; updates snapshot + recalculates averages/grades + writes `AuditLog`)
  - `PATCH /enrollments/:id/promote` (Admin only; sets `promotionStatus` and logs to `AuditLog`)
  - `GET /audit-logs` (Admin only, paginated & filterable)
- **Cumulative Term 3 Logic:**
  - Reads student's frozen Term 1 and Term 2 `ReportCardItem` rows for the same `Session` + current Term 3 scores.
  - Per subject: `annualAverage` divides **only by the number of terms where a score exists** (so transfer students joining in Term 2/3 are not penalized with zeros).
  - Overall: stores `term1Average`, `term2Average`, `term3Average`, and `sessionAverage`, plus combined annual attendance totals.
- **Done When:**
  - Editing `GradeScale` or a `Subject` name after publishing does **not** alter published report cards.
  - Term 3 report card accurately averages 3 terms (and 2 terms for a Term 2 transfer student).
  - Post-publish amendment creates a complete before/after `AuditLog` entry with actor and reason.

---

## Phase 6 — Fees, Invoices & Live Paystack Payments
- **Branch:** `feat/fees-paystack`
- **Goal:** Ship a ledger-safe, real-money NGN school fee system backed by MySQL InnoDB transactions and live Paystack integration.
- **Prisma Tables & Migration:**
  - `FeeItem` (`termId`, `level`, `stream` optional `ALL | SCIENCE | ART`, `name`, `amountKobo` `BIGINT`)
  - `Invoice` (`invoiceNumber` unique, `studentId`, `termId`, `totalKobo` `BIGINT`, `paidKobo` `BIGINT`, `overpaidKobo` `BIGINT`, `status`: `UNPAID | PARTIAL | PAID | VOIDED`, `flaggedForBursar`, `issuedById`, unique `(studentId, termId)`)
  - `InvoiceItem` (`invoiceId`, `name`, `amountKobo` `BIGINT`) — frozen copy from `FeeItem`
  - `Payment` (`invoiceId`, `reference` unique, nullable unique `receiptNumber`, `method`: `PAYSTACK | CASH | BANK_TRANSFER | REFUND | DISPUTE`, nullable `channel`, `requestedAmountKobo` `BIGINT`, `feeKobo` `BIGINT`, `grossAmountKobo` `BIGINT`, `currency` `'NGN'`, `status`: `PENDING | SUCCEEDED | FAILED | CANCELLED | ADJUSTED`, nullable `paidAt`, nullable `recordedById`, nullable unique `proofReference`, `notes`)
  - `WebhookEvent` (`dedupeKey` unique, `eventType`, `reference`, `payloadJson`, `status`: `RECEIVED | PROCESSED | FAILED`, `attempts`, `lastError`, `processedAt`)
- **Files Created:**
  - `src/integrations/paystack.client.js` (Initialize & Verify Transaction with timeout + safe error mapping)
  - `src/modules/fees/` (fee items, invoices, payments, receipts, reports)
  - `src/modules/webhooks/paystack.webhook.js` (mounted in `src/app.js` **before** `express.json()` with raw body parser)
  - `src/jobs/reconcilePayments.js` (verifies stale pending Paystack payments + retries failed `WebhookEvent` rows)
- **Endpoints Delivered (`/api/v1` + webhook):**
  - Bursar/Admin: CRUD `/fee-items`, `POST /invoices/issue-bulk`, `POST /invoices/:id/manual-payments`, `POST /payments/:id/refund`, `GET /reports/debtors`, `GET /reports/collections`
  - Parent (linked child only) + Bursar/Admin: `GET /invoices`, `GET /invoices/:id`, `GET /payments/:reference/receipt`
  - Parent (linked child only): `POST /invoices/:id/pay`, `POST /payments/:reference/verify`, `GET /payments/:reference/stream` (SSE)
  - Public (signature-protected): `POST /webhooks/paystack`
- **Critical Safety Checks:**
  - Verify **`Paystack-Signature`** (`t=...,v1=whk_...:...`) using `PAYSTACK_WEBHOOK_SECRET` (`whsec_...`) over the **exact raw body**; reject timestamps older than **300s**; constant-time compare; handle `whk_` key IDs for key rotation.
  - Save `WebhookEvent` durably, return `200` immediately, then process asynchronously (plus retry job safety net).
  - Verify Transaction asserts `status === 'success'`, exact `reference`, `currency === 'NGN'`, and `requested_amount === payment.requestedAmountKobo`. Store `feeKobo` and `grossAmountKobo` separately (with Paystack **Pass fees to customers** enabled).
  - Part payment must be `>= term.minPartPaymentKobo` **or** equal to the exact remaining balance when remaining balance `< minPartPaymentKobo`, and `<= balance`.
  - Settlement runs inside `prisma.$transaction` with InnoDB row locking on the `Invoice` row. Concurrent overpayment keeps the real collected payment, sets balance to `0`, records `overpaidKobo`, and flags `flaggedForBursar = true`.
  - Never delete or edit succeeded payments; refunds and disputes insert new adjustment rows and log to `AuditLog`.
  - Compute `isOverdue` dynamically whenever `lagosToday > term.feeDeadline && paidKobo < totalKobo` (no late fee).
  - SSE stream verifies ownership (cookie/short-lived token/fetch-stream), sends current final state immediately if already settled, and sends ~25s heartbeats while pending.
- **Done When:**
  - Test-mode Paystack payment succeeds, fails, survives duplicate webhook delivery (credited **once**), recovers missed webhook via reconciliation job, flags concurrent overpayment properly, and issues unique receipt numbers.
  - Manual cash/bank entries reuse the exact same settlement service and reject duplicate `proofReference`.
  - Debtors and collections reports reconcile to the exact kobo.

---

## Phase 7 — Testing, Documentation, Deployment & Paystack Go-Live
- **Branch:** `chore/testing-and-launch`
- **Goal:** Harden, document, deploy on HTTPS + managed MySQL 8, and safely flip Paystack live.
- **Checklist:**
  1. **Unit tests:** Grade scale lookup, Term 3 cumulative math (including transfer student with missing Term 1), `money.js` kobo/`BigInt` formatting, `date.js` Lagos calendar date, `Paystack-Signature` verification (valid, tampered body, stale >300s, unknown key ID), part-payment min/exact-balance rules.
  2. **Integration tests (dedicated MySQL test DB):** Full RBAC matrix (every role against protected routes), parent child-ownership isolation, classTeacher vs subjectTeacher attendance block, unpublished score hiding, Term publish lock & immutable snapshot, concurrent/duplicate Paystack webhook idempotency, manual payment + refund reconciliation.
  3. **API docs & hygiene:** OpenAPI/Swagger spec documenting all `/api/v1` endpoints, error codes, and webhook contract; `README.md` with local setup & migration instructions; lint clean.
  4. **Production deploy:** Managed **MySQL 8+ (InnoDB)** with TLS and automated daily backups → run `prisma migrate deploy` → HTTPS termination → environment secrets configured (never committed).
  5. **Paystack Go-Live Gate:**
     - School account KYC verified + **education pricing** confirmed + **Pass fees to customers** verified working with education pricing.
     - Separate test & live webhook URLs, API keys, and `whsec_` secrets configured.
     - All 5 test-mode scenarios passed (success, failure, duplicate webhook, missed webhook, concurrent overpayment).
     - Switch to live keys → make **one small real payment**, verify receipt/invoice/SSE/webhook → **refund it** and verify invoice balance restores properly.
- **Done When:**
  - Automated test suite & linter pass, production health check is green over HTTPS, and the live payment + refund smoke test reconciles cleanly.
