# School Management System — Final Backend Architecture & Walkthrough (MySQL + Prisma)

> **Scope note:** This document contains **no code**. It locks in all your decisions for the **Nigerian secondary school backend (JSS & SS, 3 terms, ~12 subjects across general/science/art, NGN, Paystack, Express 5 + MySQL 8 + Prisma ORM JSON API)** and defines the clean folder structure, utility/error files, `app.js` vs `server.js` split, relational schema, and engineering standards.

---

## 1. Locked-In Decisions & Scope

| Decision | Final Rule |
| :--- | :--- |
| **Database & ORM** | **MySQL 8+ (InnoDB)** with **Prisma ORM** (replacing MongoDB/Mongoose). Gives strict foreign keys, native ACID transactions without needing a replica set, versioned SQL migrations, and clean relational modeling for classes, scores, report cards, invoices, and payments. |
| **Student Login** | Students log in with **`admissionNumber` + password** (personal email is optional/nullable). Staff & parents log in with **email + password**. All accounts are created by Admin (no public registration). |
| **Daily Attendance** | Marked **once per day per student** by the class's **`classTeacher`** or **`admin`** only (subject teachers cannot mark daily attendance). Stored as a pure SQL `DATE` (`YYYY-MM-DD`) in Africa/Lagos calendar context. |
| **Term 3 Report Card** | **Cumulative across all 3 terms** — shows Term 1, Term 2, and Term 3 scores/averages alongside the annual cumulative average used by Admin for promotion. Missing earlier terms (e.g. a mid-session transfer student) are excluded from the divisor rather than treated as `0`. |
| **Subjects & Grading** | ~12 subjects across `general`, `science`, `art` with `levelGroup` (`jss`, `ss`, `both`). CA out of `40` + Exam out of `60` (both configurable). Single editable grade scale. Scores stay hidden until Admin publishes the term. |
| **Payments** | Live **Paystack** (NGN, whole kobo, `Pass fees to customers` on, credit `requested_amount`, `Paystack-Signature` with `whsec_` over raw body, SSE real-time status, part payments above bursar minimum, no late fee, reconciliation job, immutable entries). |
| **Out of Scope** | Clubs, sports, houses, excursions, events, notifications inbox, conduct, leave requests, timetables, rooms/seating/invigilation, malpractice, rubrics/submissions/file storage, moderation chain, class ranking stats, resit engine, PDF verification codes, demo gateway, installments, discounts, late fees. |

---

## 2. Clean Architecture Folder Layout

Every request flows in one predictable direction:
**Route → Middleware (Auth / Role / Validate) → Controller (HTTP only) → Service (Business rules + Prisma transactions) → Prisma Client (MySQL InnoDB)**

