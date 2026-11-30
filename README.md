# PharmaCare Management

Production-oriented pharmacy operations platform with a responsive command dashboard and API-backed medicine catalogue.

## Stack

- React 19 + TypeScript + Vite
- Express API + Prisma ORM
- PostgreSQL 19 with UUID primary keys, native enums, JSONB audit data and decimal money fields
- Vitest/Supertest for automated tests

## Run locally

1. Install PostgreSQL 19, or install Docker Desktop and run `docker compose up -d`.
2. Copy `.env.example` to `.env` and adjust the PostgreSQL credentials if needed.
3. Run `npm install`.
4. Run `npm run db:generate` and `npm run db:migrate`.
5. Optionally run `npm run db:seed` to create or restore the environment-configured administrator.
6. Run `npm run dev` and open `http://localhost:5173`.

The application intentionally ships without production dummy records. An empty database renders valid empty states.

## Data integrity design

- Medicine identity and batch stock are separate. Batch numbers are unique per medicine.
- Sales and purchase line items retain both medicine and exact batch references.
- Stock movements form an immutable audit trail with the post-movement balance.
- Prices and taxes use constrained PostgreSQL decimals, not floating-point values.
- Expired batches and inventory thresholds are computed from batch data.
- Medicine writes are validated, transactional and recorded in the audit log.
- Refresh-token storage supports hashed, revocable sessions for the authentication milestone.
- Database checks prevent negative batch stock and invalid line-item quantities.

## Implemented workflows

- Live operational dashboard with revenue, sales, low-stock and expiry aggregates.
- Medicine catalogue with server-side search, status filtering and pagination.
- Add/edit medicine workflow with SKU, barcode, GST, dosage and prescription metadata.
- Privacy-first OCR label scanning with camera/file input, progress feedback and review-before-save.
- First-run administrator setup and staff login with rate limiting, bcrypt password hashing, HTTP-only sessions, revocation and role-aware API actions.
- Super Admin account governance with safe activation/deactivation, last-admin protection and automatic session revocation.
- Database-backed master shop configuration used consistently by GST invoices, reports and compliance registers.
- Stock-aware soft deactivation to preserve sales and purchase history.
- Customer master accounts with credit limits, live balances and payment collection.
- Transactional split tender across cash, UPI, card and controlled customer credit.
- Fast-counter bill holding, barcode-first entry, cash change and keyboard shortcuts.
- Responsive desktop/mobile navigation and explicit module staging.

## PostgreSQL migration

The initial migration is in `prisma/migrations/202611290001_initial`. For a new database:

```powershell
docker compose up -d
npm run db:generate
npm run db:migrate
```
