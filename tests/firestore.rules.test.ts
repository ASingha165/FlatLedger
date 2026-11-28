import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const describeWithEmulator = EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore Security Rules', () => {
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
      await setDoc(doc(db, `buildings/${buildingId}/members/admin1`), {
        uid: 'admin1',
        email: 'admin@example.com',
        role: 'admin',
        active: true,
        createdAt: '2026-01-01',
      });
      await setDoc(doc(db, `buildings/${buildingId}/members/res1`), {
        uid: 'res1',
        email: 'res@example.com',
        role: 'resident',
        active: true,
        createdAt: '2026-01-01',
      });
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
        updatedAt: '2026-01-01',
        updatedBy: 'admin1',
      });
    });
  });

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  it('allows active residents to read settings, but blocks writes and admin self-elevation', async () => {
    const resDb = testEnv.authenticatedContext('res1').firestore();
    await assertSucceeds(getDoc(doc(resDb, `buildings/${buildingId}/settings/general`)));
    await assertFails(
      setDoc(doc(resDb, `buildings/${buildingId}/flats/f1`), {
        flatNumber: '101',
        flatName: '',
        active: true,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      })
    );
    await assertFails(
      setDoc(doc(resDb, `buildings/${buildingId}/members/res1`), {
        uid: 'res1',
        email: 'res@example.com',
        role: 'admin',
        active: true,
        createdAt: '2026-01-01',
      })
    );
  });

  it('allows active admins to write valid flats and blocks unauthenticated reads', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, `buildings/${buildingId}/settings/general`)));

    const adminDb = testEnv.authenticatedContext('admin1').firestore();
    await assertSucceeds(
      setDoc(doc(adminDb, `buildings/${buildingId}/flats/f1`), {
        flatNumber: '101',
        flatName: '',
        active: true,
        customValues: {},
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      })
    );
  });
});
