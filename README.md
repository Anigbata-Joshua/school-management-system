# School Management System Backend

REST JSON API for a Nigerian secondary school (JSS & SS, 3 terms, `GENERAL` / `SCIENCE` / `ART` streams, NGN live Paystack payments).

**Stack:** Node.js (ESM) · Express 5 · MySQL 8+ (InnoDB) · Prisma 7 · Zod 4 · JWT · Paystack · Vitest

## Architecture
Every request follows one predictable path:
**Route → Middleware (Auth / Role / Validate) → Controller → Service (+ Prisma `$transaction`) → MySQL 8 InnoDB**

- Reference docs:
  - [OpenAPI 3.1 Spec](docs/openapi.yaml)
  - [Deployment & Paystack Go-Live Guide](docs/DEPLOYMENT_AND_GOLIVE.md)

## Quick Start (Local Development)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
Fill in `DATABASE_URL` (MySQL 8+), strong 32+ char JWT secrets, Paystack test keys (`sk_test_...`, `whsec_...`), and initial Admin seed credentials (`ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`).

### 3. Create UTF8MB4 MySQL database & verify connection
```sql
CREATE DATABASE school_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```
```bash
npm run db:generate
npm run db:check
```

### 4. Apply migrations & seed Admin account
```bash
npm run db:migrate -- --name init
npm run db:seed
```

### 5. Run the API
```bash
npm run dev
```
Check health: `GET http://localhost:5000/health`

## Scripts
| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Start server with Node `--watch` |
| `npm start` | Start production server |
| `npm test` | Run Vitest unit & integration test suite |
| `npm run lint` | Run ESLint |
| `npm run format` | Format code with Prettier |
| `npm run db:generate` | Generate Prisma 7 Client to `src/generated/prisma` |
| `npm run db:migrate` | Create/apply migrations locally (`prisma migrate dev`) |
| `npm run db:deploy` | Apply committed migrations in staging/prod (`prisma migrate deploy`) |
| `npm run db:seed` | Idempotent Admin account seed |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:check` | Verify MySQL version, database, charset, and collation |

## API Overview
- **Auth & Users:** `/api/v1/auth/*`, `/api/v1/users/:id/status`
- **Academics & People:** `/api/v1/sessions`, `/terms`, `/classes`, `/subjects`, `/subject-assignments`, `/enrollments`, `/grade-scale`, `/teachers`, `/parents`, `/students`
- **Daily Academics:** `/api/v1/attendance/*`, `/api/v1/scores/*`
- **Results & Audit:** `/api/v1/terms/:termId/publish`, `/api/v1/report-cards/*`, `/api/v1/enrollments/:id/promote`, `/api/v1/audit-logs`
- **Fees & Paystack:** `/api/v1/fee-items`, `/invoices`, `/payments`, `/reports/debtors`, `/reports/collections`, `POST /webhooks/paystack`
