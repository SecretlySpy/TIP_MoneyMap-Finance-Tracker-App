# MoneyMap Enhancements & Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the highest-value reliability, security, power-tool, and tooling gaps discovered during the 2026-12-12 MoneyMap audit (fixing a live currency-chip crash, release `FLAG_SECURE` default, persistent reconciliation, `#tag` UI filtering/analytics, auto-categorization rules UI, Dashboard MoM trend pill, recurring quick-pay/snooze, README HTML table generation, and GitHub Actions CI).

**Architecture:** All new state stays 100% local and encrypted inside SQLCipher (`app_metadata` keys following the existing `budgetTemplatesStorage.js` pattern) with zero destructive schema migrations, keeping JSON backup v3 backward-compatible with v2. UI additions strictly reuse existing semantic tokens (`src/theme/tokens.js`) and shared components (`ScreenContainer`, `SectionCard`, `BottomSheet`, `Chip`, `PrimaryButton`), while tooling updates harden builds and CI without adding runtime npm dependencies.

**Tech Stack:** React Native `0.81.5`, Expo `~54`, JavaScript (JSX), Zustand `^5.0.14`, OP-SQLite/SQLCipher (schema v9), Jest Expo `~54.0.18`, React Native Testing Library `^14.0.1`, `better-sqlite3`, Node.js 22 LTS.

**Spec:** Audit findings recorded in [Decisions and Handover.md](../../../Project%20Guidelines/Decisions%20and%20Handover.md) (2026-12-12 entry) and [README.md](../../../README.md).

## Global Constraints