| Path | Responsibility (No Business Logic Leakage) |
| :--- | :--- |
| `prisma/schema.prisma` | Single source of truth for all MySQL tables, enums, relations, foreign-key `onDelete` rules (`RESTRICT` for academic/financial history, `CASCADE` only for owned rows like `RefreshToken`), composite unique indexes, and query indexes. |
| `prisma/migrations/` | Version-controlled SQL migration history. Use `migrate dev` locally and `migrate deploy` in staging/production; never hand-edit already-applied migrations. |
| `prisma/seed.js` | Idempotent seed script creating the initial Admin account (plus optional dev session, 3 terms, default grade scale, and sample classes/subjects). |
| `src/app.js` | Builds and exports the Express 5 app (never calls `listen` or connects to MySQL). Registers security middleware, **Paystack raw-body webhook route before JSON parsing**, `express.json` with body limit, request logging, `/health`, `/api/v1` router, `404` handler, and global error handler. |
| `src/server.js` | Process entry point only: validates env config, verifies MySQL connection, starts the HTTP server, starts background reconciliation jobs, and handles graceful shutdown (`SIGTERM`, `SIGINT`, `unhandledRejection`, `uncaughtException`) including `prisma.$disconnect()`. |
| `src/config/env.js` | Loads and validates all environment variables **once** using Zod at startup; fails fast if required secrets (`DATABASE_URL`, JWT secrets, Paystack keys) are missing or malformed. |
| `src/config/db.js` | Exports the singleton **Prisma Client** instance (with query/error logging hooks wired to the structured logger), a `connectDB()` health check, and `disconnectDB()`. |
| `src/config/constants.js` | Single source of truth for shared enums/constants matching `schema.prisma` (`ROLES`, `STREAMS`, `LEVELS`, `LEVEL_GROUPS`, `ATTENDANCE_STATUS`, `INVOICE_STATUS`, `PAYMENT_STATUS`, `PAYMENT_METHODS`, `CURRENCY = 'NGN'`). |
| `src/config/logger.js` | Structured logger (JSON in production, readable in dev) with redaction for passwords, tokens, cookies, and authorization headers. |
| `src/errors/AppError.js` | Base operational error class holding `statusCode`, `code` (machine-readable string like `INVOICE_ALREADY_PAID`), `details`, and `isOperational` flag. |
| `src/errors/httpErrors.js` | Thin named subclasses/factories: `BadRequestError` (`400`), `UnauthorizedError` (`401`), `ForbiddenError` (`403`), `NotFoundError` (`404`), `ConflictError` (`409`), `UnprocessableError` (`422`), `TooManyRequestsError` (`429`). |
| `src/errors/errorHandler.js` | Centralized Express 5 error middleware converting **Prisma errors** (`P2002` unique violation → `409`, `P2025` record not found → `404`, `P2003` foreign key violation → `400`/`409`, `P2000`/`P2006` invalid input → `400`, `P2034` deadlock/write conflict → `409`), Zod errors → `400`, JWT errors → `401`, Paystack upstream failures → `502`, and unknown bugs → safe generic `500` (stack logged internally, never leaked). |
| `src/utils/apiResponse.js` | Unified JSON success and paginated response helpers (also safely handles any `BigInt` kobo fields so `JSON.stringify` never throws). |
| `src/utils/pagination.js` | Parses and caps `page`, `limit` (e.g., max `100`), and allowlisted `sort` columns; builds Prisma `skip`/`take`/`orderBy` + standard response metadata. |
| `src/utils/date.js` | Computes the current **Africa/Lagos** calendar date (`YYYY-MM-DD`) consistently for MySQL `DATE` columns (`attendance.date`, `term.feeDeadline`, `student.dob`) so timezone shifts never break unique constraints or deadline checks. |
| `src/utils/money.js` | Whole-kobo integer validation, safe `BigInt`/integer arithmetic, `NGN` display formatting, and balance/overpayment computation (never floats or `DOUBLE`). |
| `src/utils/password.js` | Bcrypt hash and compare helpers with consistent salt rounds. |
| `src/utils/jwt.js` | Signs/verifies access and refresh tokens with separate secrets, expirations, and issuer/audience claims. |
| `src/utils/crypto.js` | Constant-time comparison, secure random reference/token generators, SHA-256 hashing (for stored refresh tokens), and Paystack `Paystack-Signature` verification helper. |
| `src/utils/counter.js` | Atomic sequential ID generator backed by the `SequenceCounter` MySQL table inside transactions (`INV-2026-T1-00042`, `RCP-2026-000184`, `SCH-2026-0001`). |
| `src/utils/withTransaction.js` | Reusable wrapper around `prisma.$transaction` with sensible timeout/maxWait defaults and optional retry on transient MySQL deadlock (`P2034`). |
| `src/utils/sseRegistry.js` | Lightweight in-memory registry for active Server-Sent Events streams keyed by payment `reference`, with heartbeat interval and clean disconnect teardown. |
| `src/middlewares/authenticate.js` | Extracts and verifies JWT, loads minimal active `User` state from Prisma, checks `isActive` and `passwordChangedAt`, attaches `req.user`. |
| `src/middlewares/authorize.js` | Role guard (`requireRole(...)`) and reusable ownership helpers (class teacher check, subject teacher check, parent→linked-child check via `StudentParent`, student→self check). |
| `src/middlewares/validate.js` | Generic Zod validation middleware validating `body`, `params`, and `query` (including UUID/CUID ID formats) and stripping unknown fields before controllers run. |
| `src/middlewares/rateLimit.js` | General API limiter plus stricter limiter on `/auth/login` and `/invoices/:id/pay`. |
| `src/middlewares/requestId.js` | Attaches correlation ID to every request, logs latency/status, and includes it in error responses. |
| `src/middlewares/notFound.js` | Converts unmatched routes into a standard `NotFoundError` (`404`). |
| `src/modules/<domain>/` | One self-contained folder per domain (`auth`, `users`, `academics`, `students`, `teachers`, `parents`, `attendance`, `scores`, `reportCards`, `fees`, `webhooks`, `audit`), each containing: `*.validator.js`, `*.service.js`, `*.controller.js`, `*.routes.js` (schemas live centrally in `prisma/schema.prisma`, optionally paired with lightweight query/select constants per module). |
| `src/integrations/paystack.client.js` | Isolated HTTP wrapper around Paystack's Initialize Transaction and Verify Transaction endpoints with timeouts, safe error mapping, and `PAYSTACK_SECRET_KEY`. |
| `src/jobs/reconcilePayments.js` | Scheduled background worker that verifies old pending Paystack payments and retries unprocessed `WebhookEvent` rows with bounded retries. |
| `src/routes/index.js` | Aggregates and mounts all `/api/v1` module routers cleanly in one place. |
| `tests/` | `unit/` (scores, Term 3 cumulative math, money/balance, date normalization, Paystack signature verification) and `integration/` (importing `src/app.js` against a dedicated MySQL test database). |

