jest.mock("../src/db/client", () => ({ initializeDatabase: jest.fn() }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock("../src/services/notificationScheduler", () => ({
  getReminderPermissionStatus: jest.fn(async () => "granted"),
  syncBillReminderNotifications: jest.fn(async () => ({ permissionDenied: false, errorMessage: null })),
}));

import React from "react";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react-native";
import { computeBudgetCyclePacing, computeSafeToSpend } from "../src/domain/services/safeToSpend";
import { SafeToSpendCard } from "../src/components/SafeToSpendCard";
import { SettingsScreen } from "../src/screens/SettingsScreen";
import { useUiStore } from "../src/store/uiStore";
import { useFinanceStore } from "../src/store/financeStore";

describe("Allowance / Payday Budget Cycles (Weekly / Semi-Monthly / Monthly)", () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it("computes accurate weekly and semi-monthly pacing from safeMinor", () => {
    // 2026-08-03 is a Monday (getDay() === 1) -> 6 days left in week (Mon-Sat), 29 days left in Aug (3..31)
    const aug3 = new Date(2026, 7, 3, 12).getTime();

    const weekly = computeBudgetCyclePacing({
      safeMinor: 290_000,
      monthYear: "2026-08",
      budgetCycle: "WEEKLY",
      nowEpochMillis: aug3,
    });
    expect(weekly.budgetCycle).toBe("WEEKLY");
    expect(weekly.cycleLabel).toBe("this week");
    expect(weekly.daysLeftInCycle).toBe(6);
    expect(weekly.cycleAllowanceMinor).toBe(60_000);
    expect(weekly.dailyPaceMinor).toBe(10_000);

    const semi = computeBudgetCyclePacing({
      safeMinor: 290_000,
      monthYear: "2026-08",
      budgetCycle: "SEMIMONTHLY",
      nowEpochMillis: aug3,
    });
    expect(semi.budgetCycle).toBe("SEMIMONTHLY");
    expect(semi.cycleLabel).toBe("this half-month (1–15)");
    expect(semi.daysLeftInCycle).toBe(13);
    expect(semi.cycleAllowanceMinor).toBe(130_000);
  });

  it("surfaces cycle pacing inside computeSafeToSpend and SafeToSpendCard", async () => {
    const categoriesById = new Map([
      [1, { id: 1, name: "Food", icon: "restaurant", colorHex: "#EA580C", type: "EXPENSE", isCustom: false }],
    ]);
    const result = computeSafeToSpend({
      monthYear: "2026-08",
      categoriesById,
      budgets: [{ id: 1, categoryId: 1, monthYear: "2026-08", limitMinor: 290_000 }],
      transactions: [],
      recurringRules: [],
      goals: [],
      budgetCycle: "WEEKLY",
      nowEpochMillis: new Date(2026, 7, 3, 12).getTime(),
    });

    const screen = await render(
      <SafeToSpendCard
        budgetCycle={result.budgetCycle}
        currencySymbol="₱"
        cycleAllowanceMinor={result.cycleAllowanceMinor}
        cycleLabel={result.cycleLabel}
        dailyPaceMinor={result.dailyPaceMinor}
        goalReservesMinor={result.goalReservesMinor}
        overCommittedMinor={result.overCommittedMinor}
        remainingBudgetsMinor={result.remainingBudgetsMinor}
        safeMinor={result.safeMinor}
        state={result.state}
        upcomingRecurringMinor={result.upcomingRecurringMinor}
      />,
    );
    expect(screen.getByText(/Weekly pace: ₱600 for this week \(~₱100\/day\)/)).toBeTruthy();
  });

  it("updates budgetCycle preference from SettingsScreen", async () => {
    useUiStore.setState({
      appLockEnabled: false,
      hasPin: false,
      budgetCycle: "MONTHLY",
      currencySymbol: "₱",
      remindersEnabled: false,
      notificationPermissionDenied: false,
      notificationHint: null,
      onlinePersonalizationEnabled: false,
      onlinePersonalizationConsentAccepted: false,
      smartTipsEnabled: false,
      smartTipsConsentAccepted: false,
      themePreference: "light",
    });
    useFinanceStore.setState({
      accounts: [],
      categories: [],
      transactions: [],
      transactionGroups: [],
      transfers: [],
      budgets: [],
      recurringRules: [],
      goals: [],
    });
    const navigation = {
      getParent: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
      navigate: jest.fn(),
      goBack: jest.fn(),
    };
    const screen = await render(<SettingsScreen navigation={navigation} />);
    fireEvent.press(screen.getByRole("radio", { name: "Weekly" }));

    await waitFor(() => {
      expect(useUiStore.getState().budgetCycle).toBe("WEEKLY");
    });
  });
});
