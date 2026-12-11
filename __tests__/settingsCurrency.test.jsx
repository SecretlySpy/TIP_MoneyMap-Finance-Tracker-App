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
import { SettingsScreen } from "../src/screens/SettingsScreen";
import { useUiStore } from "../src/store/uiStore";
import { useFinanceStore } from "../src/store/financeStore";

describe("SettingsScreen currency picker", () => {
  const navigation = {
    getParent: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    navigate: jest.fn(),
    goBack: jest.fn(),
  };

  beforeEach(() => {
    useUiStore.setState({
      appLockEnabled: false,
      hasPin: false,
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
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it("updates currencySymbol via uiStore without throwing and renders display-only note", async () => {
    const screen = await render(<SettingsScreen navigation={navigation} />);

    expect(
      screen.getByText("Display symbol only — stored amounts are not converted. Online tips require ₱."),
    ).toBeTruthy();

    const dollarChip = screen.getByRole("radio", { name: "$" });
    fireEvent.press(dollarChip);

    await waitFor(() => {
      expect(useUiStore.getState().currencySymbol).toBe("$");
    });
  });
});