Root-level hygiene files: `.env.example`, `.gitignore`, `eslint.config.*` / formatting config, `README.md` (MySQL setup, `prisma migrate`, and Paystack webhook test steps), and `package.json` scripts (`start`, `dev`, `test`, `lint`, `db:migrate`, `db:deploy`, `db:seed`, `db:studio`).

---

## 3. Core Backend Best Practices (MySQL + Prisma Specifics)

- **Thin controllers, thick services:** Controllers never call Prisma directly — they pass validated inputs to services and format outputs with `apiResponse`. Services own business rules, ownership checks, and `$transaction` calls.
- **Explicit `select` projections:** Always exclude `passwordHash` by default via Prisma `select` projections (there is no Mongoose `select: false` schema option — never return raw `user` rows without explicitly omitting `passwordHash`).
- **Primary key strategy:** Use **UUID or CUID string IDs** for public-facing tables (`students`, `teachers`, `parents`, `invoices`, `payments`, `report_cards`) to avoid leaking record counts or making IDs guessable in URLs. Keep `INT` auto-increment only for internal tables if desired (e.g. `audit_logs`, `webhook_events`).
- **Dates & timezones:** Use MySQL **`DATE`** (`@db.Date`) for calendar-day fields (`attendance.date`, `student.dob`, `term.feeDeadline`) and **`DATETIME(3)`** (UTC) for exact instants (`createdAt`, `paidAt`, `publishedAt`). This avoids midnight drift on `(studentId, date)` attendance uniqueness.
- **Whole kobo & `BigInt` safety:** Store money in **`BIGINT`** columns in kobo (never `FLOAT`/`DOUBLE`/`DECIMAL` for arithmetic) to eliminate rounding errors and integer overflow on school-wide reports. Remember: native JavaScript `JSON.stringify` throws on `BigInt`, so normalize kobo totals cleanly inside `apiResponse` / `money.js` (e.g. safe `Number` for NGN values well below `Number.MAX_SAFE_INTEGER` or documented string convention).
- **Single-active `isCurrent` rule:** MySQL does not support PostgreSQL-style partial unique indexes. Enforce "only one active `Session` and one active `Term`" inside a Prisma transaction (clear previous `isCurrent`, set new `isCurrent`) so two terms can never be current at once.
- **Delete protection (`RESTRICT` vs `CASCADE`):** Use `onDelete: Restrict` on financial, enrollment, score, and report-card foreign keys so historical records can never be accidentally wiped; deactivate accounts with `isActive = false` instead of deleting them.
- **Concurrency on payments:** Inside `prisma.$transaction`, use conditional updates or InnoDB row-level locks (`SELECT ... FOR UPDATE` when needed on the invoice row) so simultaneous webhook deliveries or two concurrent part payments never corrupt `paidKobo`.
- **Fail-fast config & strict validation:** Validate `DATABASE_URL` and all secrets on boot. Whitelist all inputs with Zod before services run to prevent mass-assignment (`role`, `paidKobo`, `isActive`).
- **Standardized API contract:** Unified success envelope (`success`, `message`, `data`, optional `meta`) and error envelope (`success: false`, `error: { code, message, details }`, `requestId`). Empty lists return `200` with `data: []`.
- **Security baseline:** Security headers, strict CORS allowlist, JSON body size cap, rate limiting, secret redaction in logs, `Paystack-Signature` raw-body verification (300s timestamp check), and zero card data touching your server.

