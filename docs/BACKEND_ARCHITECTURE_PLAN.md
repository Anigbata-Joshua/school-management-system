# School Management System — Final Backend Architecture & Walkthrough

> **Scope note:** This document contains **no code**. It locks in all your decisions for the **Nigerian secondary school backend (JSS & SS, 3 terms, ~12 subjects across general/science/art, NGN, Paystack, Express 5 + MongoDB JSON API)** and defines the clean folder structure, utility/error files, `app.js` vs `server.js` split, and engineering standards to build it right.

---

## 1. Locked-In Decisions & Scope

| Decision | Final Rule |
| :--- | :--- |
| **Student Login** | Students log in with **`admissionNumber` + password** (personal email is optional/sparse). Staff & parents log in with **email + password**. All accounts are created by Admin (no public registration). |
| **Daily Attendance** | Marked **once per day per student** by the class's **`classTeacher`** or **`admin`** only (subject teachers cannot mark daily attendance). Date normalized to Africa/Lagos calendar day. |
| **Term 3 Report Card** | **Cumulative across all 3 terms** — shows Term 1, Term 2, and Term 3 scores/averages alongside the annual cumulative average used by Admin for promotion. Missing earlier terms (e.g. a mid-session transfer student) are excluded from the divisor rather than treated as `0`. |
| **Subjects & Grading** | ~12 subjects across `general`, `science`, `art` with `levelGroup` (`jss`, `ss`, `both`). CA out of `40` + Exam out of `60` (both configurable). Single editable grade scale. Scores stay hidden until Admin publishes the term. |
| **Payments** | Live **Paystack** (NGN, whole kobo, `Pass fees to customers` on, credit `requested_amount`, `Paystack-Signature` with `whsec_` over raw body, SSE real-time status, part payments above bursar minimum, no late fee, reconciliation job, immutable entries). |
| **Out of Scope** | Clubs, sports, houses, excursions, events, notifications inbox, conduct, leave requests, timetables, rooms/seating/invigilation, malpractice, rubrics/submissions/file storage, moderation chain, class ranking stats, resit engine, PDF verification codes, demo gateway, installments, discounts, late fees. |

---

## 2. Clean Architecture Folder Layout

Every request flows in one predictable direction:
**Route → Middleware (Auth / Role / Validate) → Controller (HTTP only) → Service (Business rules + DB transactions) → Model (Schema & indexes)**

