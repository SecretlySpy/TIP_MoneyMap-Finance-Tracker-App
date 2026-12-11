/**
 * Encrypted Account Reconciliation Persistence Service.
 * Stores per-account cleared transaction/transfer keys and last-reconciled checkpoints
 * inside SQLCipher `app_metadata` (never plaintext preferences).
 */

export const RECONCILIATION_STORAGE_KEY = "moneymap.reconciliation.v1";
export const RECONCILIATION_STORAGE_VERSION = 1;

const CLEARED_KEY_PATTERN = /^(?:tx|tr):\d+$/;

export function emptyReconciliationState() {
  return {
    version: RECONCILIATION_STORAGE_VERSION,
    accounts: {},
  };
}

/**
 * Safely normalizes arbitrary parsed JSON into a valid reconciliation store shape.
 * @param {unknown} raw
 * @returns {{ version: 1, accounts: Record<string, { clearedKeys: string[], lastReconciledEpochMillis: number | null, lastStatementMinor: number | null }> }}
 */
export function normalizeReconciliationState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyReconciliationState();
  }
  const sourceAccounts = raw.accounts && typeof raw.accounts === "object" && !Array.isArray(raw.accounts)
    ? raw.accounts
    : {};
  const accounts = {};
  for (const [accountKey, entry] of Object.entries(sourceAccounts)) {
    if (!/^\d+$/.test(accountKey) || !entry || typeof entry !== "object" || Array.isArray(entry)) {
      continue;
    }
    const rawKeys = Array.isArray(entry.clearedKeys) ? entry.clearedKeys : [];
    const clearedKeys = [...new Set(
      rawKeys.filter((k) => typeof k === "string" && CLEARED_KEY_PATTERN.test(k)),
    )];
    const lastReconciledEpochMillis =
      Number.isSafeInteger(entry.lastReconciledEpochMillis) && entry.lastReconciledEpochMillis > 0
        ? entry.lastReconciledEpochMillis
        : null;
    const lastStatementMinor = Number.isSafeInteger(entry.lastStatementMinor)
      ? entry.lastStatementMinor
      : null;
    accounts[accountKey] = {
      clearedKeys,
      lastReconciledEpochMillis,
      lastStatementMinor,
    };
  }
  return {
    version: RECONCILIATION_STORAGE_VERSION,
    accounts,
  };
}

function parseRawState(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return emptyReconciliationState();
  }
  try {
    return normalizeReconciliationState(JSON.parse(raw));
  } catch {
    return emptyReconciliationState();
  }
}

async function resolveDatabase(options = {}) {
  if (options.database) {
    return options.database;
  }
  try {
    const { initializeDatabase } = await import("../db/client");
    return await initializeDatabase();
  } catch {
    return null;
  }
}

/**
 * Loads reconciliation checkpoints from SQLCipher `app_metadata`.
 * Never throws on missing or corrupt metadata.
 * @param {{ database?: any }} [options]
 */
export async function loadReconciliationState(options = {}) {
  const database = await resolveDatabase(options);
  if (!database) {
    return emptyReconciliationState();
  }
  try {
    const result = await database.execute(
      "SELECT value FROM app_metadata WHERE key = ?",
      [RECONCILIATION_STORAGE_KEY],
    );
    const value = result?.rows?.[0]?.value;
    return parseRawState(value);
  } catch {
    return emptyReconciliationState();
  }
}

/**
 * Persists normalized reconciliation state to SQLCipher `app_metadata`.
 * @param {object} state
 * @param {{ database?: any }} [options]
 * @returns {Promise<boolean>}
 */
export async function saveReconciliationState(state, options = {}) {
  const database = await resolveDatabase(options);
  if (!database) {
    return false;
  }
  const normalized = normalizeReconciliationState(state);
  await database.execute(
    `INSERT INTO app_metadata (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [RECONCILIATION_STORAGE_KEY, JSON.stringify(normalized)],
  );
  return true;
}

/**
 * Deletes persisted reconciliation state (used during destructive reset or restore).
 * @param {{ database?: any }} [options]
 */
export async function clearReconciliationState(options = {}) {
  const database = options.database ?? null;
  if (!database) {
    return;
  }
  try {
    await database.execute(
      "DELETE FROM app_metadata WHERE key = ?",
      [RECONCILIATION_STORAGE_KEY],
    );
  } catch {
    // Best-effort cleanup during reset
  }
}

/**
 * Remaps reconciliation account/transaction/transfer IDs after backup restore.
 */
export function remapReconciliationState(state, { accountIdMap, transactionIdMap, transferIdMap }) {
  const normalized = normalizeReconciliationState(state);
  const remappedAccounts = {};
  for (const [oldAccountKey, entry] of Object.entries(normalized.accounts)) {
    const newAccountId = accountIdMap.get(Number(oldAccountKey));
    if (newAccountId === undefined) {
      continue;
    }
    const remappedKeys = [];
    for (const key of entry.clearedKeys) {
      const [prefix, idPart] = key.split(":");
      const oldId = Number(idPart);
      if (prefix === "tx") {
        const newId = transactionIdMap.get(oldId);
        if (newId !== undefined) remappedKeys.push(`tx:${newId}`);
      } else if (prefix === "tr") {
        const newId = transferIdMap.get(oldId);
        if (newId !== undefined) remappedKeys.push(`tr:${newId}`);
      }
    }
    remappedAccounts[String(newAccountId)] = {
      clearedKeys: remappedKeys,
      lastReconciledEpochMillis: entry.lastReconciledEpochMillis,
      lastStatementMinor: entry.lastStatementMinor,
    };
  }
  return {
    version: RECONCILIATION_STORAGE_VERSION,
    accounts: remappedAccounts,
  };
}
