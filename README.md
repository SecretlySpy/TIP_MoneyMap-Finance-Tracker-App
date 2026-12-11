# MoneyMap Finance Tracker

An Android-first, offline-first personal finance tracker for **students**, built with React Native and Expo (JavaScript).

**Live docs (GitHub Pages):** https://secretlyspy.github.io/TIP_MoneyMap-Finance-Tracker-App/

The Pages site is the polished setup guide: root [`index.html`](./index.html) (self-contained HTML, OS tabs, SVG app previews, troubleshooting). A static README mirror is also generated at [`docs/index.html`](./docs/index.html) via `npm run build:readme-page`.

## Status

| Area | State |
|---|---|
| Tasks 1–9 core product | Done |
| Task 10 recurring catch-up | Done |
| Task 11 bill reminders (local notifications) | Done |
| Task 12 CSV export + backup | Done — file-based share; backup v3 includes savings goals, account transfers, split transaction groups (`transactionGroups`), and optional `reconciliation`/`categoryRules` (compatible with v2), plus optional passphrase-encrypted backup format v4 (PBKDF2-SHA-256 + AES-256-GCM via WebCrypto) |
| Task 13 CSV + Excel import | Done |
| Task 14 app lock (PIN + biometrics) | Implemented — attempt lockout plus device-authenticated PIN replacement and an explicit local-reset fallback; enrolled-device recovery remains release-gated |
| Task 15 Smart Tips local budget overview | Done — local monthly allowance/remaining calculations stay 100% offline (`deriveSmartTips`); personalized recommendation cards are online-only via Online Personalization |
| Task 16 Smart Tips & Student Eats AI proxy (opt-in) | Done in code — stateless Cloud Run proxy (`backend/moneymap-ai`: `/health`, `/v1/smart-tips`, `/v1/eats-tips`, `/v1/places-nearby`) with Firebase App Check and whole-peso contract v2 (`PHP_WHOLE_PESOS_V2`); requires Firebase App Check registration and Cloud Run deployment for live calls |
| Task 17 polish | Done |
| Task 18 release prep docs | Done (EAS project ID still placeholder until `eas init`) |
| Dark-mode theme consistency | Done (`useTheme` reads `themePreference`) |
| Student Eats Near Me | Done (interactive Google Maps + Google Places API (New) via Cloud Run proxy + optional foreground location + grounded Gemini recommendations + 10-min in-memory session cache) |
| Settings pickers + Dashboard polish | Done (theme/currency chips, empties, tips teaser) |
| Safe-to-Spend + Savings Goals + Allowance Cycles | Done (pure calc + schema v2 + Goals screen + goal deadlines + Weekly/Semi-monthly/Monthly allowance pacing in Settings & Dashboard) |
| Entry quick chips + whole-peso PHP inputs | Done (exact integer minor-unit storage with whole-peso PHP presentation/entry) |
| Account transfers (backend + UI) | Done (schema v8, repository/store actions, EntryScreen transfer mode, History/Detail/Edit views, delete guards, retry keys, backup v3/restore) |
| Split transactions (backend + UI) | Done (schema v9 `transaction_groups` + `transactions.split_group_id`, `SplitItemEditor`, `EntryScreen`/`EditTransactionScreen`/`TransactionDetailScreen`, backup v3) |
| Account reconciliation | Done — `ManageAccountsScreen` cleared items, difference calc, explicit adjustment, and last-reconciled checkpoints persisted in SQLCipher `app_metadata` (`moneymap.reconciliation.v1`) and round-tripped in backup v3 |
| Budget rollover & student templates | Done (`rollover.js`, `BudgetsScreen` semester plan + `BudgetTemplateModal` backed by `app_metadata`/SecureStore) |
| Recurring candidate detection, quick-pay & snooze | Done (`recurringDetection.js` review queue + `Mark paid` / `Snooze 3d` actions in `RecurringScreen`) |
| Auto-categorization rules & `#tag` tools | Done (`rulesStorage.js` + preview-first rules UI in `ManageCategoriesScreen`, non-intrusive note suggestions in `EntryScreen`, `#tag` filter chips in `HistoryScreen`, and Spending by Tag card in `ReportsScreen`) |
| Reports, Insights & MoM trend pill | Done (`ReportsScreen`: 6-month Cash Flow Trends, Spending by Tag, Student Debt Payoff Planner; `DashboardScreen` accessible month-over-month expense trend pill via `periodCompare.js`) |
| CI & static docs tooling | Done (`.github/workflows/ci.yml` on Node 22 + GFM Markdown table support in `scripts/build-readme-page.mjs`) |
| Expo Go runtime guard | Done (`ExpoGoUnsupportedScreen` explains dev-client requirement instead of crashing on SQLCipher) |

