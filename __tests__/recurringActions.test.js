let activeTestDb = null;

jest.mock("../src/db/client", () => ({
  initializeDatabase: jest.fn(async () => activeTestDb),
}));
jest.mock("../src/store/uiStore", () => ({
  registerFinanceSnapshotProvider: jest.fn(),
  syncRemindersFromStores: jest.fn(async () => {}),
  useUiStore: (selector) => selector({
    themePreference: "light",
    currencySymbol: "₱",
    remindersEnabled: true,
    notificationPermissionDenied: false,
    notificationHint: null,
  }),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

import React from "react";
import { Alert } from "react-native";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react-native";
import { TestSqliteDatabase } from "./support/testDatabase";
import { migrateDatabase } from "../src/db/schema";
import { useFinanceStore } from "../src/store/financeStore";
import { runRecurringCatchUp } from "../src/services/recurringCatchUp";
import { RecurringScreen } from "../src/screens/RecurringScreen";

function futureLocalNoon(daysAhead) {
  const base = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), 12, 0, 0, 0).getTime();
}

describe("Recurring bill quick-pay and snooze store actions + UI", () => {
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

  it("records quick-pay with deterministic source_key, advances schedule, and prevents catch-up duplicates", async () => {
    const dueEpoch = futureLocalNoon(20);
    const rule = await useFinanceStore.getState().addRecurringBill({
      amountMinor: 99_900,
      categoryName: "Bills",
      name: "Dorm Wi-Fi",
      dueEpochMillis: dueEpoch,
      frequency: "MONTHLY",
    });

    const paidAt = Date.now();
    const { transaction, updatedRule } = await useFinanceStore.getState().payRecurringBillNow(rule.id, paidAt);

    expect(transaction.recurringRuleId).toBe(rule.id);
    expect(transaction.scheduledDateEpochMillis).toBe(dueEpoch);
    expect(transaction.sourceKey).toBe(`recurring:${rule.id}:${dueEpoch}`);
    expect(updatedRule.nextRunEpochMillis).toBeGreaterThan(dueEpoch);

    // Running catch-up after the original due date must not duplicate the paid occurrence.
    const catchUp = await runRecurringCatchUp(activeTestDb, {
      nowEpochMillis: dueEpoch + 5 * 24 * 60 * 60 * 1000,
    });
    expect(catchUp.transactionsCreated).toBe(0);
  });

  it("snoozes a recurring bill by N days without altering anchorDay", async () => {
    const dueEpoch = futureLocalNoon(20);
    const rule = await useFinanceStore.getState().addRecurringBill({
      amountMinor: 50_000,
      categoryName: "Bills",
      name: "Water Bill",
      dueEpochMillis: dueEpoch,
      frequency: "MONTHLY",
    });

    const snoozed = await useFinanceStore.getState().snoozeRecurringBill(rule.id, 3);
    expect(snoozed.nextRunEpochMillis).toBe(dueEpoch + 3 * 24 * 60 * 60 * 1000);
    expect(snoozed.anchorDay).toBe(rule.anchorDay);
  });

  it("renders Snooze 3d and Mark paid buttons on RecurringScreen and invokes store actions", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const dueEpoch = futureLocalNoon(15);
    await useFinanceStore.getState().addRecurringBill({
      amountMinor: 75_000,
      categoryName: "Bills",
      name: "Dorm Rent",
      dueEpochMillis: dueEpoch,
      frequency: "MONTHLY",
    });

    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    const screen = await render(<RecurringScreen navigation={navigation} />);

    fireEvent.press(screen.getByRole("button", { name: "Snooze Dorm Rent 3 days" }));
    await waitFor(() => {
      const updated = useFinanceStore.getState().recurringRules.find((r) => r.note === "Dorm Rent");
      expect(updated.nextRunEpochMillis).toBe(dueEpoch + 3 * 24 * 60 * 60 * 1000);
    });

    fireEvent.press(screen.getByRole("button", { name: "Mark Dorm Rent paid now" }));
    await waitFor(() => {
      expect(useFinanceStore.getState().transactions.some((t) => t.note === "Dorm Rent")).toBe(true);
    });
  });
});