| Path | Responsibility (No Business Logic Leakage) |
| :--- | :--- |
| `src/app.js` | Builds and configures the Express 5 app and exports it (never calls `listen` or connects to MongoDB). Registers security middleware, **Paystack raw-body webhook route before JSON parsing**, `express.json` with body limit, request logging, `/health`, `/api/v1` router, `404` handler, and global error handler. |
| `src/server.js` | Process entry point only: validates env config, connects to MongoDB, starts the HTTP server, starts background reconciliation jobs, and handles graceful shutdown (`SIGTERM`, `SIGINT`, `unhandledRejection`, `uncaughtException`). |
| `src/config/env.js` | Loads and validates all environment variables **once** using Zod at startup; fails fast if required secrets (`MONGO_URI`, JWT secrets, Paystack keys) are missing or malformed. |
| `src/config/db.js` | Clean MongoDB connection and graceful disconnect helper (no duplicate `dotenv` call). |
| `src/config/constants.js` | Single source of truth for shared enums/constants (`ROLES`, `STREAMS`, `LEVELS`, `LEVEL_GROUPS`, `ATTENDANCE_STATUS`, `INVOICE_STATUS`, `PAYMENT_STATUS`, `PAYMENT_METHODS`, `CURRENCY = 'NGN'`). |
| `src/config/logger.js` | Structured logger instance (JSON in production, readable in dev) with redaction for passwords, tokens, cookies, and authorization headers. |
| `src/errors/AppError.js` | Base operational error class holding `statusCode`, `code` (machine-readable string like `INVOICE_ALREADY_PAID`), `details`, and `isOperational` flag. |
| `src/errors/httpErrors.js` | Thin named subclasses/factories for clean service code: `BadRequestError` (`400`), `UnauthorizedError` (`401`), `ForbiddenError` (`403`), `NotFoundError` (`404`), `ConflictError` (`409`), `UnprocessableError` (`422`), `TooManyRequestsError` (`429`). |
| `src/errors/errorHandler.js` | Centralized Express 5 error middleware converting Mongoose `ValidationError` → `400`, `CastError` → `400`, duplicate key `11000` → `409`, Zod errors → `400`, JWT errors → `401`, Paystack upstream failures → `502`, and unknown bugs → safe generic `500` (stack trace logged internally, never leaked to clients). |
| `src/utils/apiResponse.js` | Unified JSON success and paginated response helpers so every endpoint returns the exact same envelope shape. |
| `src/utils/asyncHandler.js` | Optional lightweight wrapper (Express 5 natively forwards async rejections, so only needed if you want explicit consistency across middlewares/handlers). |
| `src/utils/pagination.js` | Parses and caps `page`, `limit` (e.g., max `100`), and allowlisted `sort` fields; builds standard pagination metadata. |
| `src/utils/date.js` | Normalizes dates to the **Africa/Lagos** calendar day stored consistently in UTC so attendance unique indexes and `feeDeadline` checks never break around midnight. |
| `src/utils/money.js` | Kobo validation, integer-only arithmetic guards, NGN display formatting helper, and overpayment/balance computation. |
| `src/utils/password.js` | Bcrypt hash and compare helpers with consistent salt rounds. |
| `src/utils/jwt.js` | Signs/verifies access and refresh tokens with separate secrets, expirations, and issuer/audience claims. |
| `src/utils/crypto.js` | Constant-time string comparison, secure random reference/token generators, SHA-256 token hashing (for stored refresh tokens), and Paystack `Paystack-Signature` verification helper. |
| `src/utils/counter.js` | Atomic sequential ID generator backed by the `Counter` collection (`INV-2026-T1-00042`, `RCP-2026-000184`, `SCH-2026-0001`). |
| `src/utils/withTransaction.js` | Reusable MongoDB session/transaction wrapper ensuring commits, aborts, and `session.endSession()` always run cleanly on failure. |
| `src/utils/sseRegistry.js` | Lightweight in-memory registry for active Server-Sent Events connections keyed by payment `reference`, with heartbeat interval and clean disconnect teardown. |
| `src/middlewares/authenticate.js` | Extracts and verifies JWT, loads minimal active `User` state, checks `isActive` and `passwordChangedAt`, attaches `req.user`. |
| `src/middlewares/authorize.js` | Role guard (`requireRole(...)`) and reusable ownership helpers (class teacher check, subject teacher check, parent→linked-child check, student→self check). |
| `src/middlewares/validate.js` | Generic Zod validation middleware validating `body`, `params`, and `query` and stripping unknown fields before hitting controllers. |
| `src/middlewares/rateLimit.js` | General API limiter plus stricter limiter on `/auth/login` and `/invoices/:id/pay`. |
| `src/middlewares/requestId.js` | Attaches a correlation ID to every request, logs latency/status, and includes it in error responses for easy debugging. |
| `src/middlewares/notFound.js` | Converts unmatched routes into a standard `NotFoundError` (`404`). |
| `src/modules/<domain>/` | One self-contained folder per domain (`auth`, `users`, `academics`, `students`, `teachers`, `parents`, `attendance`, `scores`, `reportCards`, `fees`, `webhooks`, `audit`), each containing: `*.model.js`, `*.validator.js`, `*.service.js`, `*.controller.js`, `*.routes.js`. |
| `src/integrations/paystack.client.js` | Isolated HTTP wrapper around Paystack's Initialize Transaction and Verify Transaction endpoints with timeouts, safe error mapping, and `PAYSTACK_SECRET_KEY`. |
| `src/jobs/reconcilePayments.js` | Scheduled background worker that verifies old pending Paystack payments and retries unprocessed `WebhookEvent` rows with bounded retries. |
| `src/routes/index.js` | Aggregates and mounts all `/api/v1` module routers cleanly in one place. |
| `src/seeds/seedAdmin.js` | Idempotent script to create the initial Admin user (and optional sample session/terms/grade scale/classes for local dev). |
| `tests/` | `unit/` (scores, Term 3 cumulative math, money/balance, date normalization, Paystack signature verification) and `integration/` (importing `src/app.js` directly without binding a port). |

