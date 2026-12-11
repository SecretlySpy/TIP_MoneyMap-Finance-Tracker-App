let activeTestDb = null;

jest.mock("../src/db/client", () => ({
  initializeDatabase: jest.fn(async () => activeTestDb),
}));
jest.mock("../src/store/uiStore", () => ({
  registerFinanceSnapshotProvider: jest.fn(),
  syncRemindersFromStores: jest.fn(async () => {}),
  useUiStore: (selector) => selector({ themePreference: "light", currencySymbol: "₱" }),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

import React from "react";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react-native";
import { TestSqliteDatabase } from "./support/testDatabase";
import { migrateDatabase } from "../src/db/schema";
import {
  CATEGORY_RULES_STORAGE_KEY,
  loadCategoryRules,
  remapCategoryRules,
} from "../src/services/rulesStorage";
import { buildBackup, parseBackup, serializeBackup } from "../src/services/dataTransfer";
import { useFinanceStore } from "../src/store/financeStore";
import { ManageCategoriesScreen } from "../src/screens/ManageCategoriesScreen";
import { EntryScreen } from "../src/screens/EntryScreen";

describe("Category rules store integration, preview/apply safety, and UI flows", () => {
  const navigation = {
    getParent: () => ({ navigate: jest.fn() }),
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
  };

  beforeEach(async () => {
    activeTestDb = new TestSqliteDatabase();
    await migrateDatabase(activeTestDb);
    useFinanceStore.setState({ status: "idle" });
    await useFinanceStore.getState().ensureHydrated();
  });

  afterEach(() => {
    cleanup();
    activeTestDb?.close();
    activeTestDb = null;
    jest.restoreAllMocks();
  });

  it("handles missing or corrupt app_metadata gracefully", async () => {
    expect(await loadCategoryRules({ database: activeTestDb })).toEqual([]);

    await activeTestDb.execute(
      "INSERT INTO app_metadata (key, value) VALUES (?, ?)",
      [CATEGORY_RULES_STORAGE_KEY, "not-valid-json"],
    );
    expect(await loadCategoryRules({ database: activeTestDb })).toEqual([]);
  });

  it("persists rules, prevents opposite-type shadowing, previews/applies atomically, and prunes on category delete", async () => {
    const food = useFinanceStore.getState().categories.find((c) => c.name === "Food" && c.type === "EXPENSE");
    const other = useFinanceStore.getState().categories.find((c) => c.name === "Other" && c.type === "EXPENSE");
    const allowance = useFinanceStore.getState().categories.find((c) => c.name === "Allowance" && c.type === "INCOME");
    const cash = useFinanceStore.getState().accounts.find((a) => a.type === "CASH");

    // Add EXPENSE rule first, then an INCOME rule with the same keyword on top (prepended)
    await useFinanceStore.getState().addCategoryRule({
      pattern: "jollibee",
      categoryId: food.id,
      matchType: "CONTAINS",
    });
    await useFinanceStore.getState().addCategoryRule({
      pattern: "jollibee",
      categoryId: allowance.id,
      matchType: "CONTAINS",
    });

    await useFinanceStore.getState().addTransaction({
      accountId: cash.id,
      amountMinor: 15_000,
      categoryId: other.id,
      type: "EXPENSE",
      note: "Jollibee lunch",
      dateEpochMillis: new Date(2026, 6, 15, 12).getTime(),
    });

    // INCOME rule must NOT shadow EXPENSE rule for EXPENSE transaction.
    const preview = useFinanceStore.getState().previewCategoryRules();
    expect(preview).toHaveLength(1);
    expect(preview[0]).toMatchObject({ proposedCategoryId: food.id });
    expect(useFinanceStore.getState().transactions[0].categoryId).toBe(other.id);

    const applied = await useFinanceStore.getState().applyCategoryRules();
    expect(applied.updatedCount).toBe(1);
    expect(useFinanceStore.getState().transactions[0].categoryId).toBe(food.id);

    // Deleting an unused custom category prunes its rule.
    const customCat = await useFinanceStore.getState().addCategory({ name: "Snacks", type: "EXPENSE" });
    await useFinanceStore.getState().addCategoryRule({
      pattern: "milk tea",
      categoryId: customCat.id,
      matchType: "CONTAINS",
    });
    expect(useFinanceStore.getState().categoryRules.some((r) => r.categoryId === customCat.id)).toBe(true);

    await useFinanceStore.getState().deleteCategory(customCat.id);
    expect(useFinanceStore.getState().categoryRules.some((r) => r.categoryId === customCat.id)).toBe(false);
  });

  it("renders rules in ManageCategoriesScreen and suggests matching category in EntryScreen without overriding manual picks", async () => {
    const transport = useFinanceStore.getState().categories.find((c) => c.name === "Transport" && c.type === "EXPENSE");
    const rule = await useFinanceStore.getState().addCategoryRule({
      pattern: "grab",
      categoryId: transport.id,
      matchType: "CONTAINS",
    });

    const catScreen = await render(<ManageCategoriesScreen navigation={navigation} />);
    expect(catScreen.getByText('"grab" → Transport')).toBeTruthy();
    expect(catScreen.getByText("Preview & Apply Rules")).toBeTruthy();

    fireEvent.press(catScreen.getByRole("button", { name: `Delete rule ${rule.pattern}` }));
    await waitFor(() => {
      expect(useFinanceStore.getState().categoryRules).toHaveLength(0);
    });
    cleanup();

    // Re-add rule and verify EntryScreen note-based suggestion
    await useFinanceStore.getState().addCategoryRule({
      pattern: "grab",
      categoryId: transport.id,
      matchType: "CONTAINS",
    });
    const entryScreen = await render(<EntryScreen navigation={navigation} />);
    fireEvent.press(entryScreen.getByText("+ Add note"));
    const noteInput = entryScreen.getByPlaceholderText("Lunch — Jollibee");
    fireEvent.changeText(noteInput, "Grab ride to TIP");
    fireEvent.press(entryScreen.getByText("Save note"));

    await waitFor(() => {
      expect(entryScreen.getByText("Suggested by rule: Transport")).toBeTruthy();
    });
  });

  it("remaps and round-trips optional categoryRules in backup v3", () => {
    const rule = {
      id: "rule-grab",
      pattern: "grab",
      categoryId: 1,
      categoryName: "Transport",
      matchType: "STARTS_WITH",
    };
    expect(remapCategoryRules([rule], new Map([[1, 9]]))[0].categoryId).toBe(9);

    const snapshot = {
      accounts: [{ id: 1, name: "Cash", type: "CASH", startingBalanceMinor: 0, isArchived: false }],
      categories: [{ id: 1, name: "Transport", icon: "bus", colorHex: "#2563EB", type: "EXPENSE", isCustom: false }],
      transactions: [],
      transactionGroups: [],
      transfers: [],
      budgets: [],
      recurringRules: [],
      goals: [],
      categoryRules: [rule],
    };
    const serialized = serializeBackup(buildBackup(snapshot));
    expect(parseBackup(serialized).categoryRules).toEqual([rule]);

    const withoutRules = JSON.parse(serialized);
    delete withoutRules.categoryRules;
    expect(parseBackup(JSON.stringify(withoutRules)).categoryRules).toBeUndefined();
  });
});
