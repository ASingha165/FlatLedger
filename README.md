# FlatLedger

A minimal, accessible residential building maintenance and financial management web application built for older adults and volunteer administrators.

## Features
- **Dashboard:** Auto-calculated summary cards (Total Maintenance Collected, Total Expenses, Available Balance, Outstanding Maintenance), year/month selectors (2023+), transaction search, and recent transactions.
- **Monthly Records:** Month-based selector, configurable Excel-style maintenance table (add/rename/reorder/hide columns), flat management (add, rename, soft-deactivate), full & partial payments, payment history, reversals/corrections, and idempotent monthly due creation.
- **Expenses:** Electricity Bill tracking with billing month/year, payment date, remarks, optional receipt upload to Firebase Storage, and correction audit trail.
- **Reports:** Clean A4 PDF statements (`jsPDF` + `jspdf-autotable`) and `.xlsx` Excel exports matching live Firestore data.
- **Bilingual UI:** English and বাংলা (Bengali) language toggle.
- **Role-Based Security:** Firebase Authentication + Firestore & Storage Security Rules separating Administrator and Resident (Read-Only) access.

## Quick Start
```bash
npm install
cp .env.example .env
# Fill in your Firebase Web App credentials in .env
npm run dev
```

## Verification
```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

## Deployment (Firebase Hosting)
1. Update `.firebaserc` with your Firebase project ID.
2. Run `firebase login` and `npm run build`.
3. Deploy rules, storage, and hosting:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage,hosting
   ```