**v0.1.0** — Core complete + Student Eats + Goals / Safe-to-Spend + Transfers, Splits, Reconciliation, Rollover/Templates, Recurring Detection, Reports, and Cloud Run AI/Places Proxy.

### Current limits (reconciled 2026-12-12)

The current verification matrix is in [Verification and Evaluation.md](./Project%20Guidelines/Verification%20and%20Evaluation.md).
"Done" above describes implemented code, not a verified native release. Transaction backdating,
edit/delete, History search, retry-safe imports, transfers, splits, rollover/templates,
reconciliation, recurring detection, and reports are implemented and covered by Jest/desktop
SQLite; live Figma and Android device acceptance remain separate.

| Gap | Impact |
|---|---|
| Native SQLCipher key/storage, PIN/biometric and notification lifecycles, phone/tablet layout and accessibility | API 35 emulator smoke verified encrypted-file header, locked startup/resume, Forgot PIN unavailable behavior, and reset confirmation UI. Enrolled recovery success, real deletion/interruption, physical phone/tablet, notifications, and assistive-technology acceptance remain **UNVERIFIED** |
| Current 52 mobile + 52 tablet state frames | Figma connector requires authentication; feature groups are mapped to code, individual visual parity (including post-Oct 7 roadmap screens) is **UNVERIFIED** |
| Dependency advisories | `npm audit --omit=dev` reported 53 advisories (32 high, 21 moderate, **0 critical**) on 2026-10-07 after overriding transitive `shell-quote` to patched `1.12.0`. `xlsx@0.20.3` is integrity-pinned from the vendor CDN; audit coverage of this tarball is incomplete. Review Expo-compatible updates before release |
| Release security & remaining Node-22-gated items | `plugins/withAndroidSecureScreen.js` defaults `FLAG_SECURE` **on** for `production`/`preview` EAS profiles (`eas.json` also sets `SECURE_SCREEN_ENABLED=true`) and off for local debug/visual-QA; transaction CSV intentionally remains transaction-only while JSON backup v3/v4 includes transfers, `transactionGroups`, `reconciliation`, and `categoryRules`. `npm audit` advisory upgrades and automated suite execution require a Node 22 workstation or GitHub Actions CI |

The Jest suite covers domain, data-transfer, store, component, and static UI contracts. Native
device behavior still requires the Android verification path below.

## Quick start

