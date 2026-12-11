# Backend Functionalities

Updated: 2026-12-12

## Status

MoneyMap's primary persistence backend is an on-device service/repository layer over SQLCipher-configured SQLite (schema v9). It has **no remote financial database, user account server, or cloud ledger sync API**. For optional, opt-in **Online Personalization**, the repository includes a stateless Node.js **Google Cloud Run proxy** (`backend/moneymap-ai`) protected by **Firebase App Check** that proxies Gemini AI and Google Places (New) calls without shipping credentials in the mobile app. Native at-rest encryption and live Cloud Run/App Check deployment behavior still require installed-build verification.

## Local service boundaries

| Use case | Boundary | Failure behavior |
|---|---|---|
| First-run onboarding | Root navigation → versioned SecureStore draft → finance/UI stores | Account, optional first expense, and optional lock steps resume after interruption; completion clears the draft only after the splash-complete marker persists |
| Finance persistence | Zustand → repositories → SQLCipher | Error remains on the current form; no false success navigation |
| Account transfer | Store mutation lock → transaction-scoped `TransferRepository` → one `account_transfers` row | Same-account, missing/archived endpoint, invalid amount/date, and conflicting retry key fail before a second financial effect; account deletion remains blocked while referenced |
| Split transactions | `TransactionGroupRepository` + `TransactionRepository` → `transaction_groups` + `transactions.split_group_id` | Multi-category allocations sum-checked before write; deleting a group removes linked child allocations atomically; backup v3 validates group references |
| Budget templates | `budgetTemplatesStorage` → `app_metadata` (`moneymap.budget_templates.v1`) with SecureStore fallback | System presets stay immutable via user override maps; custom templates validate positive whole-peso amounts before saving |
| Import | Local file/paste parser → account resolution → one DB transaction | Invalid file rows are excluded with reasons; partial pasted imports need confirmation; transaction failure rolls back; stable keys reconcile unchanged rows and skip edited rows while accepting new ones |
| Recurring catch-up | Pure planner → idempotent repository writes | Existing scheduled posts are skipped; next run advances after processing |
| Reminders | Expo local notifications | Permission/scheduling failure is surfaced locally; finance data remains intact |
| Backup/export | Local file/share services | Export failure does not mutate the database; backup v3 includes transfers and `transactionGroups`, reads legacy v2, and restore validates first before capturing one pre-restore snapshot for single-use undo |
| App Lock and recovery | SecureStore preference/PIN result + native device authentication → locked-only root | Missing, invalid, or unreadable lock state fails closed. A short-lived native-auth grant can replace only the app PIN; destructive fallback uses a pending marker and never unlocks the old ledger |

Onboarding draft data is deliberately small and contains unfinished form state only. Authoritative accounts
and transactions remain in SQLite. Unreadable or unsupported drafts are preserved and not overwritten;
discarding an invalid draft requires explicit confirmation. A failed first-run-marker read blocks setup
until retried. The optional first expense uses a stable key; going Back and changing its amount updates
the existing transaction, even after a committed-but-unconfirmed save.

Import source keys combine a SHA-256 fingerprint of the selected local content, the active mapping, and the
source row number. Unchanged rows are reconciled; previously imported rows since edited in the ledger
are skipped with an explicit reason and do not block new rows. Direct repository reuse of a key for a
different financial effect still fails. A post-commit refresh error uses
`IMPORT_COMMITTED_REFRESH_FAILED` so the UI does not mislabel durable writes as a rolled-back failure.

Restore validates identities, enum/format fields, references, safe integers, recurring provenance, and
source-key uniqueness before replacing data. Transfer restore also validates distinct account endpoints and
remaps both references inside the same replacement transaction. The singleton recovery snapshot stays in the configured
SQLCipher database, not plaintext preferences. Undo consumes it in the same replacement transaction;
it is a one-use local safety net, not a versioned backup service. Native encryption remains unverified.

