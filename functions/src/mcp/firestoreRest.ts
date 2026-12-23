// Lightweight Firestore REST client for MCP bearer-token verification.
// Uses Node's built-in fetch and Cloud Run's metadata server so auth requests
// avoid initializing firebase-admin and the Firestore SDK on cold start.

const METADATA_BASE = "http://metadata.google.internal/computeMetadata/v1";
const METADATA_HEADERS = { "Metadata-Flavor": "Google" };
const TOKEN_REFRESH_MARGIN_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  stringValue?: string;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

interface BatchGetEntry {
  found?: FirestoreDocument;
  missing?: string;
}

export interface RestAuthContext {
  readonly baseUrl: string;
  readonly documentsPrefix: string;
  readonly authHeader: string;
}

let cachedToken: { value: string; expiresAtMs: number } | null = null;
let inFlightToken: Promise<string> | null = null;
let cachedProjectId: string | null = null;

function readEnvProjectId(): string | null {
  const direct = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  if (direct) return direct;
  if (process.env.FIREBASE_CONFIG) {
    try {
      const parsed = JSON.parse(process.env.FIREBASE_CONFIG) as { projectId?: unknown };
      if (typeof parsed.projectId === "string" && parsed.projectId) {
        return parsed.projectId;
      }
    } catch {
      // Ignore malformed FIREBASE_CONFIG and fall back.
    }
  }
  return null;
}

async function resolveProjectId(): Promise<string> {
  if (cachedProjectId) return cachedProjectId;
  const fromEnv = readEnvProjectId();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return fromEnv;
  }
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    cachedProjectId = "demo-billmates";
    return cachedProjectId;
  }
  const response = await fetch(`${METADATA_BASE}/project/project-id`, {
    headers: METADATA_HEADERS,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Metadata project-id request failed: HTTP ${response.status}`);
  }
  const projectId = (await response.text()).trim();
  if (!projectId) {
    throw new Error("Metadata server returned an empty project-id.");
  }
  cachedProjectId = projectId;
  return projectId;
}

async function fetchMetadataAccessToken(): Promise<string> {
  const nowMs = Date.now();
  if (cachedToken && cachedToken.expiresAtMs > nowMs + TOKEN_REFRESH_MARGIN_MS) {
    return cachedToken.value;
  }
  if (inFlightToken) return inFlightToken;

  inFlightToken = (async () => {
    try {
      const response = await fetch(
        `${METADATA_BASE}/instance/service-accounts/default/token`,
        {
          headers: METADATA_HEADERS,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        throw new Error(`Metadata token request failed: HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        access_token?: unknown;
        expires_in?: unknown;
      };
      if (typeof data.access_token !== "string" || !data.access_token) {
        throw new Error("Metadata server returned an invalid access token.");
      }
      const expiresInMs =
        typeof data.expires_in === "number" && data.expires_in > 0
          ? data.expires_in * 1000
          : 5 * 60_000;
      cachedToken = {
        value: data.access_token,
        expiresAtMs: Date.now() + expiresInMs,
      };
      return cachedToken.value;
    } finally {
      inFlightToken = null;
    }
  })();
  return inFlightToken;
}

function decodeValue(value: FirestoreValue): unknown {
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("stringValue" in value) return value.stringValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) {
    return (value.arrayValue?.values ?? []).map(decodeValue);
  }
  if ("mapValue" in value) {
    return decodeFields(value.mapValue?.fields);
  }
  return undefined;
}

function decodeFields(
  fields?: Record<string, FirestoreValue>,
): Record<string, unknown> {
  if (!fields) return {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = decodeValue(value);
  }
  return result;
}

export async function prepareRestAuth(): Promise<RestAuthContext> {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulatorHost) {
    const projectId = await resolveProjectId();
    const documentsPrefix = `projects/${projectId}/databases/(default)/documents`;
    return {
      baseUrl: `http://${emulatorHost}/v1/${documentsPrefix}`,
      documentsPrefix,
      authHeader: "Bearer owner",
    };
  }
  const [projectId, accessToken] = await Promise.all([
    resolveProjectId(),
    fetchMetadataAccessToken(),
  ]);
  const documentsPrefix = `projects/${projectId}/databases/(default)/documents`;
  return {
    baseUrl: `https://firestore.googleapis.com/v1/${documentsPrefix}`,
    documentsPrefix,
    authHeader: `Bearer ${accessToken}`,
  };
}

export async function restGetDocument(
  ctx: RestAuthContext,
  collection: string,
  docId: string,
): Promise<Record<string, unknown> | null> {
  const url = `${ctx.baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
  const response = await fetch(url, {
    headers: { Authorization: ctx.authHeader },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Firestore REST GET failed: HTTP ${response.status}`);
  }
  const doc = (await response.json()) as FirestoreDocument;
  return decodeFields(doc.fields);
}

export async function restBatchGetDocuments(
  ctx: RestAuthContext,
  refs: readonly { readonly collection: string; readonly docId: string }[],
): Promise<(Record<string, unknown> | null)[]> {
  const paths = refs.map(
    ({ collection, docId }) => `${ctx.documentsPrefix}/${collection}/${docId}`,
  );
  const response = await fetch(`${ctx.baseUrl}:batchGet`, {
    method: "POST",
    headers: {
      Authorization: ctx.authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ documents: paths }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Firestore REST batchGet failed: HTTP ${response.status}`);
  }
  const entries = (await response.json()) as BatchGetEntry[];
  const byPath = new Map<string, Record<string, unknown> | null>();
  for (const entry of entries) {
    if (entry.found) {
      byPath.set(entry.found.name, decodeFields(entry.found.fields));
    } else if (entry.missing) {
      byPath.set(entry.missing, null);
    }
  }
  return paths.map((path) => byPath.get(path) ?? null);
}

export async function restPatchStringField(
  ctx: RestAuthContext,
  collection: string,
  docId: string,
  field: string,
  value: string,
): Promise<void> {
  const url =
    `${ctx.baseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}` +
    `?updateMask.fieldPaths=${encodeURIComponent(field)}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: ctx.authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: {
        [field]: { stringValue: value },
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Firestore REST PATCH failed: HTTP ${response.status}`);
  }
}
