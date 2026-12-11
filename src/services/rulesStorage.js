/**
 * Encrypted Category Rules Persistence Service.
 * Stores user-defined merchant/note keyword rules inside SQLCipher `app_metadata`.
 * Never mutates transactions automatically; rules only run on preview/confirm or entry suggestion.
 */

export const CATEGORY_RULES_STORAGE_KEY = "moneymap.category_rules.v1";
export const CATEGORY_RULES_STORAGE_VERSION = 1;

const VALID_MATCH_TYPES = new Set(["CONTAINS", "EXACT", "STARTS_WITH"]);

export function normalizeCategoryRules(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object" && Array.isArray(raw.rules)) {
    list = raw.rules;
  }
  const seenIds = new Set();
  const normalized = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const pattern = typeof item.pattern === "string" ? item.pattern.trim().toLowerCase() : "";
    const categoryId = Number(item.categoryId);
    if (!pattern || !Number.isSafeInteger(categoryId) || categoryId <= 0) continue;
    const matchType = VALID_MATCH_TYPES.has(item.matchType) ? item.matchType : "CONTAINS";
    const id = typeof item.id === "string" && item.id.trim().length > 0
      ? item.id.trim()
      : `rule:${pattern}:${categoryId}:${matchType}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    normalized.push({
      id,
      pattern,
      categoryId,
      categoryName: typeof item.categoryName === "string" && item.categoryName.trim().length > 0
        ? item.categoryName.trim()
        : "Categorized",
      matchType,
    });
  }
  return normalized;
}

function parseRawRules(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return [];
  }
  try {
    return normalizeCategoryRules(JSON.parse(raw));
  } catch {
    return [];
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
 * Loads category rules from SQLCipher `app_metadata`. Never throws on missing/corrupt data.
 * @param {{ database?: any }} [options]
 */
export async function loadCategoryRules(options = {}) {
  const database = await resolveDatabase(options);
  if (!database) {
    return [];
  }
  try {
    const result = await database.execute(
      "SELECT value FROM app_metadata WHERE key = ?",
      [CATEGORY_RULES_STORAGE_KEY],
    );
    return parseRawRules(result?.rows?.[0]?.value);
  } catch {
    return [];
  }
}

/**
 * Persists category rules into SQLCipher `app_metadata`.
 * @param {Array<object>} rules
 * @param {{ database?: any }} [options]
 */
export async function saveCategoryRules(rules, options = {}) {
  const database = await resolveDatabase(options);
  if (!database) {
    return false;
  }
  const normalized = normalizeCategoryRules(rules);
  await database.execute(
    `INSERT INTO app_metadata (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [
      CATEGORY_RULES_STORAGE_KEY,
      JSON.stringify({ version: CATEGORY_RULES_STORAGE_VERSION, rules: normalized }),
    ],
  );
  return true;
}

/**
 * Clears category rules from SQLCipher `app_metadata`.
 * @param {{ database?: any }} [options]
 */
export async function clearCategoryRules(options = {}) {
  const database = options.database ?? null;
  if (!database) {
    return;
  }
  try {
    await database.execute(
      "DELETE FROM app_metadata WHERE key = ?",
      [CATEGORY_RULES_STORAGE_KEY],
    );
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Remaps category IDs on rules during backup restore.
 */
export function remapCategoryRules(rules, categoryIdMap) {
  const normalized = normalizeCategoryRules(rules);
  const remapped = [];
  for (const rule of normalized) {
    const nextCategoryId = categoryIdMap.get(rule.categoryId);
    if (nextCategoryId === undefined) continue;
    remapped.push({
      ...rule,
      categoryId: nextCategoryId,
    });
  }
  return remapped;
}
