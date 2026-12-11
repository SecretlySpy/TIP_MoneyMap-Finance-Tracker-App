jest.mock("../src/db/client", () => ({ initializeDatabase: jest.fn() }));
jest.mock("../src/store/uiStore", () => ({
  registerFinanceSnapshotProvider: jest.fn(),
  syncRemindersFromStores: jest.fn(async () => {}),
  useUiStore: (selector) => selector({ themePreference: "light", currencySymbol: "₱" }),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

import React from "react";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react-native";
import { HistoryScreen } from "../src/screens/HistoryScreen";
import { ReportsScreen } from "../src/screens/ReportsScreen";
import { useFinanceStore } from "../src/store/financeStore";

describe("Tag filtering and tag analytics UI flows", () => {
  const navigation = {
    getParent: () => ({ navigate: jest.fn() }),
    navigate: jest.fn(),
    goBack: jest.fn(),
  };

  beforeEach(() => {
    const july15 = new Date(2026, 6, 15, 12).getTime();
    useFinanceStore.setState({
      accounts: [
        { id: 1, name: "Cash", type: "CASH", startingBalanceMinor: 100_000, isArchived: false },
      ],
      categories: [
        { id: 10, name: "Food", type: "EXPENSE", icon: "🍜" },
        { id: 11, name: "Transport", type: "EXPENSE", icon: "🚌" },
      ],
      transactions: [
        {
          id: 1,
          accountId: 1,
          categoryId: 10,
          type: "EXPENSE",
          amountMinor: 15_000,
          note: "Lunch #campus #friends",
          dateEpochMillis: july15,
        },
        {
          id: 2,
          accountId: 1,
          categoryId: 11,
          type: "EXPENSE",
          amountMinor: 5_000,
          note: "Jeepney #commute",
          dateEpochMillis: july15,
        },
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
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it("filters HistoryScreen transactions when a tag chip is selected and restores on Clear filters", async () => {
    const screen = await render(<HistoryScreen navigation={navigation} />);

    expect(screen.getByText("#campus")).toBeTruthy();
    expect(screen.getByText("#commute")).toBeTruthy();

    fireEvent.press(screen.getByText("#campus"));

    await waitFor(() => {
      expect(screen.getByText(/Lunch #campus/)).toBeTruthy();
      expect(screen.queryByText(/Jeepney #commute/)).toBeNull();
    });

    fireEvent.press(screen.getByText("Clear filters"));

    await waitFor(() => {
      expect(screen.getByText(/Jeepney #commute/)).toBeTruthy();
    });
  });

  it("renders Spending by Tag breakdown in ReportsScreen", async () => {
    const screen = await render(<ReportsScreen navigation={navigation} />);

    expect(screen.getByText("Spending by Tag")).toBeTruthy();
    expect(screen.getByText("#campus")).toBeTruthy();
    expect(screen.getByText("#friends")).toBeTruthy();
    expect(screen.getByText("#commute")).toBeTruthy();
    expect(screen.getAllByText("₱150").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("₱50")).toBeTruthy();
  });
});