- **Offline-first & no new network dependencies:** Zero new outbound calls, zero new runtime npm packages, zero changes to `DATABASE_KEY_SERVICE` (`com.example.financetracker.database-key`).
- **Integer minor-unit storage + whole-peso PHP presentation:** Money stays safe-integer minor units in SQLite/domain; PHP inputs/displays use `src/domain/services/money.js`.
- **Theme tokens only:** Zero hardcoded hex color literals in `src/screens/*` or `src/components/*` (enforced by `__tests__/uiFidelityStatic.test.js`).
- **Accessibility & touch targets:** Minimum `44 dp` touch target (`minHeight: 44`), explicit `accessibilityLabel`/`accessibilityRole`, non-color status cues (arrows/labels alongside color), static `Pressable` style objects (no functional `({ pressed }) =>` style callbacks under Fabric).
- **Backup & local-reset safety:** Every new persisted `app_metadata` store must be cleared inside `resetLocalData()` / `performLocalReset()` and optional in `parseBackup()` so legacy v2 and existing v3 backups continue restoring cleanly.
- **Verification constraint on this workstation:** Node.js 22 LTS and `node_modules` are not installed on the current Windows host (`C:\` / `D:\` / `A:\`); any code written here must be run through `npm ci && npm test` and `cd backend/moneymap-ai && npm test` on a Node 22 workstation or in GitHub Actions CI before claiming passing test runs.

## Review Focus

1. **Corrupt or missing `app_metadata` JSON for reconciliation or category rules** → `reconciliationStorage.js` and `rulesStorage.js` must fail safely to an empty default store without crashing `ensureHydrated()` or wiping unrelated tables.
2. **Stale cleared IDs after transaction/transfer deletion or backup restore** → `ManageAccountsScreen` and `reconciliationStorage.js` must ignore orphaned `tx:<id>` / `tr:<id>` keys when computing cleared balances and prune/replace reconciliation state on restore/reset.
3. **Rule application overwriting manual categories silently** → `applyCategoryRules` must only execute after explicit user confirmation from a preview list, and `EntryScreen` note-matching must only prefill when the user has not explicitly picked a category.
4. **Recurring quick-pay double-posting with automatic catch-up** → `payRecurringBillNow` must write the exact deterministic `sourceKey` (`recurring:${rule.id}:${rule.nextRunEpochMillis}`) and `scheduledDateEpochMillis`, advancing `nextRunEpochMillis` + `anchorDay` in the same SQLite transaction so `runRecurringCatchUp` never posts a duplicate.
5. **Visual-QA build vs production build `FLAG_SECURE` precedence** → `withAndroidSecureScreen.js` must respect explicit plugin option `{ enabled: false }` or `SECURE_SCREEN_ENABLED=false` over `EAS_BUILD_PROFILE=production`, while defaulting to `true` for `production`/`preview` profiles when unset.

---

## File Structure

- **Modify:** `src/screens/SettingsScreen.jsx` — bind `setCurrencySymbol` from `useUiStore` (fixes runtime `ReferenceError` crash) and add display-only currency hint.
- **Modify:** `plugins/withAndroidSecureScreen.js` & `eas.json` — make `FLAG_SECURE` default `true` on `production`/`preview` EAS profiles while preserving explicit env/option overrides.
- **Create:** `src/services/reconciliationStorage.js` — encrypted `app_metadata` persistence (`moneymap.reconciliation.v1`) for per-account cleared keys and last-reconciled checkpoints.
- **Create:** `src/services/rulesStorage.js` — encrypted `app_metadata` persistence (`moneymap.category_rules.v1`) for user-defined keyword rules.
- **Modify:** `src/store/financeStore.js` — hydrate/expose/mutate `reconciliationState`, `categoryRules`, `previewCategoryRules`, `applyCategoryRules`, `payRecurringBillNow`, and `snoozeRecurringBill`; clear new metadata stores during `resetLocalData`.
- **Modify:** `src/services/dataTransfer.js` — optionally round-trip `reconciliation` and `categoryRules` in backup v3 while preserving strict v2/v3 compatibility.
- **Modify:** `src/screens/ManageAccountsScreen.jsx` — read/save cleared checkmarks and `lastReconciled` through `financeStore` instead of ephemeral `useState`.
- **Modify:** `src/screens/HistoryScreen.jsx` — add `#tag` filter chips powered by `src/domain/services/tags.js`.
- **Modify:** `src/screens/ReportsScreen.jsx` — add accessible "Spending by Tag" summary card under the Cash Flow tab.
- **Modify:** `src/screens/ManageCategoriesScreen.jsx` & `src/screens/EntryScreen.jsx` — add preview-first Category Rules management UI and non-intrusive note-based category suggestion.
- **Modify:** `src/domain/services/periodCompare.js` & `src/screens/DashboardScreen.jsx` — pass `transfers` into `computeDashboardTotals`, add `expenseDeltaPercent`, and display an accessible MoM trend pill on Dashboard.
- **Modify:** `src/screens/RecurringScreen.jsx` — add "Mark paid now" and "Snooze 3d" actions on active recurring bills.
- **Modify:** `scripts/build-readme-page.mjs` — add GFM Markdown table parsing (`<table><thead><tbody>`) matching `docs/index.html`.
- **Create:** `.github/workflows/ci.yml` — automated Node 22 CI workflow for Jest, backend proxy tests, Android launcher tests, and `git diff --check`.
- **Tests (Create / Modify):**
  - Modify `__tests__/androidSecureScreenPlugin.test.js`
  - Create `__tests__/settingsCurrency.test.jsx`
  - Create `__tests__/reconciliationPersistence.test.js`
  - Create `__tests__/tagsUiFlows.test.jsx`
  - Create `__tests__/categoryRulesFlows.test.jsx`
  - Create `__tests__/periodCompare.test.js`
  - Create `__tests__/recurringActions.test.js`
  - Create `scripts/build-readme-page.test.mjs`

---

### Task 1: Fix `SettingsScreen` Currency Crash, Display-Only Hint & Release `FLAG_SECURE` Default

**Files:**
- Modify: `src/screens/SettingsScreen.jsx:71-100,191-203`
- Modify: `plugins/withAndroidSecureScreen.js:13,58-70`
- Modify: `eas.json:12-19`
- Modify: `__tests__/androidSecureScreenPlugin.test.js`
- Create: `__tests__/settingsCurrency.test.jsx`

**Interfaces:**
- Consumes: `useUiStore((state) => state.setCurrencySymbol)` from `src/store/uiStore.js`
- Produces: `isSecureScreenEnabled(options, env)` honoring priority: explicit `options.enabled` → explicit `env.SECURE_SCREEN_ENABLED` (`"true"`/`"1"`/`"false"`/`"0"`) → `env.EAS_BUILD_PROFILE` (`"production"` or `"preview"` ⇒ `true`) → fallback `false`.

- [ ] **Step 1: Write failing tests**
  - In `__tests__/settingsCurrency.test.jsx`: render `SettingsScreen`, press the `$` currency chip, assert `useUiStore.getState().currencySymbol === "$"` without throwing `ReferenceError`, and assert the display-only helper copy (`Display symbol only — stored amounts are not converted.`) renders.
  - In `__tests__/androidSecureScreenPlugin.test.js`: add test cases asserting `isSecureScreenEnabled(undefined)` returns `true` when `process.env.EAS_BUILD_PROFILE === "production"` or `"preview"`, returns `false` when `EAS_BUILD_PROFILE === "production"` and `SECURE_SCREEN_ENABLED === "false"`, and returns `false` when neither is set.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx jest __tests__/settingsCurrency.test.jsx __tests__/androidSecureScreenPlugin.test.js --runInBand`
  - Expected: FAIL (`ReferenceError: setCurrencySymbol is not defined` and `EAS_BUILD_PROFILE` assertion failure).

- [ ] **Step 3: Implement fixes**
  - In `src/screens/SettingsScreen.jsx`: select `const setCurrencySymbol = useUiStore((state) => state.setCurrencySymbol);` right after `currencySymbol`; below `OptionChipRow`, render a small `theme.colors.sub` note: `"Display symbol only — stored amounts are not converted. Online tips require ₱."`
  - In `plugins/withAndroidSecureScreen.js`: update `isSecureScreenEnabled(options)` so explicit `SECURE_SCREEN_ENABLED` handles `"false"`/`"0"` as well as `"true"`/`"1"`, and when unset checks `process.env.EAS_BUILD_PROFILE === "production" || process.env.EAS_BUILD_PROFILE === "preview"`.
  - In `eas.json`: add `"env": { "SECURE_SCREEN_ENABLED": "true" }` under `build.production` and `build.preview`.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx jest __tests__/settingsCurrency.test.jsx __tests__/androidSecureScreenPlugin.test.js __tests__/uiFidelityStatic.test.js --runInBand`
  - Expected: PASS (0 failures).

- [ ] **Step 5: Commit**
  - `git add src/screens/SettingsScreen.jsx plugins/withAndroidSecureScreen.js eas.json __tests__/androidSecureScreenPlugin.test.js __tests__/settingsCurrency.test.jsx`
  - `git commit -m "fix: wire Settings setCurrencySymbol and enable FLAG_SECURE for preview/production EAS builds"`

---

### Task 2: Persist Account Reconciliation Checkpoints in Encrypted SQLCipher `app_metadata`

**Files:**
- Create: `src/services/reconciliationStorage.js`
- Modify: `src/store/financeStore.js`
- Modify: `src/services/dataTransfer.js`
- Modify: `src/screens/ManageAccountsScreen.jsx`
- Create: `__tests__/reconciliationPersistence.test.js`

**Interfaces:**
- Produces in `src/services/reconciliationStorage.js`:
  - `RECONCILIATION_STORAGE_KEY = "moneymap.reconciliation.v1"`
  - `loadReconciliationState({ database }) -> Promise<{ version: 1, accounts: Record<string, { clearedKeys: string[], lastReconciledEpochMillis: number | null, lastStatementMinor: number | null }> }>`
  - `saveReconciliationState(state, { database }) -> Promise<boolean>`
  - `clearReconciliationState({ database }) -> Promise<void>`
  - `normalizeReconciliationState(raw) -> { version: 1, accounts: Record<string, ...> }`
- Produces in `useFinanceStore`:
  - State: `reconciliationState`
  - Actions: `setAccountClearedKeys(accountId, clearedKeys)`, `markAccountReconciled(accountId, { statementMinor, reconciledAtEpochMillis })`

- [ ] **Step 1: Write failing tests**
  - In `__tests__/reconciliationPersistence.test.js`:
    - Test `loadReconciliationState` returns empty `{ version: 1, accounts: {} }` on missing or corrupt JSON in `app_metadata`.
    - Test saving cleared keys (`["tx:1", "tr:2"]`) and `markAccountReconciled` survives a fresh `financeStore.refresh()` reload from real desktop SQLite (`__tests__/support/testDatabase.js`).
    - Test `buildBackup` + `parseBackup` round-trips optional `reconciliation` while legacy backups without `reconciliation` still parse cleanly.
    - Test `resetLocalData()` clears `reconciliationState` and deletes `moneymap.reconciliation.v1`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx jest __tests__/reconciliationPersistence.test.js --runInBand`
  - Expected: FAIL (`Cannot find module '../src/services/reconciliationStorage'`).

- [ ] **Step 3: Implement `reconciliationStorage.js`, `financeStore.js`, `dataTransfer.js`, and `ManageAccountsScreen.jsx`**
  - Implement `src/services/reconciliationStorage.js` reading/writing `app_metadata` (`ON CONFLICT(key) DO UPDATE`) inside SQLCipher, normalizing malformed input safely.
  - Load `reconciliationState` inside `loadSnapshot(database)` in `src/store/financeStore.js`, expose `setAccountClearedKeys` and `markAccountReconciled` under `withMutationLock`, restore optional `backup.reconciliation` inside `restoreBackup`, and call `clearReconciliationState` inside `resetLocalData`.
  - Update `buildBackup`, `validateBackup`, and `parseBackup` in `src/services/dataTransfer.js` to accept optional `reconciliation` object (fail closed if present and non-object; default `{ version: 1, accounts: {} }` when absent).
  - Update `ManageAccountsScreen.jsx` so `openDetailSheet` initializes `clearedTxIds` from `reconciliationState.accounts[String(account.id)]?.clearedKeys` (filtering out deleted transaction/transfer IDs; defaulting to all current account rows only on first-ever open when no saved record exists), persists changes on toggle and on "Mark Reconciled", and reads `lastReconciled` from store state.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx jest __tests__/reconciliationPersistence.test.js __tests__/dataTransfer.test.js __tests__/powerToolsUiFlows.test.jsx __tests__/roadmapUiFlows.test.jsx --runInBand`
  - Expected: PASS (all suites green).

- [ ] **Step 5: Commit**
  - `git add src/services/reconciliationStorage.js src/store/financeStore.js src/services/dataTransfer.js src/screens/ManageAccountsScreen.jsx __tests__/reconciliationPersistence.test.js`
  - `git commit -m "feat: persist account reconciliation cleared state and timestamps in encrypted app_metadata"`

---

### Task 3: Wire `#tag` Filtering in `HistoryScreen` & Tag Spend Analytics in `ReportsScreen`

**Files:**
- Modify: `src/screens/HistoryScreen.jsx`
- Modify: `src/screens/ReportsScreen.jsx`
- Create: `__tests__/tagsUiFlows.test.jsx`

**Interfaces:**
- Consumes from `src/domain/services/tags.js`: `extractTags(text)`, `filterTransactionsByTag(transactions, tag)`, `collectTagFrequencies(transactions)`

- [ ] **Step 1: Write failing tests**
  - In `__tests__/tagsUiFlows.test.jsx`:
    - Render `HistoryScreen` with transactions containing notes `"Lunch #campus #food"` and `"Jeep #commute"`; assert `#campus`, `#food`, `#commute` filter chips appear, tapping `#campus` filters the visible list to only matching entries (and hides unmatched transfers), and tapping "Clear filters" restores all items.
    - Render `ReportsScreen` with tagged expense transactions; assert "Spending by Tag" card displays `#campus` with count and formatted whole-peso total.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx jest __tests__/tagsUiFlows.test.jsx --runInBand`
  - Expected: FAIL (`Unable to find element with text: #campus`).

- [ ] **Step 3: Implement UI wiring**
  - In `src/screens/HistoryScreen.jsx`:
    - Add `const [tagFilter, setTagFilter] = useState(null);` and include `tagFilter !== null` in `isFiltered` and `clearFilters()`.
    - Derive `monthTagFrequencies` using `collectTagFrequencies` over selected-month transactions; when non-empty, render a horizontal/wrapped row of `Chip` controls (`#${item.tag}` with `selected={tagFilter === item.tag}`, min touch target `44`).
    - When `tagFilter !== null`, filter `filteredTransactions` via `extractTags(tx.note).includes(tagFilter)` (including split-group siblings whose group has a matching tag) and filter `filteredTransfers` via `extractTags(transfer.note).includes(tagFilter)`.
  - In `src/screens/ReportsScreen.jsx`:
    - Under the `CASH_FLOW` tab, compute `topTags = collectTagFrequencies(transactions.filter((t) => t.type === "EXPENSE")).slice(0, 6)`.
    - When `topTags.length > 0`, render a `SectionCard` titled `"Spending by Tag"` listing `#tag`, transaction count, and `formatMinor(tag.totalMinor, { currencySymbol, showCents: false })`.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx jest __tests__/tagsUiFlows.test.jsx __tests__/historySearch.test.jsx __tests__/powerToolsUiFlows.test.jsx __tests__/uiFidelityStatic.test.js --runInBand`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/screens/HistoryScreen.jsx src/screens/ReportsScreen.jsx __tests__/tagsUiFlows.test.jsx`
  - `git commit -m "feat: add #tag filtering in HistoryScreen and tag spend breakdown in ReportsScreen"`

---

### Task 4: Persist & Wire Preview-First Auto-Categorization Rules

**Files:**
- Create: `src/services/rulesStorage.js`
- Modify: `src/store/financeStore.js`
- Modify: `src/services/dataTransfer.js`
- Modify: `src/screens/ManageCategoriesScreen.jsx`
- Modify: `src/screens/EntryScreen.jsx`
- Create: `__tests__/categoryRulesFlows.test.jsx`

**Interfaces:**
- Consumes from `src/domain/services/rules.js`: `createRule`, `matchCategoryRule`, `applyRulesPreview`
- Produces in `src/services/rulesStorage.js`:
  - `CATEGORY_RULES_STORAGE_KEY = "moneymap.category_rules.v1"`
  - `loadCategoryRules({ database }) -> Promise<Array<{ id: string, pattern: string, categoryId: number, categoryName: string, matchType: "CONTAINS" | "EXACT" | "STARTS_WITH" }>>`
  - `saveCategoryRules(rules, { database }) -> Promise<boolean>`
  - `clearCategoryRules({ database }) -> Promise<void>`
- Produces in `useFinanceStore`:
  - State: `categoryRules`
  - Actions: `addCategoryRule({ pattern, categoryId, matchType })`, `deleteCategoryRule(ruleId)`, `previewCategoryRules()`, `applyCategoryRules()` (updates matching transactions in one atomic DB transaction, skipping any whose category type mismatches `tx.type`).

- [ ] **Step 1: Write failing tests**
  - In `__tests__/categoryRulesFlows.test.jsx`:
    - Persist a rule (`pattern: "jollibee"`, target category `"Food"`), reload store, assert rule persists.
    - Add an `"Other"` expense with note `"Jollibee lunch"`; assert `previewCategoryRules()` returns 1 proposal and mutates 0 rows; assert `applyCategoryRules()` updates that transaction's `categoryId` to `"Food"` while leaving income rows untouched.
    - Render `ManageCategoriesScreen`: verify rule list, preview count, and delete flow work.
    - Render `EntryScreen`: entering note `"Jollibee burger"` before manually selecting a category suggests/selects `"Food"`, while an explicit manual selection is never overwritten.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx jest __tests__/categoryRulesFlows.test.jsx --runInBand`
  - Expected: FAIL (`Cannot find module '../src/services/rulesStorage'`).

- [ ] **Step 3: Implement storage, store actions, and UI**
  - Implement `src/services/rulesStorage.js` using `app_metadata` (`moneymap.category_rules.v1`), resilient to corrupt JSON and cleared on reset.
  - Wire `categoryRules`, `addCategoryRule`, `deleteCategoryRule`, `previewCategoryRules`, and `applyCategoryRules` in `src/store/financeStore.js` (also prune rules whose `categoryId` is deleted in `deleteCategory`, and include optional `categoryRules` in `dataTransfer.js` backup v3).
  - Add a **Auto-Categorization Rules** `SectionCard` + `BottomSheet` form in `src/screens/ManageCategoriesScreen.jsx` with keyword input, match type chips (`Contains`, `Starts with`, `Exact`), target category chips, and a `"Preview & Apply Rules"` confirmation button showing exact match count before mutating.
  - In `src/screens/EntryScreen.jsx`: track `hasManualCategorySelection` ref; when `note` changes and `!hasManualCategorySelection.current` and `transactionType !== "TRANSFER"`, call `matchCategoryRule(note, typeMatchingRules)` to preselect the matching category and display a subtle `"Suggested by rule"` hint.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx jest __tests__/categoryRulesFlows.test.jsx __tests__/powerToolsServices.test.js __tests__/uiFidelityStatic.test.js --runInBand`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/services/rulesStorage.js src/store/financeStore.js src/services/dataTransfer.js src/screens/ManageCategoriesScreen.jsx src/screens/EntryScreen.jsx __tests__/categoryRulesFlows.test.jsx`
  - `git commit -m "feat: persist category rules and add preview-first rules UI + entry suggestion"`

---

### Task 5: Wire Month-over-Month Trend Pill on `DashboardScreen` Using `periodCompare.js`

**Files:**
- Modify: `src/domain/services/periodCompare.js`
- Modify: `src/screens/DashboardScreen.jsx`
- Create: `__tests__/periodCompare.test.js`

**Interfaces:**
- Updates `comparePeriods({ accounts, transactions, transfers = [], categoriesById, monthYear })` to pass `transfers` into `computeDashboardTotals` and return `expenseDeltaPercent` (`number | null`, rounded integer percent when `previousExpenseMinor > 0`, else `null`).

- [ ] **Step 1: Write failing tests**
  - In `__tests__/periodCompare.test.js`:
    - Assert `comparePeriods` returns `{ expenseTrend: "down", expenseDeltaMinor: -50000, expenseDeltaPercent: -25 }` when current month expense is `₱1,500` and previous month is `₱2,000`.
    - Assert `expenseDeltaPercent === null` when previous month has `₱0` expenses (no `Infinity`/`NaN`).
    - Assert transfers do not alter `currentExpenseMinor` or `previousExpenseMinor`.
    - Render `DashboardScreen` with two months of transactions and assert the accessible trend pill text (`↓ 25% vs ...`) renders.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx jest __tests__/periodCompare.test.js --runInBand`
  - Expected: FAIL (`expenseDeltaPercent` undefined).

- [ ] **Step 3: Implement `periodCompare.js` update and `DashboardScreen.jsx` pill**
  - Update `src/domain/services/periodCompare.js` to pass `input.transfers ?? []` into `computeDashboardTotals` and compute `expenseDeltaPercent = previous.expenseMinor > 0 ? Math.round((expenseDeltaMinor / previous.expenseMinor) * 100) : null`.
  - In `src/screens/DashboardScreen.jsx`: compute `periodComparison = useMemo(() => comparePeriods({ accounts, transactions, transfers, categoriesById, monthYear: selectedMonthYear }), [...])` and render an accessible non-color trend pill inside the Spending by Category card when `previousExpenseMinor > 0` (e.g., `"↓ 25% vs Sep"` or `"↑ 12% vs Sep"` or `"Same as Sep"`).

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx jest __tests__/periodCompare.test.js __tests__/dashboardNavigation.test.jsx __tests__/uiFidelityStatic.test.js --runInBand`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/domain/services/periodCompare.js src/screens/DashboardScreen.jsx __tests__/periodCompare.test.js`
  - `git commit -m "feat: wire month-over-month expense trend pill on DashboardScreen"`

---

### Task 6: Recurring Quick-Pay / Snooze + `build-readme-page.mjs` Table Support + GitHub Actions CI

**Files:**
- Modify: `src/store/financeStore.js`
- Modify: `src/screens/RecurringScreen.jsx`
- Modify: `scripts/build-readme-page.mjs`
- Create: `.github/workflows/ci.yml`
- Create: `__tests__/recurringActions.test.js`
- Create: `scripts/build-readme-page.test.mjs`

**Interfaces:**
- Produces in `useFinanceStore`:
  - `payRecurringBillNow(ruleId, nowEpochMillis?) -> Promise<{ transaction, updatedRule }>`
  - `snoozeRecurringBill(ruleId, days = 3) -> Promise<RecurringRule>`
- Produces in `scripts/build-readme-page.mjs`:
  - Export `renderMarkdown(source, blobBase)` supporting GFM pipe tables (`| h1 | h2 |\n|---|---|\n| c1 | c2 |`) and preserving CLI execution only when run directly.

- [ ] **Step 1: Write failing tests**
  - In `__tests__/recurringActions.test.js`:
    - Test `payRecurringBillNow(rule.id)` creates one transaction with `recurringRuleId: rule.id`, `scheduledDateEpochMillis: rule.nextRunEpochMillis`, `sourceKey: recurring:${rule.id}:${rule.nextRunEpochMillis}`, advances `rule.nextRunEpochMillis` by one period preserving `anchorDay`, and running `runRecurringCatchUp` immediately afterward creates 0 duplicate transactions.
    - Test `snoozeRecurringBill(rule.id, 3)` shifts `nextRunEpochMillis` forward by `3 * 86_400_000` ms without changing `anchorDay`.
  - In `scripts/build-readme-page.test.mjs`:
    - Test `renderMarkdown("| Area | State |\n|---|---|\n| Core | **Done** |", null)` outputs `<table>`, `<thead>`, `<th>Area</th>`, `<tbody>`, `<td><strong>Done</strong></td>`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx jest __tests__/recurringActions.test.js --runInBand` and `node --test scripts/build-readme-page.test.mjs`
  - Expected: FAIL (`payRecurringBillNow` is not a function; `renderMarkdown` not exported / outputs `<p>`).

- [ ] **Step 3: Implement recurring actions, Markdown table parser, and CI workflow**
  - In `src/store/financeStore.js`: implement `payRecurringBillNow` inside `withMutationLock` + `database.transaction` (verifying rule exists and account is not archived, inserting transaction with deterministic `sourceKey`, advancing `nextRunEpochMillis` via `advanceNextRunEpochMillis`), and `snoozeRecurringBill` (validating integer `days` 1..30, advancing `nextRunEpochMillis`).
  - In `src/screens/RecurringScreen.jsx`: add accessible `"Mark paid"` and `"Snooze 3d"` buttons (minHeight `44`) on each active bill card with confirmation/feedback.
  - In `scripts/build-readme-page.mjs`: export `renderMarkdown`, add CSS for `table, th, td`, add GFM table block parser, and guard `main()` with `import.meta.url === pathToFileURL(process.argv[1]).href`.
  - Create `.github/workflows/ci.yml` running on `push` / `pull_request` (Ubuntu, Node 22): `npm ci`, `npm test`, `npm run test:android-launcher`, `node --test scripts/build-readme-page.test.mjs`, `cd backend/moneymap-ai && npm ci && npm test`, and `git diff --check`.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx jest __tests__/recurringActions.test.js --runInBand`, `node --test scripts/build-readme-page.test.mjs`, `npm test`
  - Expected: PASS (all suites green).

- [ ] **Step 5: Commit**
  - `git add src/store/financeStore.js src/screens/RecurringScreen.jsx scripts/build-readme-page.mjs scripts/build-readme-page.test.mjs .github/workflows/ci.yml __tests__/recurringActions.test.js`
  - `git commit -m "feat: add recurring quick-pay/snooze, README HTML table rendering, and GitHub Actions CI"`

---

## Deferred / Decision-Gated Phase 2 Items (Do Not Implement Without Explicit User Sign-Off)

1. **Passphrase-Encrypted Backup Export (AES-GCM):** `expo-crypto` does not ship AES-GCM encryption; adding encrypted backup requires selecting and auditing an encryption dependency (e.g., `@noble/ciphers` + `@noble/hashes`) and defining backup format v4.
2. **Dead-Code Deletion & V1 Proxy Fallback Removal:** Deleting `src/screens/fixtures.js`, `src/data/tipCampusEatsCatalog.js`, and `src/services/eatsPlacesCache.js` (and updating dependent tests), plus retiring `buildLegacySmartTipsPayload` in `aiProxyClient.js`/`smartTipsClient.js`, requires explicit file-deletion approval and confirmation that Cloud Run is deployed on v2.
3. **Allowance / Payday Budget Cycles (Weekly / Semi-Monthly) & Dependency Upgrades:** Requires UX design for cycle boundaries and a Node 22 workstation to validate `package-lock.json` upgrades against `npm test` and `npx expo-doctor`.
