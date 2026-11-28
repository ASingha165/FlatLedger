import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const describeWithEmulator = EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore Security Rules (Public Read + Admin Auth Writes)', () => {
  let testEnv: RulesTestEnvironment;
  const buildingId = 'default-building';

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
      });
      await setDoc(doc(db, `buildings/${buildingId}/flats/f1`), {
        flatNumber: '101',
        flatName: '',
        active: true,
      });
      await setDoc(doc(db, `buildings/${buildingId}/auditLogs/a1`), {
        action: 'TEST',
        entityType: 'flat',
        entityId: 'f1',
        actorUid: 'admin1',
      });
    });
  });

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  it('allows public visitors to read approved collections without login, while blocking public writes and auditLogs', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonDb, `buildings/${buildingId}/settings/general`)));
    await assertSucceeds(getDocs(collection(anonDb, `buildings/${buildingId}/residents`)));
    await assertFails(getDoc(doc(anonDb, `buildings/${buildingId}/auditLogs/a1`)));
    await assertFails(
      setDoc(doc(anonDb, `buildings/${buildingId}/flats/f2`), {
        flatNumber: '102',
        flatName: '',
        active: true,
      })
    );
  });

  it('blocks non-admin resident writes and self-elevation, and allows authenticated admin edits and deletions', async () => {
    const resDb = testEnv.authenticatedContext('res1').firestore();
    await assertFails(
      setDoc(doc(resDb, `buildings/${buildingId}/flats/f2`), {
        flatNumber: '102',
        flatName: '',
        active: true,
      })
    );
    await assertFails(
      setDoc(doc(resDb, `buildings/${buildingId}/members/res1`), {
        uid: 'res1',
        email: 'res@example.com',
        role: 'admin',
        active: true,
      })
    );

    const adminDb = testEnv.authenticatedContext('admin1').firestore();
    await assertSucceeds(
      setDoc(doc(adminDb, `buildings/${buildingId}/flats/f2`), {
        flatNumber: '102',
        flatName: '',
        active: true,
      })
    );
    await assertSucceeds(deleteDoc(doc(adminDb, `buildings/${buildingId}/flats/f2`)));
    await assertFails(deleteDoc(doc(adminDb, `buildings/${buildingId}/auditLogs/a1`)));
  });
});
