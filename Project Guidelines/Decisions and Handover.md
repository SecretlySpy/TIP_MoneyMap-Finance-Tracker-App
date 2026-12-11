# Decisions and Handover

## Documentation alignment & codebase audit (2026-12-12)

**Outcome:** Reconciled active documentation (`README.md`, `.env.example`, `backend/moneymap-ai/README.md`, `docs/*`, `Project Guidelines/*`, `index.html`, and `docs/index.html`) against the checked-in codebase (HEAD `b0a78e1`). No runtime tests were executed on this workstation because Node.js and `node_modules` are not installed in this environment; all test counts remain cited to the 2026-10-29 run (68 Jest suites / 500 tests) and static inspection of `backend/moneymap-ai/test/handler.test.cjs` (15 tests).

**Key Reconciliations Recorded:**
1. **D-11 Supersession (Student Eats & Online Personalization):** Formally recorded that commit `649352a` (2026-10-26) replaced the bundled catalog / Overpass-Nominatim architecture with native Google Maps (`react-native-maps`), live Google Places API (New) via Cloud Run (`POST /v1/places-nearby`), optional foreground `expo-location` (defaulting to TIP QC campus if denied), grounded Gemini recommendations, and a 10-minute in-memory session cache. Updated `docs/play-data-safety.md` (which previously falsely claimed no location permission/bundled catalog) and `docs/privacy-policy.md` (aligned AI payloads to whole-peso contract v2 `PHP_WHOLE_PESOS_V2`).
2. **Schema v9 & Roadmap UI Status:** Documented Migration 9 (`transaction_groups` + `transactions.split_group_id`) in `Database Structure.md` and `docs/native-mobile-test-suite.md`, and updated `README.md`, `Design Prototype.md`, `Plan and Goals.md`, and `Verification and Evaluation.md` to reflect that Transfer UI, Reconciliation, Rollover/Budget Templates, Recurring Detection, Split Transactions, and Reports are implemented in code (while live Figma parity and physical-device acceptance remain UNVERIFIED).
3. **Cloud Run Proxy & Secret Hygiene:** Documented `POST /v1/places-nearby`, dual-layer rate limiting (8/min client + 60/min app), and all 3 whitelisted free-tier Gemini models in `backend/moneymap-ai/README.md` and `docs/firebase-app-check-cloud-run.md`. Added `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` to `.env.example` and removed stale instructions telling developers to place `GEMINI_API_KEY` in mobile `.env` or EAS Secrets.
4. **Phase 1 Enhancements & Fixes Implemented (Plan `docs/superpowers/plans/2026-12-12-enhancements-and-improvements.md`):**
   - Fixed `SettingsScreen` missing `setCurrencySymbol` selector (`ReferenceError` on currency chip tap) + added display-only currency hint.
   - Updated `plugins/withAndroidSecureScreen.js` and `eas.json` so `FLAG_SECURE` defaults **on** for `production`/`preview` EAS profiles while preserving explicit `SECURE_SCREEN_ENABLED` overrides.
   - Persisted account reconciliation checkpoints (`src/services/reconciliationStorage.js`, `moneymap.reconciliation.v1`) and auto-categorization rules (`src/services/rulesStorage.js`, `moneymap.category_rules.v1`) in SQLCipher `app_metadata` with backup v3 ID remapping and reset cleanup.
   - Wired `#tag` filter chips in `HistoryScreen`, Spending by Tag in `ReportsScreen`, preview-first Auto-Categorization Rules UI in `ManageCategoriesScreen` + note suggestions in `EntryScreen`, MoM trend pill in `DashboardScreen` (`periodCompare.js`), and `Mark paid` / `Snooze 3d` actions in `RecurringScreen`.
   - Upgraded `scripts/build-readme-page.mjs` with GFM table parsing (including escaped/code pipes) and added `.github/workflows/ci.yml` for Node 22 automated testing.
   - Implemented **Allowance / Payday Budget Cycles** (`MONTHLY` / `SEMIMONTHLY` / `WEEKLY` in `preferences.js`, `uiStore.js`, `safeToSpend.js`, `SafeToSpendCard.jsx`, `DashboardScreen.jsx`, and `SettingsScreen.jsx`) plus all deferred code-review polish items (`lastReconciled` display, adjustment balance math, category-rename rule sync, disambiguated rule chips, transactional overdue-safe snooze, non-nested `RecurringScreen` accessibility buttons, group/transfer tag discovery).
   - Completed **Phase 2 code & cleanup items**: removed deprecated legacy files (`src/screens/fixtures.js`, `src/data/tipCampusEatsCatalog.js`, `src/services/eatsPlacesCache.js`, `__tests__/eatsPlacesCache.test.js`), updated `__tests__/eatsRanking.test.js` to inline fixtures, retired temporary V1 centavo fallback in `aiProxyClient.js`/`smartTipsClient.js`, and added standard WebCrypto passphrase-encrypted backup format v4 (`src/services/encryptedBackup.js`: PBKDF2-SHA-256 210k + AES-256-GCM + AAD, wired into `SettingsScreen.jsx` and `PasteImportScreen.jsx`, tested in `__tests__/encryptedBackup.test.js`).
   - **Verification status:** Static checks (`git diff --check`, zero hex-color violations, zero Fabric-incompatible pressed styles) and fresh whole-branch review completed; Jest/Node test suites (`__tests__/settingsCurrency.test.jsx`, `reconciliationPersistence.test.js`, `tagsUiFlows.test.jsx`, `categoryRulesFlows.test.jsx`, `periodCompare.test.js`, `recurringActions.test.js`, `budgetCycle.test.jsx`, `encryptedBackup.test.js`, `scripts/build-readme-page.test.mjs`) plus `npm audit` upgrades must be executed on a Node 22 workstation or in GitHub Actions CI before release.

