import {
  base64UrlEncode,
  hashPinPbkdf2,
  sha256Hex,
  signHmacSession,
  timingSafeEqualBytes,
  verifyHmacSession,
  verifyPinPbkdf2,
} from './crypto';
import {
  FirestoreRestClient,
  getFirestoreAccessToken,
  type ServiceAccountJson,
} from './firestoreRest';

export interface Env {
  FLATLEDGER_KV: KVNamespace;
  ALLOWED_ORIGINS: string;
  FRONTEND_URL: string;
  RECOVERY_FROM_EMAIL: string;
  SESSION_SECRET?: string;
  INITIAL_ADMIN_PIN_HASH?: string;
  ADMIN_RECOVERY_EMAIL?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  RESEND_API_KEY?: string;
}

interface SessionPayload {
  buildingId: string;
  csrfToken: string;
  sessionVersion: number;
  exp: number;
}

const SESSION_COOKIE = 'fl_admin_session';
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const PIN_REGEX = /^\d{6}$/;

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const headers: Record<string, string> = {
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Token',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
  if (allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(
  req: Request,
  env: Env,
  status: number,
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(req, env),
      ...extraHeaders,
    },
  });
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

async function getSessionVersion(env: Env, buildingId: string): Promise<number> {
  const raw = await env.FLATLEDGER_KV.get(`session_version:${buildingId}`);
  const parsed = raw ? Number(raw) : 1;
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

async function bumpSessionVersion(env: Env, buildingId: string): Promise<number> {
  const next = (await getSessionVersion(env, buildingId)) + 1;
  await env.FLATLEDGER_KV.put(`session_version:${buildingId}`, String(next));
  return next;
}

async function getStoredPinHash(env: Env, buildingId: string): Promise<string | null> {
  const kvHash = await env.FLATLEDGER_KV.get(`pin_hash:${buildingId}`);
  if (kvHash) return kvHash;
  return env.INITIAL_ADMIN_PIN_HASH || null;
}

async function getFirestore(env: Env): Promise<FirestoreRestClient> {
  if (!env.FIREBASE_SERVICE_ACCOUNT) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT secret is not configured.');
  }
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as ServiceAccountJson;
  const token = await getFirestoreAccessToken(sa);
  return new FirestoreRestClient(sa.project_id, token);
}

async function writeAuditLog(
  fs: FirestoreRestClient,
  buildingId: string,
  entry: {
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    before?: unknown;
    after?: unknown;
  }
) {
  const id = crypto.randomUUID();
  await fs.setDoc(`buildings/${buildingId}/auditLogs/${id}`, {
    id,
    ...entry,
    before: entry.before ?? null,
    after: entry.after ?? null,
    actorUid: 'admin-pin',
    actorEmail: 'administrator',
    createdAt: new Date().toISOString(),
  });
}

