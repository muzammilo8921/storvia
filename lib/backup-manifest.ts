// Backup integrity: manifest, counts, SHA-256 checksum, verify + restore
// dry-run plan (parity §23 F1/F7/F8). Pure and dependency-free so the same
// code verifies a backup in the browser, an API route or a script. This
// module deliberately does NOT write/restore anything — restore execution
// stays with the authorised server route that consumes `restorePlan()`.

export const BACKUP_KIND = 'storvia-backup';
export const BACKUP_VERSION = 2;

// Shape aligned with lib/store-settings isSecretSettingsKey (next25):
// bearer/securedKey/hashKey/salt/passphrase/databaseUrl/private* rode
// into backups while the settings payload stripped them.
const SECRET_KEY = /(^key$|token|secret|password|passwd|passphrase|pass|session|jwt|iban|api[-_]?key|private|credential|authorization|bearer|otp|giftcardcode|storecreditcode|checkoutkey|paymentref|securedkey|hashkey|keyhash|codehash|codeenc|salt|signing|accesskey|encryptionkey|connectionstring|databaseurl|dsn)/i;
// next40: batch63 settings shapes (pin/cvv/cardNumber, bank* except the
// shopper-visible bankDetails/bankTransferEnabled, slugHistory) were
// stripped from the settings payload but rode into this output.
const isSecretKey=(k:string)=>k==='slugHistory'
 ||/(^|[^a-z])(pin|cvv|cvc)([^a-z]|$)|Pin(?![a-z])|pinCode|cardNumber|cardNo$/i.test(k)
 ||(/^bank/i.test(k)&&k!=='bankDetails'&&k!=='bankTransferEnabled')
 ||SECRET_KEY.test(k)
 ||/oauth|cookie(?!Consent)/i.test(k)||/[Pp]wd(?![a-z])|PWD|[Aa]uth(?=[A-Z0-9_-]|$)|AUTH/.test(k)
 ||/certificate|signature/i.test(k) // batch65 cert/signature/hash/auth/pwd, aligned with store-settings
 ||/(^|[^a-z])(cert|sig|hash|auth|pwd)([^a-z]|$)|Cert(?![a-z])|Sig(?![a-z])|Hash(?![a-z])|Auth(?![a-z])|Pwd(?![a-z])/.test(k);

/** Stable JSON: object keys sorted at every depth, so checksums are portable. */
export function canonicalJson(value: unknown, depth = 0): string {
  // Depth cap: verifyBackup runs this on a caller-supplied file before
  // stripSecrets, so crafted deep nesting stack-overflowed the verify.
  // Past the cap the subtree hashes as null — checksum mismatch, fail
  // closed, never a crash. Real backups nest a few levels.
  if (depth >= 64) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v, depth + 1)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v, depth + 1)}`).join(',')}}`;
}

// Pure-JS SHA-256 (FIPS 180-4) — no Node/WebCrypto dependency, sync + testable.
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));

  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let chunk = 0; chunk < padded.length; chunk += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(chunk + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) >>> 0);
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('');
}

/** Deep-clone with secret-looking keys removed; returns what was stripped. */
export function stripSecrets<T>(value: T): { data: T; strippedPaths: string[] } {
  const strippedPaths: string[] = [];
  const walk = (v: unknown, path: string, depth = 0): unknown => {
    if (Array.isArray(v)) return depth >= 12 ? null : v.map((item, i) => walk(item, `${path}[${i}]`, depth + 1));
    if (v && typeof v === 'object') {
      if (depth >= 12) return null;
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
        if (isSecretKey(key) || key === '__proto__' || key === 'constructor' || key === 'prototype') { strippedPaths.push(path ? `${path}.${key}` : key); continue; }
        out[key] = walk(val, path ? `${path}.${key}` : key, depth + 1);
      }
      return out;
    }
    return v;
  };
  return { data: walk(value, '') as T, strippedPaths };
}

export type BackupCollections = Record<string, unknown[]>;
export type BackupManifest = {
  kind: typeof BACKUP_KIND; version: number; exportedAt: string;
  storeSlug?: string; totalRecords: number;
  collections: Record<string, { count: number; checksum: string }>;
  checksum: string;
};
export type BackupFile = { manifest: BackupManifest; data: BackupCollections };

/** Build a verifiable backup: secrets stripped, per-collection + total checksums. */
export function buildBackup(
  data: BackupCollections,
  meta: { storeSlug?: string; exportedAt?: string } = {},
): BackupFile & { strippedPaths: string[] } {
  const { data: clean, strippedPaths } = stripSecrets(data);
  const collections: BackupManifest['collections'] = {};
  let totalRecords = 0;
  for (const name of Object.keys(clean).sort()) {
    const rows = Array.isArray(clean[name]) ? clean[name] : [];
    collections[name] = { count: rows.length, checksum: sha256Hex(canonicalJson(rows)) };
    totalRecords += rows.length;
  }
  const manifest: BackupManifest = {
    kind: BACKUP_KIND, version: BACKUP_VERSION,
    exportedAt: meta.exportedAt ?? new Date().toISOString(),
    ...(meta.storeSlug ? { storeSlug: meta.storeSlug } : {}),
    totalRecords, collections, checksum: sha256Hex(canonicalJson(clean)),
  };
  return { manifest, data: clean, strippedPaths };
}

