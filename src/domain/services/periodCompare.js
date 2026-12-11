import { shiftMonthYear, spendingByCategory, computeDashboardTotals } from "./financeView";

/**
 * Compare selected month totals vs previous month (pure).
 *
 * @param {{
 *   accounts: object[],
 *   transactions: object[],
 *   categoriesById: Map<number, object>,
 *   monthYear: string,
 * }} input
 */
export function comparePeriods(input) {
  const previousMonthYear = shiftMonthYear(input.monthYear, -1);
  const transfers = input.transfers ?? [];
  const current = computeDashboardTotals(input.accounts, input.transactions, input.monthYear, transfers);
  const previous = computeDashboardTotals(input.accounts, input.transactions, previousMonthYear, transfers);
  const currentSpend = spendingByCategory(input.transactions, input.categoriesById, input.monthYear, input.accounts);
  const previousSpend = spendingByCategory(input.transactions, input.categoriesById, previousMonthYear, input.accounts);

  const expenseDeltaMinor = current.expenseMinor - previous.expenseMinor;
  const incomeDeltaMinor = current.incomeMinor - previous.incomeMinor;
  const expenseDeltaPercent = previous.expenseMinor > 0
    ? Math.round((expenseDeltaMinor / previous.expenseMinor) * 100)
    : null;

  let expenseTrend = "flat";
  if (expenseDeltaMinor > 0) expenseTrend = "up";
  if (expenseDeltaMinor < 0) expenseTrend = "down";

  return {
    monthYear: input.monthYear,
    previousMonthYear,
    currentExpenseMinor: current.expenseMinor,
    previousExpenseMinor: previous.expenseMinor,
    expenseDeltaMinor,
    expenseDeltaPercent,
    expenseTrend,
    currentIncomeMinor: current.incomeMinor,
    previousIncomeMinor: previous.incomeMinor,
    incomeDeltaMinor,
    currentSpendTotalMinor: currentSpend.totalMinor,
    previousSpendTotalMinor: previousSpend.totalMinor,
  };
}
