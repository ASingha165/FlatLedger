import { base64UrlEncode } from './crypto';

export interface ServiceAccountJson {
  project_id: string;
  client_email: string;
  private_key: string;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function getFirestoreAccessToken(sa: ServiceAccountJson): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned)
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(sig))}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const data = (await res.json()) as { access_token?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || 'Failed to obtain Firestore access token');
  }
  return data.access_token;
}

type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values: FsValue[] } }
  | { mapValue: { fields: Record<string, FsValue> } };

export function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return { integerValue: String(Math.trunc(val)) };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFsValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values ?? []).map(fromFsValue);
  if ('mapValue' in val) {
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      obj[k] = fromFsValue(v);
    }
    return obj;
  }
  return undefined;
}

export function toFsFields(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }
  return fields;
}

export function fromFsDoc(doc: { fields?: Record<string, FsValue> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = fromFsValue(v);
  }
  return out;
}

export class FirestoreRestClient {
  private baseUrl: string;
  private docPrefix: string;

  constructor(
    private projectId: string,
    private accessToken: string
  ) {
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    this.docPrefix = `projects/${projectId}/databases/(default)/documents`;
  }

  async getDoc(path: string): Promise<Record<string, unknown> | null> {
    const res = await fetch(`${this.baseUrl}/${path}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore getDoc failed (${res.status})`);
    const json = (await res.json()) as { fields?: Record<string, FsValue> };
    return fromFsDoc(json);
  }

  async setDoc(path: string, data: Record<string, unknown>): Promise<void> {
    const res = await fetch(`${this.baseUrl}/${path}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields: toFsFields(data) }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Firestore setDoc failed (${res.status}): ${text}`);
    }
  }

  async deleteDoc(path: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/${path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Firestore deleteDoc failed (${res.status})`);
    }
  }

  async listCollection(path: string): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
    const res = await fetch(`${this.baseUrl}/${path}?pageSize=200`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok) throw new Error(`Firestore listCollection failed (${res.status})`);
    const json = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FsValue> }>;
    };
    return (json.documents ?? []).map((d) => ({
      id: d.name.split('/').pop() || '',
      data: fromFsDoc(d),
    }));
  }

  async findByField(
    parentPath: string,
    collectionId: string,
    fieldPath: string,
    value: string
  ): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
    const parent = parentPath ? `${this.docPrefix}/${parentPath}` : this.docPrefix;
    const res = await fetch(`${this.baseUrl}:runQuery`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent,
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: value },
            },
          },
          limit: 1,
        },
      }),
    });
    if (!res.ok) throw new Error(`Firestore query failed (${res.status})`);
    const rows = (await res.json()) as Array<{
      document?: { name: string; fields?: Record<string, FsValue> };
    }>;
    return rows
      .filter((r) => Boolean(r.document))
      .map((r) => ({
        id: r.document!.name.split('/').pop() || '',
        data: fromFsDoc(r.document!),
      }));
  }
}