export type VerifyResult = {
  ok: boolean; errors: string[]; warnings: string[];
  totalRecords: number; collections: Record<string, number>;
};

/** Verify kind/version/counts/checksums and that no secrets slipped in. */
export function verifyBackup(input: unknown): VerifyResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fail = (msg: string): VerifyResult => ({ ok: false, errors: [msg], warnings, totalRecords: 0, collections: {} });
  if (!input || typeof input !== 'object') return fail('Backup is not an object.');
  const { manifest, data } = input as Partial<BackupFile>;
  if (!manifest || typeof manifest !== 'object') return fail('Missing manifest — not a Storvia backup v2 file.');
  if (manifest.kind !== BACKUP_KIND) errors.push(`Unexpected kind "${String(manifest.kind)}".`);
  if (manifest.version !== BACKUP_VERSION) errors.push(`Unsupported backup version ${String(manifest.version)} (expected ${BACKUP_VERSION}).`);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('Missing backup data.');
  if (!manifest.exportedAt || Number.isNaN(Date.parse(manifest.exportedAt))) warnings.push('Export date missing or invalid.');

  const collections: Record<string, number> = {};
  let totalRecords = 0;
  for (const [name, rows] of Object.entries(data)) {
    if (!Array.isArray(rows)) { errors.push(`Collection "${name}" is not a list.`); continue; }
    collections[name] = rows.length;
    totalRecords += rows.length;
    const declared = manifest.collections?.[name];
    if (!declared) { warnings.push(`Collection "${name}" is not in the manifest.`); continue; }
    if (declared.count !== rows.length) errors.push(`"${name}" count mismatch: manifest ${declared.count}, file ${rows.length}.`);
    if (declared.checksum !== sha256Hex(canonicalJson(rows))) errors.push(`"${name}" checksum mismatch — file was changed or corrupted.`);
  }
  for (const name of Object.keys(manifest.collections ?? {})) {
    if (!(name in data)) errors.push(`Collection "${name}" is in the manifest but missing from the file.`);
  }
  if (manifest.totalRecords !== totalRecords) {
    errors.push(`Total records mismatch: manifest ${String(manifest.totalRecords)}, file ${totalRecords}.`);
  }
  if (manifest.checksum !== sha256Hex(canonicalJson(data))) {
    errors.push('Overall checksum mismatch — file was changed or corrupted.');
  }
  const { strippedPaths } = stripSecrets(data);
  if (strippedPaths.length) {
    errors.push(`Backup contains secret-looking fields (${strippedPaths.slice(0, 5).join(', ')}${strippedPaths.length > 5 ? '…' : ''}) — do not restore or share it.`);
  }
  return { ok: errors.length === 0, errors, warnings, totalRecords, collections };
}

/** What changed between two backups, per collection (counts + checksum). */
export function diffBackups(a: BackupFile, b: BackupFile): {
  collection: string; before: number; after: number; change: 'added' | 'removed' | 'changed' | 'same';
}[] {
  const names = new Set([...Object.keys(a.manifest.collections), ...Object.keys(b.manifest.collections)]);
  return [...names].sort().map((collection) => {
    const before = a.manifest.collections[collection];
    const after = b.manifest.collections[collection];
    const change = !before ? 'added' : !after ? 'removed'
      : before.checksum !== after.checksum ? 'changed' : 'same';
    return { collection, before: before?.count ?? 0, after: after?.count ?? 0, change };
  });
}

// Restore order respects references: store/collections before products,
// products/customers before orders, money codes last.
const RESTORE_ORDER = [
  'store', 'collections', 'products', 'variants', 'pages', 'posts', 'menus',
  'discounts', 'customers', 'orders', 'orderItems', 'reviews',
  'giftCards', 'redirects', 'subscribers', 'staff',
];

export type RestorePlan = {
  ok: boolean; errors: string[]; warnings: string[];
  steps: { collection: string; records: number; action: 'restore' | 'skip' }[];
  totalRecords: number;
};

/**
 * Dry-run restore plan: verify first, then ordered steps. Partial restore
 * via `only`; orders/customers can be excluded when cloning a store.
 * Execution (auth, transactions, ID remapping) is the server route's job.
 */
export function restorePlan(
  input: unknown,
  opts: { only?: string[]; excludeOrdersAndCustomers?: boolean } = {},
): RestorePlan {
  const verified = verifyBackup(input);
  if (!verified.ok) return { ok: false, errors: verified.errors, warnings: verified.warnings, steps: [], totalRecords: 0 };
  const warnings = [...verified.warnings,
    'Payment connections, domains and mail credentials are never in a backup — reconnect them after restore.'];
  const excluded = new Set<string>();
  if (opts.excludeOrdersAndCustomers) { excluded.add('orders'); excluded.add('orderItems'); excluded.add('customers'); }
  const present = Object.keys(verified.collections);
  const ordered = [...RESTORE_ORDER.filter((c) => present.includes(c)),
    ...present.filter((c) => !RESTORE_ORDER.includes(c)).sort()];
  const steps = ordered.map((collection) => ({
    collection, records: verified.collections[collection],
    action: (excluded.has(collection) || (opts.only && !opts.only.includes(collection)) ? 'skip' : 'restore') as 'restore' | 'skip',
  }));
  return {
    ok: true, errors: [], warnings, steps,
    totalRecords: steps.filter((s) => s.action === 'restore').reduce((sum, s) => sum + s.records, 0),
  };
}