---

## 4. Mapping Your Existing MongoDB/Mongoose Files to MySQL + Prisma

| Current File | Replacement in MySQL + Prisma Architecture |
| :--- | :--- |
| `package.json` | Remove `mongoose` and unused `express-handlebars`. Add `prisma` (dev), `@prisma/client`, `zod`, JWT, security headers, CORS, rate limit, logger, and test packages. Add `db:migrate`, `db:deploy`, `db:seed`, `test`, and `lint` scripts. |
| `index.js` | Split into `src/app.js` (Express wiring + raw-body webhook before JSON parser) and `src/server.js` (env check, MySQL connect, listen, jobs, graceful shutdown). |
| `config/school.database.js` | Replace with `src/config/db.js` (singleton Prisma client) + `src/config/env.js` (`DATABASE_URL` instead of `MONGO_URI`). |
| `models/students.model.js` | Becomes `Student` + `StudentParent` tables in `prisma/schema.prisma`, linked `1:1` to `User`, with unique `admissionNumber` (login ID), nullable `email` on `User`, and fixed `"filed"` typos. |
| `models/teachers.model.js` | Becomes `Teacher` table in `prisma/schema.prisma`, linked `1:1` to `User`, camelCase `phone` (unique), replacing `subject_assigned` array with the `SubjectAssignment` join table. |
| `models/courses.model.js` | Becomes `Subject` table in `prisma/schema.prisma` with `stream` (`general`, `science`, `art`), `levelGroup` (`jss`, `ss`, `both`), and timestamps. |
| `models/attendence.model.js` / controller / route | Rename to `attendance` under `src/modules/attendance/` and `Attendance` table in Prisma; remove `/attendence/attendence`; restrict writes to `classTeacher` & `admin`; add bulk class marking, SQL `DATE`, `recordedById`, and unique `(studentId, date)`. |
| `controllers/student.controller.js` & `teachers.controller.js` | Rewritten as thin controllers + services with Zod validation (fixes raw email check, invalid DOB `NaN` bug, pre-hash password validation, teacher duplicate `phone` check, leaked `error.message`, and `404`-on-empty). |
| `routes/*.route.js` | Replaced by RESTful `/api/v1` routers aggregated in `src/routes/index.js` behind auth, role, and validation middlewares. |

---

## 5. Relational Tables & Unique Indexes (MySQL + Prisma)