Root-level hygiene files: `.env.example`, `.gitignore`, `eslint.config.*` / formatting config, `README.md` (setup + Paystack webhook test steps), and clean `package.json` scripts (`start`, `dev`, `test`, `lint`, `seed:admin`).

---

## 3. Core Backend Best Practices Applied

- **Thin controllers, thick services:** Controllers never touch Mongoose directly — they read validated input, call a service, and return via `apiResponse`. All business rules, ownership checks, and transactions live in services so they can also be reused by background jobs and webhooks.
- **Fail-fast config & strict input whitelisting:** Reject missing env vars at startup. Validate every `body`, `params`, and `query` (including ObjectId format) with Zod and drop unexpected fields (prevents mass-assignment attacks like a user injecting `role: 'admin'` or `paidKobo`).
- **Standardized error & success contracts:** Every success response shares one shape (`success`, `message`, `data`, optional `meta` pagination); every error shares one shape (`success: false`, `error: { code, message, details }`, `requestId`). Empty list endpoints always return `200` with `data: []`.
- **Single source of truth for money & dates:** Whole integer kobo everywhere (never floats) and `Africa/Lagos` normalized calendar dates everywhere.
- **Defense-in-depth auth:** Short-lived JWT access tokens + hashed, rotatable, revocable refresh tokens (`RefreshToken` collection); `bcrypt` cost tuned appropriately; account deactivation immediately blocks access; password change invalidates old tokens via `passwordChangedAt`.
- **Atomic & idempotent writes:** MongoDB replica-set transactions via `withTransaction` for payment settlement, manual payments, refunds, bulk invoice issuance, and term publishing. Unique indexes backstop every business rule against race conditions.
- **Auditability without bloat:** Minimal `AuditLog` records sensitive mutations only (post-publish report-card edits, promotion overrides, manual cash/bank entries, refunds, overpayment resolutions, role/account deactivation).
- **Graceful lifecycle:** Clean separation of `app.js` and `server.js` allows supertest integration tests without port conflicts and lets `SIGTERM`/`SIGINT` drain active requests and close MongoDB cleanly.
- **Security baseline:** Security headers, strict CORS origin allowlist, JSON body size cap, rate limiting, secret redaction in logs, raw-body signature verification with 300s replay protection on `Paystack-Signature`, and zero card data touching your server.

---

## 4. Mapping Your Existing Files Into the New Structure

| Current File | Destination & Action |
| :--- | :--- |
| `package.json` | Remove unused `express-handlebars`; add Zod, JWT, security headers, CORS, rate limit, logger, and test packages; wire real `test` and `lint` scripts. |
| `index.js` | Split into `src/app.js` (Express wiring) and `src/server.js` (DB + listen + jobs + shutdown). |
| `config/school.database.js` | Move to `src/config/db.js`, remove duplicate `dotenv`, pair with `src/config/env.js`. |
| `models/students.model.js` | Move to `src/modules/students/student.model.js`; singular model `'Student'`, link `user`, add `admissionNumber` (login ID) & `parents[]`, fix `"filed"` typos. |
| `models/teachers.model.js` | Move to `src/modules/teachers/teacher.model.js`; camelCase fields (`phone`), drop `subject_assigned` & commented `role`/`isActive`, fix `"filed"` typos. |
| `models/courses.model.js` | Evolve into `src/modules/academics/subject.model.js`; add `stream`, `levelGroup`, and `timestamps: true`. |
| `models/attendence.model.js` / controller / route | Rename to `attendance` under `src/modules/attendance/`; remove `/attendence/attendence`; restrict writes to `classTeacher` & `admin`; add bulk marking, normalized `date`, `recordedBy`, and unique `(student, date)`. |
| `controllers/student.controller.js` & `teachers.controller.js` | Fix email lowercasing pre-check, strict DOB guard, pre-hash password validation, teacher duplicate `phone` check, raw `error.message` leaks, and `404`-on-empty behavior. |
| `routes/*.route.js` | Replace action-verb paths (`/reg-student`, `/get-courses`) with RESTful `/api/v1` routers mounted in `src/routes/index.js` behind auth, role, and validation middlewares. |

