# Deployment & Paystack Go-Live Checklist

## 1. Infrastructure & Database
- [ ] Provision managed **MySQL 8+ (InnoDB)** with `utf8mb4` / `utf8mb4_unicode_ci`.
- [ ] Enforce TLS on the database connection string (`ssl` / `mysqls`).
- [ ] Enable automated daily database backups and test restoring a snapshot.
- [ ] Terminate HTTPS in front of the Node.js server (never accept live payments over HTTP).
- [ ] Set all production environment variables from `.env.example` (never commit `.env`).
- [ ] Run migrations via:
  ```bash
  npm run db:generate
  npm run db:deploy
  npm run db:seed
  ```
- [ ] Verify `GET https://<your-domain>/health` returns `200` with `database: "up"`.

## 2. Paystack Test-Mode Verification Gate
Before switching to live keys, run all 5 scenarios in **test mode**:
1. **Success:** Parent pays invoice → webhook arrives → `Invoice.paidKobo` updates once → `Payment.status = SUCCEEDED` → unique `RCP-YYYY-XXXXXX` issued → SSE emits `payment.updated` and closes.
2. **Failure:** Failed/abandoned card attempt → `Payment.status = FAILED` → invoice balance unchanged.
3. **Duplicate webhook:** Re-send identical signed webhook → returns `200` (`duplicate: true`) → credited **once**.
4. **Missed webhook:** Leave a payment `PENDING` past stale threshold → reconciliation job calls Verify Transaction and settles it automatically.
5. **Concurrent overpayment:** Two simultaneous payments exceed remaining balance → both real collections retained, `overpaidKobo` recorded, `flaggedForBursar = true`, `AuditLog` written.

## 3. Paystack Live Go-Live Gate
- [ ] School account KYC verified in Paystack dashboard.
- [ ] **Education pricing** approved and confirmed on the school account.
- [ ] **Pass fees to customers** enabled and verified working alongside education pricing.
- [ ] Separate **test** and **live** webhook URLs (`https://<live-domain>/webhooks/paystack`), API keys (`sk_live_...`), and webhook signing secrets (`whsec_...`) configured.
- [ ] Switch production environment to live keys and restart the API cleanly.
- [ ] **Live Smoke Test:** Make one small real payment → confirm webhook (`200`), SSE update, invoice balance, and receipt → **refund it** via `POST /api/v1/payments/:id/refund` (and Paystack dashboard) → confirm immutable `ADJUSTED` row and restored invoice balance.
