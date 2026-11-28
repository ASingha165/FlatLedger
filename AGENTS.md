# AGENTS.md — FlatLedger Engineering Guide

## 1. Project Architecture
FlatLedger is a residential building maintenance and financial management web application built for older adults and volunteer administrators.
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS (`src/pages/`, `src/components/`, `src/hooks/`)
- **Design Source:** Google Stitch (`stitch_flatledger_maintenance_portal/flatledger_design_system.md`)
- **Database & Sync:** Firebase Cloud Firestore (`src/firebase/config.ts`, `src/services/ledgerService.ts`)
- **Authentication:** Firebase Authentication (Email/Password) + per-building role membership (`admin` | `resident`)
- **Storage:** Firebase Cloud Storage for optional electricity bill receipts (`buildings/{buildingId}/receipts/`)
- **Accounting Engine:** Pure, testable integer-paise functions (`src/accounting/engine.ts`)
- **Reports:** A4 PDF (`src/reports/pdfReport.ts`) via `jsPDF` + `jspdf-autotable`, and `.xlsx` Excel (`src/reports/excelReport.ts`) via SheetJS (`xlsx`)

## 2. Firestore Data Model
All building data is scoped under `buildings/{buildingId}/`:
- `settings/general` — Building heading, starting year (>= 2023), opening balance (paise), default monthly due (paise), language (`en` | `bn`), resident permissions, and configurable table columns.
- `flats/{flatId}` — Flat number/identifier, optional label, `active` boolean (soft-deactivate preserves history).
- `monthlyDues/{dueId}` — Deterministic ID `YYYY-MM_flatId` (`month` 1-indexed in ID, 0-indexed in field). Stores `dueAmountPaise` and `paidAmountPaise`.
- `payments/{paymentId}` — Individual maintenance payments with `dueId`, `year`, `month` (allocated period), `paymentDate` (actual date paid), `amountPaise`, `status` (`active` | `reversed` | `corrected`), and `idempotencyKey`.
- `expenses/{expenseId}` — Building expenditures (initially `Electricity Bill` only) with `amountPaise`, `billingYear`, `billingMonth`, `paymentDate`, `remarks`, and optional Storage receipt metadata.
- `auditLogs/{auditLogId}` — Append-only audit trail (`before`, `after`, `actorUid`, `actorEmail`, `createdAt`).
- `members/{userId}` — Role assignment (`role: 'admin' | 'resident'`, `active: boolean`).

## 3. Accounting Invariants
1. **Integer Paise:** All monetary amounts are stored and calculated as integer paise (`100 paise = ₹1`) to eliminate floating-point rounding drift.
2. **Available Balance:** `Opening Balance + Prior Net Carry-Forward + Period Collections − Period Expenses`.
3. **Outstanding Maintenance:** `max(0, Total Due − Payments Allocated to Those Dues)` — never negative on overpayments.
4. **No Double Counting:** Reversed payments are marked `status: 'reversed'` and excluded from active sums.
5. **Idempotent Monthly Dues:** `ensureMonthlyDuesForPeriod` uses deterministic IDs inside a Firestore transaction so concurrent devices never create duplicate dues.
6. **Zero Fictional Data:** Never seed sample residents, flat numbers, or financial figures.

## 4. Security Requirements
- Default-deny on all unmatched Firestore and Storage paths (`firestore.rules`, `storage.rules`).
- Only active `members/{uid}` can read building data; only `role == 'admin'` can write.
- Residents cannot modify financial records, settings, flats, or elevate their own role.
- Financial collections (`monthlyDues`, `payments`, `expenses`) disallow `delete`.
- `auditLogs` are strictly append-only (`create` for admins, `update`/`delete` denied).

## 5. Development & Testing Workflow
```bash
npm install
npm run lint
npm run typecheck
npm run test
npm run build
```
To test Firestore Security Rules against the local Emulator Suite:
```bash
firebase emulators:exec --only firestore "npx vitest run tests/firestore.rules.test.ts"
```

## 6. Deployment & Backup/Recovery
1. Copy `.env.example` to `.env` and set your Firebase Web App config (`VITE_FIREBASE_*`).
2. Set your Firebase project ID in `.firebaserc`.
3. Provision the first admin user in Firebase Authentication, then create `buildings/{buildingId}/members/{adminUid}` with `{ uid, email, role: "admin", active: true }` in Firestore Console.
4. Build and deploy:
   ```bash
   npm run build
   firebase deploy --only firestore:rules,firestore:indexes,storage,hosting
   ```
5. **Backup & Recovery:** Enable scheduled Firestore managed exports to a Cloud Storage bucket (`gcloud firestore export gs://<backup-bucket>`) and keep Storage object versioning enabled on the receipts bucket.
