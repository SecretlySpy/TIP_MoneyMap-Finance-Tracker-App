jest.mock("../src/db/client", () => ({ initializeDatabase: jest.fn() }));
jest.mock("../src/store/uiStore", () => ({
  registerFinanceSnapshotProvider: jest.fn(),
  syncRemindersFromStores: jest.fn(async () => {}),
  useUiStore: (selector) => selector({ themePreference: "light", currencySymbol: "₱", remindersEnabled: false }),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

import React from "react";
import { render, cleanup } from "@testing-library/react-native";
import { comparePeriods } from "../src/domain/services/periodCompare";
import { DashboardScreen } from "../src/screens/DashboardScreen";
import { useFinanceStore } from "../src/store/financeStore";

describe("periodCompare service and Dashboard MoM trend pill", () => {
  const accounts = [{ id: 1, name: "Cash", type: "CASH", startingBalanceMinor: 500_000, isArchived: false }];
  const categories = [{ id: 10, name: "Food", type: "EXPENSE", icon: "🍜", colorHex: "#EA580C" }];
  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it("computes downward percentage delta and ignores account transfers", () => {
    const transactions = [
      { id: 1, accountId: 1, categoryId: 10, type: "EXPENSE", amountMinor: 200_000, dateEpochMillis: new Date(2026, 5, 10, 12).getTime() },
      { id: 2, accountId: 1, categoryId: 10, type: "EXPENSE", amountMinor: 150_000, dateEpochMillis: new Date(2026, 6, 10, 12).getTime() },
    ];
    const transfers = [
      { id: 1, fromAccountId: 1, toAccountId: 2, amountMinor: 90_000, dateEpochMillis: new Date(2026, 6, 12, 12).getTime() },
    ];
    const result = comparePeriods({
      accounts,
      transactions,
      transfers,
      categoriesById,
      monthYear: "2026-07",
    });

    expect(result.previousMonthYear).toBe("2026-06");
    expect(result.expenseDeltaMinor).toBe(-50_000);
    expect(result.expenseDeltaPercent).toBe(-25);
    expect(result.expenseTrend).toBe("down");
  });

  it("returns null expenseDeltaPercent when previous month had zero spending", () => {
    const transactions = [
      { id: 2, accountId: 1, categoryId: 10, type: "EXPENSE", amountMinor: 150_000, dateEpochMillis: new Date(2026, 6, 10, 12).getTime() },
    ];
    const result = comparePeriods({
      accounts,
      transactions,
      categoriesById,
      monthYear: "2026-07",
    });

    expect(result.expenseDeltaPercent).toBeNull();
    expect(result.expenseTrend).toBe("up");
  });

  it("renders accessible MoM trend pill on DashboardScreen", async () => {
    useFinanceStore.setState({
      accounts,
      categories,
      transactions: [
        { id: 1, accountId: 1, categoryId: 10, type: "EXPENSE", amountMinor: 200_000, dateEpochMillis: new Date(2026, 5, 10, 12).getTime() },
        { id: 2, accountId: 1, categoryId: 10, type: "EXPENSE", amountMinor: 150_000, dateEpochMillis: new Date(2026, 6, 10, 12).getTime() },
      ],
      transactionGroups: [],
      transfers: [],
      budgets: [],
      recurringRules: [],
      goals: [],
      selectedMonthYear: "2026-07",
      setSelectedMonthYear: jest.fn(),
      status: "ready",
    });

    const navigation = {
      getParent: () => ({ navigate: jest.fn() }),
      navigate: jest.fn(),
    };
    const screen = await render(<DashboardScreen navigation={navigation} />);
    expect(screen.getByText("↓ 25% vs Jun")).toBeTruthy();
  });
});