| Module | Tables (`prisma/schema.prisma`) | Critical Unique / FK Constraints |
| :--- | :--- | :--- |
| **Auth & Users** | `User`, `RefreshToken` | Unique `loginId` (`admissionNumber` for students, lowercase `email` for staff/parents); nullable unique `email`; `RefreshToken.tokenHash` unique with `onDelete: Cascade` |
| **People** | `Student`, `Teacher`, `Parent`, `StudentParent` | Unique `userId` on each profile; unique `Student.admissionNumber`; unique `Teacher.phone`; explicit `StudentParent` join table with unique `(studentId, parentId)` & `relationship` |
| **Academics** | `Session`, `Term`, `ClassRoom`, `Subject`, `SubjectAssignment`, `Enrollment`, `GradeScale` | Unique `Subject.code`; unique `(classRoomId, subjectId, termId)` on `SubjectAssignment`; unique `(studentId, termId)` on `Enrollment`; `Term` holds `feeDeadline` (`DATE`), `caMax`, `examMax`, `minPartPaymentKobo` (`BIGINT`), `resultsPublished`; non-overlapping `0–100` `GradeScale` bands |
| **Daily Work** | `Attendance`, `Score` | Unique `(studentId, date)` on `Attendance` (`@db.Date`, written by `classTeacher` or `admin` only); unique `(studentId, assignmentId)` on `Score`; validate `0 <= ca <= caMax` and `0 <= exam <= examMax` |
| **Results** | `ReportCard`, `ReportCardItem`, `AuditLog` | Unique `(studentId, termId)` on `ReportCard`; unique `(reportCardId, subjectCode)` on `ReportCardItem` (frozen snapshot); `AuditLog` records post-publish edits, promotion changes, manual payments, refunds, and overpayment resolutions |
| **Fees & Paystack** | `FeeItem`, `Invoice`, `InvoiceItem`, `Payment`, `WebhookEvent`, `SequenceCounter` | Unique `(studentId, termId)` & `invoiceNumber` on `Invoice`; `InvoiceItem` snapshots line items at issue time; unique `reference`, nullable unique `receiptNumber` & `proofReference` on `Payment`; unique `dedupeKey` on `WebhookEvent`; `BIGINT` kobo columns throughout |

