import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';

admin.initializeApp();
const db = admin.firestore();

const ADMIN_PIN_HASH = defineSecret('ADMIN_PIN_HASH');
const SESSION_SECRET = defineSecret('SESSION_SECRET');

const SESSION_COOKIE_NAME = 'fl_admin_session';
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

function setCors(res: { setHeader: (k: string, v: string) => void }, origin?: string) {
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
}

function verifyScryptPin(pin: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSession(payload: Record<string, unknown>, secret: string): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySession(
  token: string,
  secret: string
): { buildingId: string; csrfToken: string; exp: number } | null {
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      result[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return result;
}

export const verifyAdminPin = onRequest(
  { region: 'asia-south1', secrets: [ADMIN_PIN_HASH, SESSION_SECRET] },
  async (req, res) => {
    setCors(res, req.headers.origin);
    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const { buildingId = 'default-building', pin = '' } = req.body ?? {};
    if (typeof pin !== 'string' || !pin.trim()) {
      res.status(400).json({ error: 'Administrator PIN is required.' });
      return;
    }

    const clientIp = (req.ip || 'unknown').replace(/[^a-zA-Z0-9._-]/g, '_');
    const rateRef = db.doc(`buildings/${buildingId}/private/rateLimit_${clientIp}`);

    const now = Date.now();
    const rateSnap = await rateRef.get();
    const rateData = rateSnap.data() as
      | { attempts?: number; lockedUntil?: number }
      | undefined;

    if (rateData?.lockedUntil && now < rateData.lockedUntil) {
      res.status(429).json({
        error: 'Too many incorrect PIN attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const valid = verifyScryptPin(pin.trim(), ADMIN_PIN_HASH.value());
    if (!valid) {
      const nextAttempts = (rateData?.attempts ?? 0) + 1;
      await rateRef.set({
        attempts: nextAttempts >= MAX_PIN_ATTEMPTS ? 0 : nextAttempts,
        lockedUntil: nextAttempts >= MAX_PIN_ATTEMPTS ? now + LOCKOUT_MS : 0,
        updatedAt: new Date(now).toISOString(),
      });
      res.status(401).json({ error: 'Incorrect Administrator PIN.' });
      return;
    }

    await rateRef.delete().catch(() => undefined);

    const csrfToken = crypto.randomBytes(24).toString('base64url');
    const exp = now + SESSION_TTL_MS;
    const sessionToken = signSession(
      { buildingId, csrfToken, exp },
      SESSION_SECRET.value()
    );

    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    );
    res.status(200).json({ ok: true, csrfToken });
  }
);

export const logoutAdmin = onRequest({ region: 'asia-south1' }, async (req, res) => {
  setCors(res, req.headers.origin);
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`
  );
  res.status(200).json({ ok: true });
});

export const adminMutate = onRequest(
  { region: 'asia-south1', secrets: [SESSION_SECRET] },
  async (req, res) => {
    setCors(res, req.headers.origin);
    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const sessionCookie = cookies[SESSION_COOKIE_NAME];
    const csrfHeader = req.headers['x-csrf-token'];
    const session = sessionCookie
      ? verifySession(sessionCookie, SESSION_SECRET.value())
      : null;

    if (!session || typeof csrfHeader !== 'string' || csrfHeader !== session.csrfToken) {
      res.status(401).json({ error: 'Administrator session expired or invalid.' });
      return;
    }

    const { action, buildingId, payload } = req.body ?? {};
    if (buildingId !== session.buildingId) {
      res.status(403).json({ error: 'Building mismatch.' });
      return;
    }

    const now = new Date().toISOString();

    try {
      if (action === 'SAVE_SETTINGS') {
        const settingsRef = db.doc(`buildings/${buildingId}/settings/general`);
        const logRef = db.collection(`buildings/${buildingId}/auditLogs`).doc();
        await db.runTransaction(async (tx) => {
          const prev = await tx.get(settingsRef);
          tx.set(settingsRef, { ...payload, updatedAt: now, updatedBy: 'admin-pin' });
          tx.set(logRef, {
            id: logRef.id,
            action: 'UPDATE_SETTINGS',
            entityType: 'settings',
            entityId: 'general',
            summary: 'Updated building settings',
            before: prev.exists ? prev.data() : null,
            after: payload,
            actorUid: 'admin-pin',
            actorEmail: 'administrator',
            createdAt: now,
          });
        });
        res.status(200).json({ ok: true });
        return;
      }

      if (action === 'ADD_FLAT') {
        const flatRef = db.collection(`buildings/${buildingId}/flats`).doc();
        const flatDoc = {
          id: flatRef.id,
          flatNumber: String(payload.flatNumber || '').trim(),
          flatName: String(payload.flatName || '').trim(),
          active: true,
          customValues: {},
          createdAt: now,
          updatedAt: now,
        };
        if (!flatDoc.flatNumber) {
          res.status(400).json({ error: 'Flat number is required.' });
          return;
        }
        const batch = db.batch();
        batch.set(flatRef, flatDoc);
        const logRef = db.collection(`buildings/${buildingId}/auditLogs`).doc();
        batch.set(logRef, {
          id: logRef.id,
          action: 'ADD_FLAT',
          entityType: 'flat',
          entityId: flatRef.id,
          summary: `Added flat ${flatDoc.flatNumber}`,
          before: null,
          after: flatDoc,
          actorUid: 'admin-pin',
          actorEmail: 'administrator',
          createdAt: now,
        });
        await batch.commit();
        res.status(200).json({ ok: true, id: flatRef.id });
        return;
      }

      if (action === 'RECORD_PAYMENT') {
        const amountPaise = Number(payload.amountPaise);
        if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
          res.status(400).json({ error: 'Invalid payment amount.' });
          return;
        }
        const dup = await db
          .collection(`buildings/${buildingId}/payments`)
          .where('idempotencyKey', '==', payload.idempotencyKey)
          .limit(1)
          .get();
        if (!dup.empty) {
          res.status(200).json({ ok: true, id: dup.docs[0].id });
          return;
        }

        const mm = String(Number(payload.month) + 1).padStart(2, '0');
        const dueId = `${payload.year}-${mm}_${payload.flatId}`;
        const dueRef = db.doc(`buildings/${buildingId}/monthlyDues/${dueId}`);
        const payRef = db.collection(`buildings/${buildingId}/payments`).doc();
        const logRef = db.collection(`buildings/${buildingId}/auditLogs`).doc();

        await db.runTransaction(async (tx) => {
          const dueSnap = await tx.get(dueRef);
          const existing = dueSnap.exists ? dueSnap.data() : null;
          tx.set(dueRef, {
            id: dueId,
            flatId: payload.flatId,
            year: payload.year,
            month: payload.month,
            dueAmountPaise: existing?.dueAmountPaise ?? Math.max(0, Number(payload.defaultDueAmountPaise || 0)),
            paidAmountPaise: (existing?.paidAmountPaise ?? 0) + amountPaise,
            customValues: existing?.customValues ?? {},
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
          });
          const payDoc = {
            id: payRef.id,
            dueId,
            flatId: payload.flatId,
            year: payload.year,
            month: payload.month,
            amountPaise,
            paymentDate: payload.paymentDate,
            remarks: String(payload.remarks || '').trim(),
            status: 'active',
            idempotencyKey: payload.idempotencyKey,
            createdAt: now,
            createdBy: 'admin-pin',
          };
          tx.set(payRef, payDoc);
          tx.set(logRef, {
            id: logRef.id,
            action: 'RECORD_PAYMENT',
            entityType: 'payment',
            entityId: payRef.id,
            summary: `Recorded payment of ${amountPaise} paise for ${dueId}`,
            before: existing,
            after: payDoc,
            actorUid: 'admin-pin',
            actorEmail: 'administrator',
            createdAt: now,
          });
        });

        res.status(200).json({ ok: true, id: payRef.id });
        return;
      }

      if (action === 'ADD_EXPENSE') {
        const amountPaise = Number(payload.amountPaise);
        if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
          res.status(400).json({ error: 'Invalid expense amount.' });
          return;
        }
        const expRef = db.collection(`buildings/${buildingId}/expenses`).doc();
        const expDoc = {
          id: expRef.id,
          category: 'Electricity Bill',
          amountPaise,
          billingYear: payload.billingYear,
          billingMonth: payload.billingMonth,
          paymentDate: payload.paymentDate,
          remarks: String(payload.remarks || '').trim(),
          status: 'active',
          createdAt: now,
          updatedAt: now,
          createdBy: 'admin-pin',
        };
        const batch = db.batch();
        batch.set(expRef, expDoc);
        const logRef = db.collection(`buildings/${buildingId}/auditLogs`).doc();
        batch.set(logRef, {
          id: logRef.id,
          action: 'ADD_EXPENSE',
          entityType: 'expense',
          entityId: expRef.id,
          summary: `Added Electricity Bill of ${amountPaise} paise`,
          before: null,
          after: expDoc,
          actorUid: 'admin-pin',
          actorEmail: 'administrator',
          createdAt: now,
        });
        await batch.commit();
        res.status(200).json({ ok: true, id: expRef.id });
        return;
      }

      res.status(400).json({ error: `Unsupported action: ${String(action)}` });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  }
);