---

## 5. Key Domain Models & Unique Indexes (Final List)

| Module | Models | Critical Unique Indexes & Constraints |
| :--- | :--- | :--- |
| **Auth & Users** | `User`, `RefreshToken` | Unique `loginId` (`admissionNumber` for students, lowercase `email` for staff/parents); sparse unique `email`; hashed refresh tokens |
| **People** | `Student`, `Teacher`, `Parent` *(optional if fields live on `User`)* | Unique `user`, unique `admissionNumber`, unique teacher `phone` |
| **Academics** | `Session`, `Term`, `ClassRoom`, `Subject`, `SubjectAssignment`, `Enrollment`, `GradeScale` | Only one current session & term; unique `Subject.code`; unique `(classRoom, subject, term)` on `SubjectAssignment`; unique `(student, term)` on `Enrollment`; non-overlapping `0–100` `GradeScale` bands |
| **Daily Work** | `Attendance`, `Score` | Unique `(student, date)` on `Attendance` (`classTeacher` or `admin` only); unique `(student, assignment)` on `Score`; validate `0 <= ca <= caMax` and `0 <= exam <= examMax` |
| **Results** | `ReportCard`, `AuditLog` | Unique `(student, term)` on `ReportCard`; immutable frozen snapshot at publish; Term 3 stores Term 1/2/3 breakdown + annual cumulative average + promotion status |
| **Fees & Paystack** | `FeeItem`, `Invoice`, `Payment`, `WebhookEvent`, `Counter` | Unique `(student, term)` & `invoiceNumber` on `Invoice`; unique `reference`, sparse unique `receiptNumber` & `proofReference` on `Payment`; unique dedupe key on `WebhookEvent` |

