let activeTestDb = null;

jest.mock("../src/db/client", () => ({
  initializeDatabase: jest.fn(async () => activeTestDb),
}));
jest.mock("../src/store/uiStore", () => ({
  registerFinanceSnapshotProvider: jest.fn(),
  syncRemindersFromStores: jest.fn(async () => {}),
  useUiStore: (selector) => selector({ themePreference: "light", currencySymbol: "₱" }),
}));
jest.mock("../src/services/localReset", () => ({
  performLocalReset: jest.fn(async () => {}),
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

import { TestSqliteDatabase } from "./support/testDatabase";
import { migrateDatabase } from "../src/db/schema";
import {
  RECONCILIATION_STORAGE_KEY,
  clearReconciliationState,
  emptyReconciliationState,
  loadReconciliationState,
  normalizeReconciliationState,
  remapReconciliationState,
  saveReconciliationState,
} from "../src/services/reconciliationStorage";
import { buildBackup, parseBackup, serializeBackup } from "../src/services/dataTransfer";
import { useFinanceStore } from "../src/store/financeStore";

describe("account reconciliation persistence and store integration", () => {
  beforeEach(async () => {
    activeTestDb = new TestSqliteDatabase();
    await migrateDatabase(activeTestDb);
    useFinanceStore.setState({ status: "idle" });
    await useFinanceStore.getState().ensureHydrated();
  });

  afterEach(() => {
    activeTestDb?.close();
    activeTestDb = null;
  });

  it("returns an empty store when app_metadata is missing or corrupt", async () => {
    expect(await loadReconciliationState({ database: activeTestDb })).toEqual(emptyReconciliationState());

    await activeTestDb.execute(
      "INSERT INTO app_metadata (key, value) VALUES (?, ?)",
      [RECONCILIATION_STORAGE_KEY, "{invalid-json"],
    );
    expect(await loadReconciliationState({ database: activeTestDb })).toEqual(emptyReconciliationState());
  });

  it("persists cleared keys and last-reconciled checkpoints through financeStore refresh, backup restore, and reset", async () => {
    const cash = useFinanceStore.getState().accounts.find((a) => a.type === "CASH");
    const tx = await useFinanceStore.getState().addTransaction({
      accountId: cash.id,
      amountMinor: 12_000,
      categoryName: "Food",
      type: "EXPENSE",
      note: "Canteen lunch",
      dateEpochMillis: new Date(2026, 6, 15, 12).getTime(),
    });

    await useFinanceStore.getState().setAccountClearedKeys(cash.id, [`tx:${tx.id}`]);
    const reconciledAt = new Date(2026, 6, 20, 12).getTime();
    await useFinanceStore.getState().markAccountReconciled(cash.id, {
      clearedKeys: [`tx:${tx.id}`],
      statementMinor: -12_000,
      reconciledAtEpochMillis: reconciledAt,
    });

    await useFinanceStore.getState().refresh();
    const persistedEntry = useFinanceStore.getState().reconciliationState.accounts[String(cash.id)];
    expect(persistedEntry).toEqual({
      clearedKeys: [`tx:${tx.id}`],
      lastReconciledEpochMillis: reconciledAt,
      lastStatementMinor: -12_000,
    });

    const state = useFinanceStore.getState();
    const backup = parseBackup(
      serializeBackup(
        buildBackup({
          accounts: state.accounts,
          categories: state.categories,
          transactions: state.transactions,
          transactionGroups: state.transactionGroups,
          transfers: state.transfers,
          budgets: state.budgets,
          recurringRules: state.recurringRules,
          goals: state.goals,
          reconciliation: state.reconciliationState,
        }),
      ),
    );
    await useFinanceStore.getState().restoreBackup(backup);

    const restoredCash = useFinanceStore.getState().accounts.find((a) => a.type === "CASH");
    const restoredTx = useFinanceStore.getState().transactions[0];
    const restoredEntry = useFinanceStore.getState().reconciliationState.accounts[String(restoredCash.id)];
    expect(restoredEntry.clearedKeys).toEqual([`tx:${restoredTx.id}`]);
    expect(restoredEntry.lastReconciledEpochMillis).toBe(reconciledAt);

    await useFinanceStore.getState().resetLocalData();
    expect(useFinanceStore.getState().reconciliationState).toEqual(emptyReconciliationState());
    expect(await loadReconciliationState({ database: activeTestDb })).toEqual(emptyReconciliationState());
  });

  it("remaps account, transaction, and transfer keys directly", () => {
    const remapped = remapReconciliationState(
      {
        version: 1,
        accounts: {
          "1": {
            clearedKeys: ["tx:10", "tr:20", "tx:999"],
            lastReconciledEpochMillis: 1_750_000_000_000,
            lastStatementMinor: 42_000,
          },
        },
      },
      {
        accountIdMap: new Map([[1, 5]]),
        transactionIdMap: new Map([[10, 101]]),
        transferIdMap: new Map([[20, 202]]),
      },
    );

    expect(remapped).toEqual({
      version: 1,
      accounts: {
        "5": {
          clearedKeys: ["tx:101", "tr:202"],
          lastReconciledEpochMillis: 1_750_000_000_000,
          lastStatementMinor: 42_000,
        },
      },
    });
  });

  it("round-trips optional reconciliation through backup v3 and accepts legacy backups without it", async () => {
    await saveReconciliationState(
      {
        version: 1,
        accounts: { "1": { clearedKeys: ["tx:1"], lastReconciledEpochMillis: 1_750_000_000_000, lastStatementMinor: 0 } },
      },
      { database: activeTestDb },
    );
    await clearReconciliationState({ database: activeTestDb });
    expect(await loadReconciliationState({ database: activeTestDb })).toEqual(emptyReconciliationState());

    const snapshot = {
      accounts: [{ id: 1, name: "Cash", type: "CASH", startingBalanceMinor: 0, isArchived: false }],
      categories: [{ id: 1, name: "Food", icon: "restaurant", colorHex: "#EA580C", type: "EXPENSE", isCustom: false }],
      transactions: [],
      transactionGroups: [],
      transfers: [],
      budgets: [],
      recurringRules: [],
      goals: [],
      reconciliation: normalizeReconciliationState({
        version: 1,
        accounts: {
          "1": { clearedKeys: ["tx:1"], lastReconciledEpochMillis: 1_750_000_000_000, lastStatementMinor: 0 },
        },
      }),
    };
    const serialized = serializeBackup(buildBackup(snapshot));
    const parsed = parseBackup(serialized);
    expect(parsed.reconciliation).toEqual(snapshot.reconciliation);

    const legacyObj = JSON.parse(serialized);
    delete legacyObj.reconciliation;
    const parsedLegacy = parseBackup(JSON.stringify(legacyObj));
    expect(parsedLegacy.reconciliation).toBeUndefined();
  });
});