1. Install **Node.js 22 LTS**, **JDK 21**, Android SDK (API 35 recommended).
2. `npm ci`
3. Copy `.env.example` → `.env` and configure `EXPO_PUBLIC_MONEYMAP_AI_URL` and `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (or `GOOGLE_MAPS_API_KEY`) for native Google Maps tiles. Never put `GEMINI_API_KEY` in mobile `.env` or EAS extras—keep it in Google Secret Manager on Cloud Run (`backend/moneymap-ai/README.md`).
4. `npm test` (68 suites, 500 tests last verified on 2026-10-29; backend proxy has 15 unit tests via `cd backend/moneymap-ai && npm test`)
5. Start an emulator/device, then `npm run android` (dev client required — **Expo Go unsupported** because of SQLCipher). Scanning the Metro QR code in Expo Go shows an in-app explanation instead of a native-module crash. Default `npm run android` clears app data on the first active device (`com.moneymap.financetracker` in `scripts/run-android.mjs`). Use `npm run android:preserve` to keep the local ledger across launches.

### Android Studio run button

The shared **MoneyMap: Run on Android** configuration uses Android Studio's bundled Shell Script runner with `node` as the interpreter. It executes the project-owned `scripts/run-android.mjs` launcher directly, without Bash, `~/.moneymap-env.sh`, an optional npm plugin, or a developer-specific home path.

1. Install Node 22 LTS and confirm `node --version` works in Android Studio's built-in terminal. If Node is managed by NVM on macOS/Linux, start Android Studio from a terminal after `nvm use 22`, or otherwise expose a stable `node` executable to GUI applications.
2. Open **Run → Edit Configurations**, select **MoneyMap: Run on Android**, and verify that its interpreter is `node` and its script is `scripts/run-android.mjs`.
3. Run `npm run android:check` once. It reports the selected Android SDK, compatible JDK, and local Expo CLI without starting an emulator or build.
4. Start an Android device or AVD, select **MoneyMap: Run on Android**, and press the green Run button.

The launcher discovers standard SDK/JDK locations on Windows, macOS, and Linux. Explicit `ANDROID_SDK_ROOT`, `ANDROID_HOME`, `MONEYMAP_JAVA_HOME`, and compatible `JAVA_HOME` values take priority.

Full walkthrough (Windows / macOS / Linux): **[index.html](./index.html)** or the [live Pages site](https://secretlyspy.github.io/TIP_MoneyMap-Finance-Tracker-App/). Also see [Tech Stack Setup Guide.md](./Project%20Guidelines/Tech%20Stack%20Setup%20Guide.md) and [docs/local-environment-audit-linux.md](./docs/local-environment-audit-linux.md).

## Architecture (short)

- Screens → Zustand stores → repositories → SQLCipher (schema v9, 10 tables)
- First-class account transfers move value between owned accounts without inflating income, expenses, or budgets
- Split transactions group multi-category allocations via `transaction_groups` and `transactions.split_group_id`
- Money is always stored as **integer minor units** (`src/domain/services/money.js`), with whole-peso PHP presentation/inputs and whole-peso AI contract v2 (`PHP_WHOLE_PESOS_V2`)
- Theme tokens only (`src/theme/tokens.js`) — no hardcoded hex in screens
- Bare `useTheme()` reads `themePreference` from `uiStore` (shared components stay dark-mode correct)
- Outbound HTTPS only from `src/remote/*` (`aiProxyClient`, `firebaseAppCheck`, `smartTipsClient`, `placesClient`, `eatsTipsClient`) via stateless Cloud Run proxy.

## Online Personalization (Smart Tips & Student Eats)

- Unified setting in **Settings → Online Personalization** with explicit informed consent.
- Default **off**. When disabled, all optional AI and online discovery calls cease, and recommendation cards are hidden.
- Core financial calculations (budgets, balances, ledger, safe-to-spend, local Smart Tips budget overview) remain 100% **offline-first**.
- Online Smart Tips: Minimized, anonymized summary (period, whole-peso totals via `PHP_WHOLE_PESOS_V2`, spend ratios, `₱` currency symbol) sent through Cloud Run proxy to Google Gemini with Firebase App Check. No raw ledger rows, notes, or account IDs are ever sent.
- Structured output validation ensures realistic, grounded whole-peso estimates (`amountPesos`) adapted to Metro Manila student budgeting, rejecting numeric claims inside model prose.

## Student Eats Near Me

- Real-time nearby restaurant discovery using **Google Places API (New)** via Cloud Run proxy.
- Interactive **Google Maps** integration using `react-native-maps` on Android with actual street tiles, synchronized markers, and external directions links.
- Location: Optional foreground location permission. When permission is denied or undetermined, discovery defaults cleanly to the fixed TIP Quezon City campus origin with clear labeling. Coordinates are never continuously tracked or sent to Gemini.
- Grounded AI Recommendations: Gemini recommendations reference only verified places returned by Google Places.
- Provider Compliance: In-memory session caching (10 min TTL) complies with Google Maps Platform Terms of Service without long-term offline database persistence.

## Release

- Package: `com.moneymap.financetracker`
- Privacy: [docs/privacy-policy.md](./docs/privacy-policy.md)
- Play Data safety: [docs/play-data-safety.md](./docs/play-data-safety.md)
- Checklist: [docs/release-checklist.md](./docs/release-checklist.md)

Replace the all-zero EAS `projectId` after `eas init` before cloud builds.