### Term 3 Cumulative Report Card Rule (Exact Behavior)
- **Term 1 & Term 2 report cards** snapshot that term's subject results (CA, exam, total, grade), term average, attendance totals, and remarks.
- **Term 3 report card** snapshots:
  1. All Term 3 subject results (CA, exam, total, grade) and Term 3 attendance totals.
  2. For each subject the student took during the session: `term1Total`, `term2Total`, `term3Total` (null if not enrolled/assigned that term), and `annualAverage` computed across **only the terms where a score exists** (so mid-session transfer students aren't penalized with zeros).
  3. Overall `term1Average`, `term2Average`, `term3Average`, `sessionAverage` (cumulative), total annual attendance summary, remarks, and the Admin's `promotionStatus` (`pending`, `promoted`, `repeated`, `graduated`).
  4. All values are **frozen at publication**; any post-publish change goes through Admin-approved amendment and writes an `AuditLog` record.

---

## 6. Paystack Live Flow & Safety Checklist

- **Initialize (`POST /api/v1/invoices/:id/pay`):** Verify parent owns linked student, invoice isn't voided, `amountKobo >= term.minPartPaymentKobo` (or exact remaining balance if remaining balance is smaller than the minimum!), and `amountKobo <= balance`. Save pending `Payment` with unique `reference` and `requestedAmountKobo`, then call Paystack Initialize Transaction.
- **Webhook (`POST /webhooks/paystack`):** Mounted on `app.js` **before** `express.json()` using raw body. Verify `Paystack-Signature` (`t=...,v1=whk_...:...`) with `PAYSTACK_WEBHOOK_SECRET` (`whsec_...`), reject timestamps older than **300 seconds**, use constant-time comparison, handle `whk_` key IDs for safe rotation, persist `WebhookEvent` durably, return `200` immediately.
- **Verify & Settle (inside `withTransaction`):** Call Paystack Verify Transaction; assert `status === 'success'`, exact `reference`, `currency === 'NGN'`, and `requested_amount === payment.requestedAmountKobo`. Store `feeKobo` and `grossAmountKobo` separately. Credit `requestedAmountKobo` to `Invoice.paidKobo`; if concurrent payments push total past `totalKobo`, keep the real collected payment, cap balance at `0`, store `overpaidKobo`, and set `flaggedForBursar = true`. Issue sequential `receiptNumber` via `Counter`, emit SSE update, and close the stream.
- **SSE (`GET /api/v1/payments/:reference/stream`):** Verify parent ownership (using cookie auth, short-lived stream token, or fetch-based SSE reader since browser `EventSource` cannot send `Authorization` headers). Immediately send terminal state if already settled; heartbeat every ~25s while pending.
- **Manual Cash/Bank & Refunds:** Use the same atomic settlement service for Bursar manual entries (requiring unique bank `proofReference`). Never delete payments — refunds and disputes append new adjustment entries, recalculate `paidKobo`/`status`, and log to `AuditLog`.
- **Reconciliation & Overdue:** Cron worker verifies stale pending Paystack payments and retries failed `WebhookEvent` processing. Compute `isOverdue` dynamically whenever `now > term.feeDeadline && paidKobo < totalKobo` (no late fee).
- **Go-Live Gate:** School KYC + Paystack education pricing + `Pass fees to customers` verified → HTTPS + MongoDB replica set → separate test/live keys & webhook URLs → test success, failure, duplicate webhook, missed webhook, and concurrent overpayment → flip live → run one small real payment and refund it.

---

## 7. Implementation Sequence (No Code Written Yet)

1. **Step 1 — Foundation:** Create `src/` layout, `app.js`, `server.js`, `config/*`, `errors/*`, `utils/*`, `middlewares/*`, remove `express-handlebars`, migrate and fix the 4 existing modules (`students`, `teachers`, `subjects`, `attendance` naming/bugs).
2. **Step 2 — Auth & RBAC:** `User` (`admissionNumber` login for students, `email` for staff/parents), `RefreshToken`, login/refresh/logout/change-password, role & ownership guards, Admin seed script.
3. **Step 3 — Academic Setup:** `Session`, `Term` (`feeDeadline`, `caMax`, `examMax`, `minPartPaymentKobo`), `ClassRoom`, `Subject` (`stream`, `levelGroup`), `SubjectAssignment`, `Enrollment`, `GradeScale`, full people CRUD & parent linking.
4. **Step 4 — Daily Work:** Bulk daily attendance (`classTeacher` + `admin` only, Africa/Lagos day normalization) and bulk CA/exam score entry (assigned subject teacher only, locked when published).
5. **Step 5 — Results & Promotion:** Term publish flow (frozen `ReportCard` snapshot), cumulative **Term 3** report card aggregation, Admin-approved logged amendments (`AuditLog`), end-of-session promotion decisions.
6. **Step 6 — Fees & Paystack:** `FeeItem`, bulk `Invoice` issuance, `Counter`, Paystack client, `POST /webhooks/paystack`, atomic settlement, SSE stream, reconciliation job, manual payments, refunds/disputes, receipts, debtors & collections reports.
7. **Step 7 — Verification & Launch:** Unit + integration test suites, lint check, OpenAPI docs, HTTPS + MongoDB replica set deployment, Paystack test→live checklist.

---

## 8. One Minor Edge Case to Note Before Coding
In Step 6, allow a parent to pay the **exact remaining balance** even when `remainingBalance < minPartPaymentKobo` (otherwise a parent owing ₦5,000 when the minimum part payment is ₦10,000 would be blocked from clearing their bill!). This rule is already baked into Section 6 above.