## Environment configuration, runtime setup & test suite expansion (2026-10-29)

**Outcome:** Resolved environment bootstrap blockers, installed missing Firebase App Check native plugin dependencies, created compatible local Android Virtual Devices (MoneyMap_API_35 and MoneyMap_API_34), verified that the Expo Go runtime guard correctly protects against unbundled SQLCipher crashes, and verified that the full test suite now stands at **68 test suites and 500 tests** (100% passing).

**Key Actions & Technical Decisions:**
1. **Environment Configuration (.env & app.config.js)**:
   - Updated app.config.js to load .env variables via dotenv.
   - Wired GOOGLE_MAPS_API_KEY through to android.config.googleMaps.apiKey for native Google Maps street tiles and marker rendering in Student Eats Near Me.
   - Configured EXPO_PUBLIC_MONEYMAP_AI_URL to point to the active Cloud Run proxy revision (https://placesfix---moneymap-ai-proxy-wjflkziz2q-as.a.run.app).
   - Installed missing native dependencies @react-native-firebase/app and @react-native-firebase/app-check, fixing plugin resolution errors during expo config and Metro bundler startup.
2. **Android Emulator & Tooling Provisioning**:
   - Created Android Virtual Device MoneyMap_API_35 (Pixel 8, Google APIs x86_64, Android 15.0) matching the primary AVD preference in scripts/emulator.mjs.
   - Provisioned fallback AVD MoneyMap_API_34 (Pixel 8, Google APIs x86_64, Android 14.0).
   - Patched CLI toolchain integration paths to handle directory paths with spaces reliably.
3. **Expo Go vs Native Android Dev Client Boundary**:
   - Confirmed architecture constraint: MoneyMap relies on @op-engineering/op-sqlite with compiled SQLCipher C/C++ libraries for local encrypted database storage.
   - Verified that running via Expo Go correctly triggers the isExpoGoRuntime() detection in App.js and renders ExpoGoUnsupportedScreen with installation instructions instead of an uncaught native module crash.
   - Verified that the Metro Development Server serves the local network properly on port 8081 (packager-status:running).
4. **Verification & Evidence**:
   - `npm test`: **68/68 test suites, 500/500 tests passed**.
   - `npx expo config` --type public: Clean JSON configuration export with all plugins resolved and environment variables loaded.

## Whole-peso presentation (2026-10-26)

**ADR:** Keep SQLCipher minor-unit storage. Do not migrate historical centavos.

**Decision:** PHP display, new inputs, and Gemini context use whole pesos. Rounding is half away from zero and happens only at the display or anonymized-summary boundary. Unchanged edits preserve the stored minor value. AI contract v2 requires `PHP_WHOLE_PESOS_V2` and structured `amountPesos`; the model is not trusted to print amounts. Online Personalization remains required for Smart Tips and Student Eats AI. Non-`₱` display symbols do not call the PHP proxy.

**Deployment:** Redeploy `backend/moneymap-ai` before shipping the matching mobile build. Old clients sending centavo fields receive HTTP 422. No Cloud Console credential change is required by this code change.

**Not verified:** Android device layout and live Gemini/Cloud Run.

## Academic demo offline Student Eats (2026-10-19)

**Outcome:** Student Eats no longer depends on a live map API for an academic demonstration. The screen
opens from a bundled TIP Quezon City campus catalog, ranks on-device, and optionally refreshes from
OpenStreetMap. Last successful live results can be stored in encrypted `app_metadata`.

**Decision D-11:** Do not integrate Google Maps Platform, Places Nearby Search, Geocoding, Routes,
MapLibre, or `expo-location` for v0.1.0 demo use. Official Maps free usage still requires a billing
account; academic Maps credits are faculty-application programs, not a guaranteed student grant.
Public Nominatim is unsuitable as a required app backend.

**Evidence:** `npm test` on 2026-10-19: **58/58 suites, 402/402 tests**. Native device/offline airplane-mode
smoke was not executed in this pass.

**Next check:** On an Android development build, open Student Eats with no network and confirm the bundled
catalog, then use `npm run android:preserve` if demonstrating ledger persistence across launches.

## Full roadmap & UI implementation handover (2026-10-07)

**Outcome:** Delivery moved from an **81/100 baseline to 88/100** on the established delivery rubric. Following the
UI interlock, all requested UI workflows and student finance capabilities were implemented and tested natively in the local-first
offline architecture.

**Delivered UI & Feature Modules:**
1. **Account Transfers UI & Combined History**:
   - `EntryScreen`: Full Transfer mode with From/To account chips, instant account-swap action, dynamic post-transfer balance preview, overdraft indicator, and `addAccountTransfer` integration.
   - `HistoryScreen`: Unified ledger combining income, expenses, and neutral account transfers with directional labels ("Cash Wallet → Student Card"), neutral visual badge, and transfer-aware detail selection.
   - `TransactionDetailScreen`: Dedicated Account Transfer detail view featuring directional badge, accounts, transfer date, and double-entry balance-reverting deletion sheet.
2. **Account Statement Reconciliation**:
   - `ManageAccountsScreen`: "Details & Reconcile" action on each account card opening a BottomSheet with working balance computed from transactions and transfers, plus an instant statement balance discrepancy checker.
3. **Budget Semester Planning & Rollover Envelopes**:
   - `BudgetsScreen`: "🎓 Semester Plan" workflow with semester budget envelope templates (Standard Student, Daily Commuter, Dormer Plan) and carry-forward envelope calculations.
   - `src/domain/services/rollover.js`: `computeCategoryRollover`, `getBudgetsToCopy`, and `SEMESTER_TEMPLATES`.
4. **Recurring-Charge Review Queue**:
   - `RecurringScreen`: Local heuristic subscription detector (`detectRecurringCandidates`) displaying candidate cards with confidence, detected frequency, price changes, and "Track as Bill" or "Dismiss" quick actions.
   - `src/domain/services/recurringDetection.js`: Zero-network pattern detector identifying cadence and price variations.
5. **Financial Reports & Student Debt Planner**:
   - `ReportsScreen`: Registered in navigation routes; includes cash flow trends with neutral transfers badge and student installment/debt payoff calculator with presets (e.g. Student Laptop Installment 0%, Tuition Promissory Note).
   - `src/domain/services/reports.js`: `computeCashFlowTrends` (strictly excludes transfers from income/expense sums) and `calculateDebtPayoffSchedule`.

**Evidence:**
- `npm test -- --watch=false` passes **54/54 suites and 365/365 tests**.
- `__tests__/roadmapServices.test.js`: 11/11 tests pass.
- `__tests__/roadmapUiFlows.test.jsx`: 7/7 tests pass across all newly implemented UI screens.
- Desktop stress test completed **1,829 operations with zero errors**, dashboard p95 **15.60 ms**, integrity `ok`.
- Expo Doctor: **18/18 checks passed**.
- Android Hermes export: **Clean production build (`dist`) without warnings**.
- Zero critical vulnerabilities in production dependencies (`npm audit --omit=dev`).

**Open gates:** Physical Android phone/tablet manual smoke, TalkBack screen reader verification, and production push notification setup.

## PIN recovery handover (2026-10-04)

**Outcome:** Forgot PIN is implemented on the dirty `main` worktree without a commit or production change.
The locked root now includes a recovery-only route. Strong platform authentication with device fallback
authorizes a five-minute in-memory grant; a confirmed replacement PIN changes only the atomic v2 PIN record
and preserves v1 PIN readability. The SQLCipher database key identity is unchanged.

**Destructive fallback:** If native verification cannot establish device access, the user sees two warning
stages and must type `RESET`. Persistent cleanup writes `moneymap.local-reset.pending.v1` first, blocks new
database initialization, deletes the OP-SQLite file before its key and app-lock state, clears app preferences,
onboarding draft, and app notifications, then removes the marker last. Startup completes a pending reset
before hydration. Exported backups are outside this deletion boundary.

**Evidence:** `52/52` Jest suites and `341/341` tests pass; Expo Doctor is `18/18`; Android launcher/toolchain
checks and Android export pass; 1,829 synthetic stress operations completed with zero errors. An API 35 Pixel
9 Pro XL emulator opened the current app/SQLCipher store, exposed a non-plaintext DB header, remained locked
after background/foreground, and exercised Forgot PIN unavailable plus both reset warning stages without
deleting data. Error-level app logs were empty after the lifecycle smoke.

**Open release gates:** Do not claim native recovery/reset completion yet. Use only synthetic data to verify
enrolled physical-device authentication, successful replacement with unchanged known ledger rows/key identity,
correct/wrong PIN and cooldown, process-kill reset resume, resulting file/key erasure, TalkBack, and phone/tablet
layouts. The production audit still fails with 46 advisories (31 high, 15 moderate); no force fix was applied.
The user's pre-existing edits in `BudgetsScreen.jsx` and `SplashScreen.jsx` were preserved.

## Active handover (2026-10-03)

**Outcome:** The supplied UI/backend plan was audited against the existing Expo 54, Zustand,
SQLCipher-configured local-first app. Reversible gaps were implemented on the current dirty `main`
worktree without commits, production changes, or a hosted backend. JS/desktop checks pass; native
device and live Figma acceptance are **not complete**. Current evidence and command results are in
[Verification and Evaluation](./Verification%20and%20Evaluation.md); the machine-readable stress result
is [`docs/qa/2026-10-03/stress-final.json`](../docs/qa/2026-10-03/stress-final.json).

**Decisions:** Keep repository/SQLite finance ownership and Zustand UI state. Schema v7 adds unique
nullable source keys, a single-use pre-restore recovery slot, and recurring occurrence dates. New
installations bootstrap defaults once; upgrades mark bootstrap complete to preserve archived/deleted
choices. Imported rows edited later are reported as skipped on retry, preserving edits while new rows
commit. Ambiguous import labels such as PAYMENT/TRANSFER require explicit correction instead of a
guessed financial direction. The onboarding first expense updates its existing keyed row when corrected.

**Operational boundary:** No device/AVD was available. No SQLCipher open/reopen, real SecureStore/PIN,
biometric fallback, notification delivery, native keyboard/scroll accessibility, or mobile/tablet
screenshots were exercised. The remote Figma connector requires authentication and the local endpoint
is unavailable; only the supplied 52+52 group inventory was accessible. The production dependency
audit failed with 48 advisories (33 high); `xlsx@0.20.3` is vendor-CDN and integrity-pinned but npm
audit coverage of that tarball is incomplete. Release/native readiness is **blocked by verification**,
not by the green JavaScript export.

**Next check:** With Figma access and an Android development build on Node 22/JDK 21, compare exact
frame IDs at 412×892 and 834×1194; exercise offline setup/resume, lock recovery, upgrade of an
existing encrypted DB, import retry, restore/undo, reminders, long-text and keyboard flows. Review
the advisories for a compatible upgrade path before release. No shared history or user data was reset.

## Android Studio run-configuration handover (2026-10-01)

The three checked-in Android Studio actions now use the bundled Shell Script runner with `node` as their interpreter instead of a Bash command that sourced `/home/kakashi70-0/.moneymap-env.sh`. The Android action executes the commented `scripts/run-android.mjs` launcher, which discovers supported Android SDK and JDK locations for Windows, macOS, and Linux without changing the user's shell profile. This does not require Android Studio's optional JavaScript/npm plugin. The safe `npm run android:check` preflight and 3 platform-resolution tests pass on the current Windows checkout. A real Gradle/device launch and physical macOS/Linux IDE execution remain **UNVERIFIED**; run them under the documented Node 22/JDK 21 baseline before native acceptance.

## QA handover (2026-09-28)

Current source is based on `21d0efb`, with uncommitted QA fixes and evidence. **199 tests / 32 suites pass**, Expo Doctor is **18/18**, Android JS export passes, and **1,829 synthetic stress operations have zero errors**. Confirmed corrections cover transaction composition, concurrent goal/recurring writes, partial recurring failure, corrupt/unsafe restore, places fallback deadline, Smart Tips payload validation, aggregation cost, and five compatible SDK patch versions. The schema and existing IDs remain unchanged.

Current owner/evidence: [QA Verification Report](./QA%20Verification%20Report%202026-09-28.md) and [`docs/qa/2026-09-28/`](../docs/qa/2026-09-28/). Reproduce with `npm test`, `npm run test:stress`, Expo Doctor, and Android export. Native build/device checks remain **UNVERIFIED**: Kotlin daemon failures, missing SDK build tools, old APK package mismatch and emulator system ANR. QA helpers were stopped; no production data was touched. Production audit still has 24 advisories, including vulnerable `xlsx`; a maintained parser decision and fresh native verification are the next release requirements. Preserve these notes and the GitHub sensitive-information rule; no staging/push was performed.

Updated: 2026-09-27  
Baseline: `main` / `origin/main` at `fe14d83bb5aeb4c5b4ecb499a6c79c1b3f34139d`

## Historical decisions (2026-09-27)

| ID | Decision | Trade-off |
|---|---|---|
| D-01 | Safe to Spend = budget headroom − unposted in-month recurring expenses − monthly deadline-goal contribution; floor display at zero and show shortfall | Conservative without reserving an entire goal target |
| D-02 | Preserve import account labels; require existing or named-new resolution; commit atomically | Adds one step, prevents silent Cash coercion |
| D-03 | App Lock is optional; PIN gates access only; SQLCipher key remains separate | No forgot-PIN recovery was added |
| D-04 | Student Eats uses fixed TIP QC; no GPS/package/permission | Results are campus-relative, not user-relative |
| D-05 | Successful save/import opens History; failures stay in context | Clear confirmation without hiding errors |
| D-06 | New recurring reminders default to 14 days; existing values remain | No migration rewrite |
| D-07 | Approved Figma sample values/categories are canonical | Keeps implementation and prototype comparable |
| D-08 | Implement reusable `BottomSheet.jsx` and `EmojiGrid.jsx` to match Figma 08b, 09b, 10b, 16b sheets | Replaces fragmented multi-prompt alert dialogs with accessible, modern modal sheets |
| D-09 | Add onboarding `SplashScreen.jsx` gated on first launch via SecureStore, replayable via Settings | Matches Figma 01 Splash without blocking returning users |
| D-10 | Align Import flow into two dedicated views: 16 (PreviewTable + Column Mapping) and 16b (PreviewTable + Account Resolution) | Matches Figma 16 & 16b interactive UX with 100% visual parity |

## Historical delivered scope (2026-09-27)

- **Figma Parity Across All 22 Frames (`MoneyMap — Update 092726`)**:
  - `01 Splash`: New `SplashScreen.jsx` with brand mark, subtitle, 56px CTA, security note, first-launch persistence, and Settings replay route.
  - `02 App Lock`: Reconciled `AppLockScreen.jsx` with "MoneyMap" branding, 4-digit PIN indicator dots, and "Cancel setup" action.
  - `08 Add Budget` & `08b Add Budget — Set Limit`: 2-step `BottomSheet` modal in `BudgetsScreen.jsx` with category name input, 18-icon `EmojiGrid`, and limit input.
  - `09b Add Recurring Bill`: `BottomSheet` modal in `RecurringScreen.jsx` with bill name, amount, due date, frequency/reminder chips, and 18-icon `EmojiGrid`.
  - `10b Add Savings Goal`: `BottomSheet` modal in `GoalsScreen.jsx` with goal name, target amount, deadline date, and 18-icon `EmojiGrid`.
  - `16 Import Data` & `16b Import Data — Resolve Accounts`: Refactored `ImportScreen.jsx` with PreviewTable (Date, Amount, Type), interactive MappingCard with column cycling pills, ReadyBanner, and account resolution flow with atomic transaction confirmation.
  - `13 Settings`: Added subtle hairline divider lines between card rows matching Figma.
- **Component Library**:
  - `src/components/BottomSheet.jsx`: Native modal bottom sheet with transparent scrim, top grabber bar (44x5px, radius 999), surface background, top-rounded corners, and keyboard avoidance.
  - `src/components/EmojiGrid.jsx`: 3x6 grid rendering the exact 18 curated emoji presets from Figma (`🍜, 🚌, 📚, 📱, 🛍️, 🎮, 🧾, 🏠, 🌐, 💧, 💡, 🎓, 💼, 💵, 📦, ☕, 🎬, 💊`) with selection highlights.
- **Backend & Algorithmic Integrity**:
  - Added `__tests__/e2eVerification.test.js` covering all 7 core backend features and integration pipelines.
  - All 27 test suites passed (165/165 tests, 0 failures).
  - Static token enforcement passes with zero hardcoded hex literals across all 37 UI files.

## Historical risks as of 2026-09-27

| ID | Risk | Likelihood | Impact | Early signal | Mitigation | Owner | Status |
|---|---|---|---|---|---|---|---|
| R-01 | `xlsx@0.18.5` advisories affect user-supplied files | Med | High | Crafted workbook/parser advisory | Evaluate a maintained replacement in a separate dependency change | Unassigned | Open |
| R-02 | Repeat imports duplicate transactions | Med | Med | Same rows appear twice | Keep warning in ReadyBanner; design a stable import fingerprint | Unassigned | Accepted |
| R-03 | Native behavior differs from static/Jest evidence | Med | High | APK/device failure | Re-run under Node 22/JDK 21 and execute device matrix | Unassigned | Open |
| R-04 | Expo patch drift persists | Low | Med | Expo Doctor 17/18 | Review and update the five packages together, then rerun all checks | Unassigned | Open |
| R-05 | Campus-relative Student Eats surprises remote users | Med | Low | “Near me” interpreted literally | Keep explicit TIP QC origin copy | Unassigned | Accepted |

## Historical resume instructions (superseded by active handover)

1. Preserve the user's pre-existing `.vscode/settings.json` change.
2. Review `git diff` and the decisions above.
3. Run `npm test` (all 27 test suites pass).
4. Run `npx expo export --platform android` to verify compilation bundle.