Transfers are deliberately separate from `transactions`. They change per-account balances but do not create
income, spending, or category-budget activity. A retry key is immutable and may produce exactly one effect;
an attempted reuse with different amount/accounts/date/note fails closed. Only a transaction-scoped executor
may run inside an open write transaction, so unrelated database calls wait for commit or rollback.

## Optional external clients & stateless Cloud Run proxy

All outbound HTTP requests live under `src/remote/*` and route through `backend/moneymap-ai` (Cloud Run) with Firebase App Check (`@react-native-firebase/app-check`) and explicit `X-MoneyMap-Consent: 1`:

- `aiProxyClient` + `firebaseAppCheck`: fail-closed transport with 12s abort timeout, single 401 `forceRefresh` retry, and `__DEV__`-isolated debug token handling (`playIntegrity` in release).
- `smartTipsClient`: opt-in Gemini finance advice via `POST /v1/smart-tips`. Contract v2 sends `contractVersion: 2`, `moneyUnit: "PHP_WHOLE_PESOS_V2"`, and whole-peso totals (plus a temporary V1 422 fallback payload for older proxy deployments). The current v2 proxy rejects legacy centavo fields and non-`₱` requests. Structured `amountPesos` is the only trusted AI amount; numeric prose is discarded.
- `placesClient`: opt-in live nearby eatery discovery via `POST /v1/places-nearby` (backed by Google Places API (New) `places:searchNearby`), using optional foreground `expo-location` coordinates or the fixed TIP Quezon City campus origin fallback. Results are cached in memory for 10 minutes only (never persisted to SQLite/`app_metadata`, complying with Google Maps Platform ToS).
- `eatsTipsClient`: opt-in Gemini meal recommendations via `POST /v1/eats-tips`, grounded strictly to verified place IDs/names returned by `placesClient`, with coarse distance bands and optional `dailyFoodBudgetPesos` on contract v2—never precise GPS coordinates.
- `backend/moneymap-ai` server guardrails: `GET /health`, free-tier model whitelist (`gemini-3.5-flash-lite`, `gemini-1.5-flash`, `gemini-1.5-flash-8b`), `EXPECTED_FIREBASE_APP_ID` cross-check (403 `unauthorized_app`), dual-layer in-memory rate limiting (8 req/min per `${appId}:${clientIp}` + 60 req/min per app container), 8 KB body cap, and zero server-side persistence.

All external calls require bounded client-side handling. Personalized Smart Tips and Student Eats tips/discovery require Online Personalization with consent and do not fall back to generated offline advice or offline catalogs. Core local budget totals, accounts, transfers, splits, goals, and reports remain 100% available offline. No external provider result is treated as verified local finance data.

Live Cloud Run, Firebase App Check, Google Places, and Gemini production behavior remains **UNVERIFIED** on real hardware until Cloud Run deployment and Firebase App Check registration are completed (see `docs/firebase-app-check-cloud-run.md`).

## Hosted-service decision gate

A general hosted financial ledger/sync backend is not justified by the current product evidence. Core finance must remain usable offline with no account. Reconsider cloud ledger sync/recovery/collaboration only after at least 50 target-user interviews and both conditions hold: at least 30% rank it in their top three needs, and a candidate provider demonstrates at least 80% coverage of the target Philippine institutions/e-wallets. The stateless Cloud Run AI/Places proxy (`backend/moneymap-ai`) is implemented strictly to keep provider credentials off distributed clients and enforce App Check and rate limits; it is not a remote finance source of truth.

## Authentication and authorization

There is no account authentication. Optional PIN/biometric App Lock is a local access gate, not backend
authorization. Its PIN verifier is separate from the SQLCipher key. Forgotten-PIN recovery delegates to
platform device security, stores only an expiring in-memory grant, replaces the PIN atomically, and never
reads or regenerates the database key. The locked root mounts only App Lock and PIN Recovery. API 35 emulator
smoke verified locked startup/resume and the unavailable-auth/reset-warning path; enrolled native success,
real deletion/interruption, physical hardware, and tablet behavior remain **UNVERIFIED**.