async function requireAuthenticatedSession(
  req: Request,
  env: Env,
  buildingId: string
): Promise<SessionPayload | null> {
  if (!env.SESSION_SECRET) return null;
  const cookies = parseCookies(req.headers.get('Cookie'));
  const token = cookies[SESSION_COOKIE];
  const csrf = req.headers.get('X-CSRF-Token');
  if (!token || !csrf) return null;
  const session = await verifyHmacSession<SessionPayload>(token, env.SESSION_SECRET);
  if (!session) return null;
  if (session.buildingId !== buildingId || session.csrfToken !== csrf) return null;
  const currentVersion = await getSessionVersion(env, buildingId);
  if (session.sessionVersion !== currentVersion) return null;
  return session;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      const hasPin = Boolean(await getStoredPinHash(env, 'default-building'));
      return jsonResponse(req, env, 200, {
        ok: true,
        service: 'flatledger-worker',
        configured: {
          pin: hasPin,
          session: Boolean(env.SESSION_SECRET),
          firebase: Boolean(env.FIREBASE_SERVICE_ACCOUNT),
          email: Boolean(env.RESEND_API_KEY && env.ADMIN_RECOVERY_EMAIL),
        },
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(req, env, 405, { error: 'Method not allowed' });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const buildingId =
      typeof body.buildingId === 'string' && body.buildingId.trim()
        ? body.buildingId.trim()
        : 'default-building';

    try {
      if (url.pathname === '/verifyAdminPin') {
        if (!env.SESSION_SECRET) {
          return jsonResponse(req, env, 503, {
            error: 'Server session secret is not configured.',
          });
        }
        const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
        if (!PIN_REGEX.test(pin)) {
          return jsonResponse(req, env, 400, {
            error: 'PIN must be exactly 6 numeric digits.',
          });
        }

        const ip = (req.headers.get('CF-Connecting-IP') || 'unknown').replace(
          /[^a-zA-Z0-9._:-]/g,
          '_'
        );
        const rateKey = `rate:${buildingId}:${ip}`;
        const rateRaw = await env.FLATLEDGER_KV.get(rateKey);
        const rate = rateRaw
          ? (JSON.parse(rateRaw) as { attempts: number; lockedUntil: number })
          : { attempts: 0, lockedUntil: 0 };

        if (rate.lockedUntil && Date.now() < rate.lockedUntil) {
          return jsonResponse(req, env, 429, {
            error: 'Too many incorrect PIN attempts. Please wait 15 minutes and try again.',
          });
        }

        const storedHash = await getStoredPinHash(env, buildingId);
        if (!storedHash) {
          return jsonResponse(req, env, 503, {
            error: 'Administrator PIN has not been provisioned yet.',
          });
        }

        const valid = await verifyPinPbkdf2(pin, storedHash);
        if (!valid) {
          const nextAttempts = rate.attempts + 1;
          const locked = nextAttempts >= MAX_PIN_ATTEMPTS;
          await env.FLATLEDGER_KV.put(
            rateKey,
            JSON.stringify({
              attempts: locked ? 0 : nextAttempts,
              lockedUntil: locked ? Date.now() + LOCKOUT_SECONDS * 1000 : 0,
            }),
            { expirationTtl: LOCKOUT_SECONDS }
          );
          return jsonResponse(req, env, locked ? 429 : 401, {
            error: locked
              ? 'Too many incorrect PIN attempts. Admin Mode locked for 15 minutes.'
              : 'Incorrect 6-digit Administrator PIN.',
          });
        }

        await env.FLATLEDGER_KV.delete(rateKey);

        const csrfToken = base64UrlEncode(crypto.getRandomValues(new Uint8Array(24)));
        const sessionVersion = await getSessionVersion(env, buildingId);
        const sessionToken = await signHmacSession(
          {
            buildingId,
            csrfToken,
            sessionVersion,
            exp: Date.now() + SESSION_TTL_MS,
          },
          env.SESSION_SECRET
        );

        return jsonResponse(
          req,
          env,
          200,
          { ok: true, csrfToken },
          {
            'Set-Cookie': `${SESSION_COOKIE}=${encodeURIComponent(sessionToken)}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
          }
        );
      }

      if (url.pathname === '/logoutAdmin') {
        return jsonResponse(
          req,
          env,
          200,
          { ok: true },
          {
            'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`,
          }
        );
      }

      if (url.pathname === '/changePin') {
        const session = await requireAuthenticatedSession(req, env, buildingId);
        if (!session) {
          return jsonResponse(req, env, 401, {
            error: 'Administrator session expired or invalid.',
          });
        }
        const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : '';
        const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : '';
        if (!PIN_REGEX.test(currentPin) || !PIN_REGEX.test(newPin)) {
          return jsonResponse(req, env, 400, {
            error: 'Both current and new PINs must be exactly 6 numeric digits.',
          });
        }
        const storedHash = await getStoredPinHash(env, buildingId);
        if (!storedHash || !(await verifyPinPbkdf2(currentPin, storedHash))) {
          return jsonResponse(req, env, 401, {
            error: 'Current PIN is incorrect.',
          });
        }

        const nextHash = await hashPinPbkdf2(newPin);
        await env.FLATLEDGER_KV.put(`pin_hash:${buildingId}`, nextHash);
        await bumpSessionVersion(env, buildingId);

        if (env.FIREBASE_SERVICE_ACCOUNT) {
          const fs = await getFirestore(env);
          await writeAuditLog(fs, buildingId, {
            action: 'CHANGE_PIN',
            entityType: 'settings',
            entityId: 'admin-pin',
            summary: 'Administrator changed 6-digit PIN and invalidated prior sessions',
          });
        }

        return jsonResponse(
          req,
          env,
          200,
          { ok: true },
          {
            'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`,
          }
        );
      }

      if (url.pathname === '/requestPinRecovery') {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (!email) {
          return jsonResponse(req, env, 400, { error: 'Recovery email is required.' });
        }

        const registered = (env.ADMIN_RECOVERY_EMAIL || '').trim().toLowerCase();
        const encoder = new TextEncoder();
        const matched =
          Boolean(registered) &&
          timingSafeEqualBytes(encoder.encode(email), encoder.encode(registered));

        if (matched) {
          if (!env.RESEND_API_KEY) {
            return jsonResponse(req, env, 503, {
              error: 'Transactional email provider (RESEND_API_KEY) is not configured.',
            });
          }
          const rawToken = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
          const tokenHash = await sha256Hex(rawToken);
          await env.FLATLEDGER_KV.put(
            `recovery:${tokenHash}`,
            JSON.stringify({ buildingId, createdAt: Date.now() }),
            { expirationTtl: 15 * 60 }
          );

          const recoveryUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/admin/security?recoveryToken=${encodeURIComponent(rawToken)}`;
          const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${env.RESEND_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: env.RECOVERY_FROM_EMAIL || 'FlatLedger <onboarding@resend.dev>',
              to: [registered],
              subject: 'FlatLedger Administrator PIN Recovery',
              html: `<p>A request was made to reset your FlatLedger 6-digit Administrator PIN.</p><p><a href="${recoveryUrl}">Click here to set a new 6-digit PIN</a> (expires in 15 minutes, single-use).</p><p>If you did not request this, you can safely ignore this email.</p>`,
            }),
          });
          if (!emailRes.ok) {
            return jsonResponse(req, env, 502, {
              error: 'Failed to deliver recovery email.',
            });
          }

          if (env.FIREBASE_SERVICE_ACCOUNT) {
            const fs = await getFirestore(env);
            await writeAuditLog(fs, buildingId, {
              action: 'REQUEST_PIN_RECOVERY',
              entityType: 'settings',
              entityId: 'admin-pin',
              summary: 'Requested administrator PIN recovery link',
            });
          }
        }

        return jsonResponse(req, env, 200, {
          ok: true,
          message:
            'If this email matches the registered administrator, a single-use recovery link has been sent.',
        });
      }

      if (url.pathname === '/confirmPinRecovery') {
        const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
        const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : '';
        if (!rawToken || !PIN_REGEX.test(newPin)) {
          return jsonResponse(req, env, 400, {
            error: 'A valid recovery token and 6-digit numeric PIN are required.',
          });
        }

        const tokenHash = await sha256Hex(rawToken);
        const recKey = `recovery:${tokenHash}`;
        const recRaw = await env.FLATLEDGER_KV.get(recKey);
        if (!recRaw) {
          return jsonResponse(req, env, 400, {
            error: 'Recovery link is invalid or has expired.',
          });
        }

        // Single-use: delete immediately
        await env.FLATLEDGER_KV.delete(recKey);
        const rec = JSON.parse(recRaw) as { buildingId: string };
        const targetBuilding = rec.buildingId || buildingId;

        const nextHash = await hashPinPbkdf2(newPin);
        await env.FLATLEDGER_KV.put(`pin_hash:${targetBuilding}`, nextHash);
        await bumpSessionVersion(env, targetBuilding);

        if (env.FIREBASE_SERVICE_ACCOUNT) {
          const fs = await getFirestore(env);
          await writeAuditLog(fs, targetBuilding, {
            action: 'CONFIRM_PIN_RECOVERY',
            entityType: 'settings',
            entityId: 'admin-pin',
            summary: 'Completed PIN recovery and invalidated prior sessions',
          });
        }

        return jsonResponse(req, env, 200, { ok: true });
      }

      if (url.pathname === '/adminMutate') {
        const session = await requireAuthenticatedSession(req, env, buildingId);
        if (!session) {
          return jsonResponse(req, env, 401, {
            error: 'Administrator session expired or invalid.',
          });
        }

        const action = typeof body.action === 'string' ? body.action : '';
        const payload = (body.payload ?? {}) as Record<string, unknown>;
        const fs = await getFirestore(env);
        const now = new Date().toISOString();

        if (action === 'SAVE_SETTINGS') {
          const prev = await fs.getDoc(`buildings/${buildingId}/settings/general`);
          const next = { ...payload, updatedAt: now, updatedBy: 'admin-pin' };
          await fs.setDoc(`buildings/${buildingId}/settings/general`, next);
          await writeAuditLog(fs, buildingId, {
            action: 'UPDATE_SETTINGS',
            entityType: 'settings',
            entityId: 'general',
            summary: 'Updated building settings',
            before: prev,
            after: next,
          });
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'ADD_RESIDENT') {
          const residentName = String(payload.residentName || '').trim();
          const flatNumber = String(payload.flatNumber || '').trim();
          if (!residentName) {
            return jsonResponse(req, env, 400, { error: 'Resident name is required.' });
          }
          const id = crypto.randomUUID();
          const resDoc = {
            id,
            residentName,
            flatNumber,
            active: true,
            customValues: {},
            createdAt: now,
            updatedAt: now,
          };
          await fs.setDoc(`buildings/${buildingId}/residents/${id}`, resDoc);
          await writeAuditLog(fs, buildingId, {
            action: 'ADD_RESIDENT',
            entityType: 'resident',
            entityId: id,
            summary: `Added resident ${residentName}`,
            after: resDoc,
          });
          return jsonResponse(req, env, 200, { ok: true, id });
        }

        if (action === 'UPDATE_RESIDENT') {
          const residentId = String(payload.residentId || '');
          const updates = (payload.updates ?? {}) as Record<string, unknown>;
          const prev = await fs.getDoc(`buildings/${buildingId}/residents/${residentId}`);
          if (!prev) return jsonResponse(req, env, 404, { error: 'Resident not found.' });
          const nextName = String(updates.residentName ?? prev.residentName).trim();
          if (!nextName) {
            return jsonResponse(req, env, 400, { error: 'Resident name cannot be empty.' });
          }
          const next = {
            ...prev,
            ...updates,
            residentName: nextName,
            flatNumber: String(updates.flatNumber ?? prev.flatNumber ?? '').trim(),
            updatedAt: now,
          };
          await fs.setDoc(`buildings/${buildingId}/residents/${residentId}`, next);
          await writeAuditLog(fs, buildingId, {
            action: updates.active === false ? 'DEACTIVATE_RESIDENT' : 'UPDATE_RESIDENT',
            entityType: 'resident',
            entityId: residentId,
            summary: `Updated resident ${next.residentName}`,
            before: prev,
            after: next,
          });
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'DELETE_RESIDENT') {
          const residentId = String(payload.residentId || '');
          const prev = await fs.getDoc(`buildings/${buildingId}/residents/${residentId}`);
          if (prev) {
            await fs.deleteDoc(`buildings/${buildingId}/residents/${residentId}`);
            await writeAuditLog(fs, buildingId, {
              action: 'DELETE_RESIDENT',
              entityType: 'resident',
              entityId: residentId,
              summary: `Deleted resident ${String(prev.residentName || residentId)}`,
              before: prev,
            });
          }
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'MIGRATE_LEGACY_FLAT') {
          const flatId = String(payload.flatId || '');
          const residentId = String(payload.residentId || '');
          if (!flatId || !residentId) {
            return jsonResponse(req, env, 400, { error: 'flatId and residentId are required.' });
          }
          const resident = await fs.getDoc(`buildings/${buildingId}/residents/${residentId}`);
          if (!resident) return jsonResponse(req, env, 404, { error: 'Target resident not found.' });

          const allDues = await fs.listCollection(`buildings/${buildingId}/monthlyDues`);
          let migratedDues = 0;
          for (const d of allDues) {
            if (d.data.flatId === flatId && !d.data.residentId) {
              const year = Number(d.data.year);
              const month = Number(d.data.month);
              const mm = String(month + 1).padStart(2, '0');
              const newDueId = `${year}-${mm}_${residentId}`;
              await fs.setDoc(`buildings/${buildingId}/monthlyDues/${newDueId}`, {
                ...d.data,
                id: newDueId,
                residentId,
                updatedAt: now,
              });
              migratedDues += 1;
            }
          }

          const allPayments = await fs.listCollection(`buildings/${buildingId}/payments`);
          let migratedPayments = 0;
          for (const p of allPayments) {
            if (p.data.flatId === flatId && !p.data.residentId) {
              const year = Number(p.data.year);
              const month = Number(p.data.month);
              const mm = String(month + 1).padStart(2, '0');
              await fs.setDoc(`buildings/${buildingId}/payments/${p.id}`, {
                ...p.data,
                residentId,
                dueId: `${year}-${mm}_${residentId}`,
              });
              migratedPayments += 1;
            }
          }

          await writeAuditLog(fs, buildingId, {
            action: 'MIGRATE_LEGACY_FLAT',
            entityType: 'resident',
            entityId: residentId,
            summary: `Migrated legacy flat ${flatId} (${migratedDues} dues, ${migratedPayments} payments) to resident ${String(resident.residentName)}`,
          });
          return jsonResponse(req, env, 200, { ok: true, migratedDues, migratedPayments });
        }

        if (action === 'ADD_FLAT') {
          const flatNumber = String(payload.flatNumber || '').trim();
          const flatName = String(payload.flatName || '').trim();
          if (!flatNumber) return jsonResponse(req, env, 400, { error: 'Flat number is required.' });
          const id = crypto.randomUUID();
          const flatDoc = {
            id,
            flatNumber,
            flatName,
            active: true,
            customValues: {},
            createdAt: now,
            updatedAt: now,
          };
          await fs.setDoc(`buildings/${buildingId}/flats/${id}`, flatDoc);
          await writeAuditLog(fs, buildingId, {
            action: 'ADD_FLAT',
            entityType: 'flat',
            entityId: id,
            summary: `Added flat ${flatNumber}`,
            after: flatDoc,
          });
          return jsonResponse(req, env, 200, { ok: true, id });
        }

        if (action === 'UPDATE_FLAT') {
          const flatId = String(payload.flatId || '');
          const updates = (payload.updates ?? {}) as Record<string, unknown>;
          const prev = await fs.getDoc(`buildings/${buildingId}/flats/${flatId}`);
          if (!prev) return jsonResponse(req, env, 404, { error: 'Flat not found.' });
          const next = {
            ...prev,
            ...updates,
            flatNumber: String(updates.flatNumber ?? prev.flatNumber).trim(),
            flatName: String(updates.flatName ?? prev.flatName).trim(),
            updatedAt: now,
          };
          await fs.setDoc(`buildings/${buildingId}/flats/${flatId}`, next);
          await writeAuditLog(fs, buildingId, {
            action: updates.active === false ? 'DEACTIVATE_FLAT' : 'UPDATE_FLAT',
            entityType: 'flat',
            entityId: flatId,
            summary: `Updated flat ${next.flatNumber}`,
            before: prev,
            after: next,
          });
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'DELETE_FLAT') {
          const flatId = String(payload.flatId || '');
          const prev = await fs.getDoc(`buildings/${buildingId}/flats/${flatId}`);
          if (prev) {
            await fs.deleteDoc(`buildings/${buildingId}/flats/${flatId}`);
            await writeAuditLog(fs, buildingId, {
              action: 'DELETE_FLAT',
              entityType: 'flat',
              entityId: flatId,
              summary: `Deleted flat ${String(prev.flatNumber || flatId)}`,
              before: prev,
            });
          }
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'ENSURE_MONTHLY_DUES') {
          const year = Number(payload.year);
          const month = Number(payload.month);
          const defaultDue = Math.max(0, Number(payload.defaultDueAmountPaise || 0));
          const residents = await fs.listCollection(`buildings/${buildingId}/residents`);
          let createdCount = 0;
          const mm = String(month + 1).padStart(2, '0');
          for (const r of residents) {
            if (!r.data.active) continue;
            const dueId = `${year}-${mm}_${r.id}`;
            const existing = await fs.getDoc(`buildings/${buildingId}/monthlyDues/${dueId}`);
            if (!existing) {
              await fs.setDoc(`buildings/${buildingId}/monthlyDues/${dueId}`, {
                id: dueId,
                residentId: r.id,
                year,
                month,
                dueAmountPaise: defaultDue,
                paidAmountPaise: 0,
                customValues: {},
                createdAt: now,
                updatedAt: now,
              });
              createdCount += 1;
            }
          }
          return jsonResponse(req, env, 200, { ok: true, createdCount });
        }

        if (action === 'UPDATE_MONTHLY_DUE') {
          const residentId = String(payload.residentId || payload.flatId || '');
          const year = Number(payload.year);
          const month = Number(payload.month);
          const dueAmountPaise = Number(payload.dueAmountPaise);
          if (!residentId || !Number.isInteger(dueAmountPaise) || dueAmountPaise < 0) {
            return jsonResponse(req, env, 400, { error: 'Invalid resident or due amount.' });
          }
          const mm = String(month + 1).padStart(2, '0');
          const dueId = `${year}-${mm}_${residentId}`;
          const prev = await fs.getDoc(`buildings/${buildingId}/monthlyDues/${dueId}`);
          const next = {
            id: dueId,
            residentId,
            year,
            month,
            dueAmountPaise,
            paidAmountPaise: Number(prev?.paidAmountPaise ?? 0),
            customValues: payload.customValues ?? prev?.customValues ?? {},
            createdAt: prev?.createdAt ?? now,
            updatedAt: now,
          };
          await fs.setDoc(`buildings/${buildingId}/monthlyDues/${dueId}`, next);
          await writeAuditLog(fs, buildingId, {
            action: 'UPDATE_MONTHLY_DUE',
            entityType: 'due',
            entityId: dueId,
            summary: `Set due for ${dueId} to ${dueAmountPaise} paise`,
            before: prev,
            after: next,
          });
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'DELETE_MONTHLY_DUE') {
          const dueId = String(payload.dueId || '');
          const prev = await fs.getDoc(`buildings/${buildingId}/monthlyDues/${dueId}`);
          if (prev) {
            await fs.deleteDoc(`buildings/${buildingId}/monthlyDues/${dueId}`);
            await writeAuditLog(fs, buildingId, {
              action: 'DELETE_MONTHLY_DUE',
              entityType: 'due',
              entityId: dueId,
              summary: `Removed monthly due ${dueId}`,
              before: prev,
            });
          }
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'RECORD_PAYMENT') {
          const amountPaise = Number(payload.amountPaise);
          if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
            return jsonResponse(req, env, 400, { error: 'Invalid payment amount.' });
          }
          const idempotencyKey = String(payload.idempotencyKey || '');
          if (idempotencyKey) {
            const dup = await fs.findByField(
              `buildings/${buildingId}`,
              'payments',
              'idempotencyKey',
              idempotencyKey
            );
            if (dup.length > 0) {
              return jsonResponse(req, env, 200, { ok: true, id: dup[0].id });
            }
          }

          const residentId = String(payload.residentId || payload.flatId || '');
          const year = Number(payload.year);
          const month = Number(payload.month);
          const mm = String(month + 1).padStart(2, '0');
          const dueId = `${year}-${mm}_${residentId}`;
          const prevDue = await fs.getDoc(`buildings/${buildingId}/monthlyDues/${dueId}`);
          await fs.setDoc(`buildings/${buildingId}/monthlyDues/${dueId}`, {
            id: dueId,
            residentId,
            year,
            month,
            dueAmountPaise: Number(
              prevDue?.dueAmountPaise ?? payload.defaultDueAmountPaise ?? 0
            ),
            paidAmountPaise: Number(prevDue?.paidAmountPaise ?? 0) + amountPaise,
            customValues: prevDue?.customValues ?? {},
            createdAt: prevDue?.createdAt ?? now,
            updatedAt: now,
          });

          const payId = crypto.randomUUID();
          const payDoc = {
            id: payId,
            dueId,
            residentId,
            year,
            month,
            amountPaise,
            paymentDate: String(payload.paymentDate || ''),
            remarks: String(payload.remarks || '').trim(),
            status: 'active',
            idempotencyKey,
            createdAt: now,
            createdBy: 'admin-pin',
          };
          await fs.setDoc(`buildings/${buildingId}/payments/${payId}`, payDoc);
          await writeAuditLog(fs, buildingId, {
            action: 'RECORD_PAYMENT',
            entityType: 'payment',
            entityId: payId,
            summary: `Recorded payment of ${amountPaise} paise for ${dueId}`,
            before: prevDue,
            after: payDoc,
          });
          return jsonResponse(req, env, 200, { ok: true, id: payId });
        }

        if (action === 'REVERSE_OR_CORRECT_PAYMENT') {
          const paymentId = String(payload.paymentId || '');
          const orig = await fs.getDoc(`buildings/${buildingId}/payments/${paymentId}`);
          if (!orig) return jsonResponse(req, env, 404, { error: 'Payment not found.' });
          if (orig.status === 'reversed') {
            return jsonResponse(req, env, 400, { error: 'Payment already reversed.' });
          }
          const dueId = String(orig.dueId);
          const due = await fs.getDoc(`buildings/${buildingId}/monthlyDues/${dueId}`);
          await fs.setDoc(`buildings/${buildingId}/payments/${paymentId}`, {
            ...orig,
            status: 'reversed',
          });

          let nextPaid = Math.max(0, Number(due?.paidAmountPaise ?? 0) - Number(orig.amountPaise));
          const correctedAmount =
            payload.correctedAmountPaise !== undefined
              ? Number(payload.correctedAmountPaise)
              : undefined;

          if (correctedAmount !== undefined && Number.isInteger(correctedAmount) && correctedAmount > 0) {
            const repId = crypto.randomUUID();
            await fs.setDoc(`buildings/${buildingId}/payments/${repId}`, {
              id: repId,
              dueId,
              ...(orig.residentId ? { residentId: orig.residentId } : {}),
              ...(orig.flatId ? { flatId: orig.flatId } : {}),
              year: orig.year,
              month: orig.month,
              amountPaise: correctedAmount,
              paymentDate: String(payload.correctedDate || orig.paymentDate),
              remarks: String(payload.reason || orig.remarks || ''),
              status: 'active',
              reversesPaymentId: paymentId,
              createdAt: now,
              createdBy: 'admin-pin',
            });
            nextPaid += correctedAmount;
          }

          if (due) {
            await fs.setDoc(`buildings/${buildingId}/monthlyDues/${dueId}`, {
              ...due,
              paidAmountPaise: nextPaid,
              updatedAt: now,
            });
          }

          await writeAuditLog(fs, buildingId, {
            action: correctedAmount !== undefined ? 'CORRECT_PAYMENT' : 'REVERSE_PAYMENT',
            entityType: 'payment',
            entityId: paymentId,
            summary: String(payload.reason || 'Reversed/corrected payment'),
            before: orig,
            after: { status: 'reversed', correctedAmountPaise: correctedAmount ?? null },
          });
          return jsonResponse(req, env, 200, { ok: true });
        }

        if (action === 'ADD_EXPENSE') {
          const amountPaise = Number(payload.amountPaise);
          if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
            return jsonResponse(req, env, 400, { error: 'Invalid expense amount.' });
          }
          const id = crypto.randomUUID();
          const expDoc = {
            id,
            category: 'Electricity Bill',
            amountPaise,
            billingYear: Number(payload.billingYear),
            billingMonth: Number(payload.billingMonth),
            paymentDate: String(payload.paymentDate || ''),
            remarks: String(payload.remarks || '').trim(),
            status: 'active',
            createdAt: now,
            updatedAt: now,
            createdBy: 'admin-pin',
          };
          await fs.setDoc(`buildings/${buildingId}/expenses/${id}`, expDoc);
          await writeAuditLog(fs, buildingId, {
            action: 'ADD_EXPENSE',
            entityType: 'expense',
            entityId: id,
            summary: `Added Electricity Bill of ${amountPaise} paise`,
            after: expDoc,
          });
          return jsonResponse(req, env, 200, { ok: true, id });
        }

        if (action === 'CORRECT_EXPENSE') {
          const expenseId = String(payload.expenseId || '');
          const updates = (payload.updates ?? {}) as Record<string, unknown>;
          const prev = await fs.getDoc(`buildings/${buildingId}/expenses/${expenseId}`);
          if (!prev) return jsonResponse(req, env, 404, { error: 'Expense not found.' });
          const next = {
            ...prev,
            ...updates,
            updatedAt: now,
          };
          await fs.setDoc(`buildings/${buildingId}/expenses/${expenseId}`, next);
          await writeAuditLog(fs, buildingId, {
            action: updates.status === 'reversed' ? 'REVERSE_EXPENSE' : 'CORRECT_EXPENSE',
            entityType: 'expense',
            entityId: expenseId,
            summary:
              updates.status === 'reversed'
                ? `Voided Electricity Bill ${expenseId}`
                : `Corrected Electricity Bill ${expenseId}`,
            before: prev,
            after: next,
          });
          return jsonResponse(req, env, 200, { ok: true });
        }

        return jsonResponse(req, env, 400, { error: `Unsupported action: ${action}` });
      }

      return jsonResponse(req, env, 404, { error: 'Not found' });
    } catch (err) {
      return jsonResponse(req, env, 500, {
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  },
};
