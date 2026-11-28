import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const describeWithEmulator = EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore Security Rules (Public Read-Only + Locked Writes)', () => {
  let testEnv: RulesTestEnvironment;
  const buildingId = 'test-building';

  beforeAll(async () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const [host, portStr] = (EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'flatledger-test',
      firestore: {
        host,
        port: Number(portStr),
        rules,
      },
    });

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, `buildings/${buildingId}/settings/general`), {
        buildingHeading: 'Test Building',
        startingYear: 2023,
        openingBalancePaise: 0,
        defaultMonthlyDuePaise: 100000,
        language: 'en',
        residentCanViewExpenses: true,
        residentCanDownloadPdf: true,
        residentCanDownloadExcel: false,
        columns: [],
      });
      await setDoc(doc(db, `buildings/${buildingId}/flats/f1`), {
        flatNumber: '101',
        flatName: '',
        active: true,
      });
      await setDoc(doc(db, `buildings/${buildingId}/expenses/e1`), {
        category: 'Electricity Bill',
        amountPaise: 50000,
        billingYear: 2026,
        billingMonth: 10,
        paymentDate: '2026-11-10',
        remarks: '',
        status: 'active',
      });
      await setDoc(doc(db, `buildings/${buildingId}/auditLogs/a1`), {
        action: 'TEST',
      });
      await setDoc(doc(db, `buildings/${buildingId}/private/adminConfig`), {
        pinHash: 'salt:hash',
      });
    });
  });

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  it('allows public read-only access to approved building collections without login', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonDb, `buildings/${buildingId}/settings/general`)));
    await assertSucceeds(getDocs(collection(anonDb, `buildings/${buildingId}/flats`)));
    await assertSucceeds(getDocs(collection(anonDb, `buildings/${buildingId}/expenses`)));
  });

  it('denies client reads to private/sensitive collections and denies all client writes', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, `buildings/${buildingId}/auditLogs/a1`)));
    await assertFails(getDoc(doc(anonDb, `buildings/${buildingId}/private/adminConfig`)));
    await assertFails(
      setDoc(doc(anonDb, `buildings/${buildingId}/flats/f2`), {
        flatNumber: '102',
        flatName: '',
        active: true,
      })
    );
    await assertFails(
      setDoc(doc(anonDb, `buildings/${buildingId}/payments/p1`), {
        amountPaise: 100000,
      })
    );
  });
});