### Term 3 Cumulative Report Card Rule (Exact Behavior)
- **Term 1 & Term 2 report cards** create frozen `ReportCard` + `ReportCardItem` rows storing that term's CA, exam, total, grade, term average, attendance totals, and remarks.
- **Term 3 report card** stores:
  1. All Term 3 subject results (CA, exam, total, grade) and Term 3 attendance totals in `ReportCardItem`.
  2. On each `ReportCardItem`: `term1Total`, `term2Total`, `term3Total` (nullable if the student wasn't enrolled/taking that subject that term), and `annualAverage` computed across **only the terms where a score exists**.
  3. On `ReportCard`: `term1Average`, `term2Average`, `term3Average`, `sessionAverage` (cumulative), annual attendance summary, remarks, and Admin's `promotionStatus` (`pending`, `promoted`, `repeated`, `graduated`).
  4. All values are **frozen at publication**; any post-publish change requires Admin approval and writes an `AuditLog` row.

---

## 6. Paystack Live Flow & Safety Checklist (MySQL InnoDB)

- **Initialize (`POST /api/v1/invoices/:id/pay`):** Verify parent owns linked student via `StudentParent`, invoice isn't voided, `amountKobo >= term.minPartPaymentKobo` (or exact remaining balance when remaining balance is lower than the minimum), and `amountKobo <= balance`. Insert pending `Payment` with unique `reference` and `requestedAmountKobo`, then call Paystack Initialize Transaction.
- **Webhook (`POST /webhooks/paystack`):** Mounted on `src/app.js` **before** `express.json()` using raw body. Verify `Paystack-Signature` (`t=...,v1=whk_...:...`) with `PAYSTACK_WEBHOOK_SECRET` (`whsec_...`), reject timestamps older than **300 seconds**, use constant-time comparison, support `whk_` key IDs for safe rotation, persist `WebhookEvent` durably, return `200` immediately.
- **Verify & Settle (inside `prisma.$transaction`):** Call Paystack Verify Transaction; assert `status === 'success'`, exact `reference`, `currency === 'NGN'`, and `requested_amount === payment.requestedAmountKobo`. Store `feeKobo` and `grossAmountKobo` separately. Lock/re-read the `Invoice` row, credit `requestedAmountKobo` to `paidKobo`, and if concurrent payments push total past `totalKobo`, keep the real collected payment, cap remaining balance at `0`, record `overpaidKobo`, and set `flaggedForBursar = true`. Allocate sequential `receiptNumber` via `SequenceCounter`, commit, push SSE update, and close the stream.
- **SSE (`GET /api/v1/payments/:reference/stream`):** Verify parent ownership (cookie auth, short-lived stream token, or fetch-based SSE reader since browser `EventSource` cannot send `Authorization` headers). Immediately emit terminal state if already settled; heartbeat every ~25s while pending.
- **Manual Cash/Bank & Refunds:** Use the exact same transactional settlement service for Bursar manual entries (requiring unique bank `proofReference`). Never delete payments — refunds and disputes insert new adjustment rows, recalculate `paidKobo`/`status`, and write `AuditLog`.
- **Reconciliation & Overdue:** Scheduled job verifies stale pending Paystack payments and retries failed `WebhookEvent` rows. Compute `isOverdue` dynamically whenever `lagosToday > term.feeDeadline && paidKobo < totalKobo` (no late fee).
- **Go-Live Gate:** School KYC + Paystack education pricing + `Pass fees to customers` confirmed → HTTPS + managed **MySQL 8+ (InnoDB)** with automated backups & TLS → run `prisma migrate deploy` → separate test/live keys & webhook URLs → verify success, failure, duplicate webhook, missed webhook, and concurrent overpayment → flip live → run one small real payment and refund it.

---

## 7. Implementation Sequence (No Code Written Yet)

1. **Step 1 — Foundation:** Set up `prisma/` (MySQL 8 connection, initial schema, migration tooling) and `src/` clean layout (`app.js`, `server.js`, `config/*`, `errors/*`, `utils/*`, `middlewares/*`); remove `mongoose` and `express-handlebars`; migrate and fix the 4 existing modules (`students`, `teachers`, `subjects`, `attendance`). *(Check current Prisma version's MySQL driver adapter setup when initializing.)*
2. **Step 2 — Auth & RBAC:** `User` (`admissionNumber` login for students, `email` for staff/parents), `RefreshToken`, login/refresh/logout/change-password, role & ownership guards, Admin seed script.
3. **Step 3 — Academic Setup:** `Session`, `Term` (`feeDeadline`, `caMax`, `examMax`, `minPartPaymentKobo`), `ClassRoom`, `Subject` (`stream`, `levelGroup`), `SubjectAssignment`, `Enrollment`, `GradeScale`, full people CRUD & `StudentParent` linking.
4. **Step 4 — Daily Work:** Bulk daily attendance (`classTeacher` + `admin` only, SQL `DATE`) and bulk CA/exam score entry (assigned subject teacher only, locked after publish).
5. **Step 5 — Results & Promotion:** Term publish flow (frozen `ReportCard` + `ReportCardItem` rows), cumulative **Term 3** aggregation, Admin-approved logged amendments (`AuditLog`), end-of-session promotion decisions.
6. **Step 6 — Fees & Paystack:** `FeeItem`, bulk `Invoice` + `InvoiceItem` issuance, `SequenceCounter`, Paystack client, `POST /webhooks/paystack`, transactional settlement, SSE stream, reconciliation job, manual payments, refunds/disputes, receipts, debtors & collections reports.
7. **Step 7 — Verification & Launch:** Unit + integration tests (against test MySQL DB), lint check, OpenAPI docs, HTTPS + managed MySQL 8 deploy + `migrate deploy`, Paystack test→live checklist.
