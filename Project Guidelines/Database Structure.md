# Database Structure

Updated: 2026-12-12
Engine: SQLite via OP-SQLite with SQLCipher; schema version 9 (10 tables)

## Data model

```mermaid
erDiagram
  ACCOUNTS ||--o{ TRANSACTIONS : receives
  ACCOUNTS ||--o{ TRANSACTION_GROUPS : owns
  TRANSACTION_GROUPS ||--o{ TRANSACTIONS : groups
  ACCOUNTS ||--o{ ACCOUNT_TRANSFERS : sends
  ACCOUNTS ||--o{ ACCOUNT_TRANSFERS : receives
  CATEGORIES ||--o{ TRANSACTIONS : classifies
  RECURRING_RULES ||--o{ TRANSACTIONS : posts
  ACCOUNTS ||--o{ RECURRING_RULES : pays
  CATEGORIES ||--o{ RECURRING_RULES : classifies
  CATEGORIES ||--o{ BUDGETS : limits
  SAVINGS_GOALS {
    integer id PK
    integer target_minor
    integer current_minor
    integer deadline_epoch_millis
  }
```

| Entity | Ownership and constraints | Relevant indexes |
|---|---|---|
| `accounts` | Local user data; Cash/Card/E-wallet; archived accounts remain referentially valid | Primary key |
| `categories` | Seeded plus custom; type participates in the transaction/rule foreign key | Unique `(id,type)` |
| `transactions` | Positive integer minor amount, type/category/account, posted epoch, optional recurring rule, optional scheduled epoch, optional unique nullable `source_key` (1–256 nonblank chars), and optional `split_group_id` referencing `transaction_groups(id)` (`ON UPDATE CASCADE ON DELETE SET NULL`) | Category, account, date, recurring rule, split group; unique nullable `source_key`; unique partial `(recurring_rule_id, scheduled_date_epoch_millis)` |
| `transaction_groups` | Parent grouping metadata (`id` TEXT PK, optional `title`, `account_id`, `date_epoch_millis`, `created_epoch_millis`) for multi-category split transactions; `account_id` is delete-restricted | Descending `date_epoch_millis` |
| `account_transfers` | One positive minor-unit movement between two distinct owned accounts; both account references are delete-restricted; optional note and retry-safe source key | From account, to account, descending date; unique nullable `source_key` |
| `recurring_rules` | Positive amount, frequency, next run, optional icon, 14-day default, monthly anchor | Category, account, active/next run |
| `budgets` | One positive limit per category/month | Unique `(category_id,month_year)` |
| `savings_goals` | Positive target, nonnegative current amount, optional deadline, archive flag | Active/deadline |
| `restore_recovery_snapshot` | One bounded pre-restore backup (`id = 1`) stored inside the encrypted database | Primary key constrained to `1` |
| `app_metadata` | Local application lifecycle markers: one-time default-data bootstrap (`bootstrap-defaults-v1`), custom/overridden student budget templates (`moneymap.budget_templates.v1`), persisted account reconciliation checkpoints (`moneymap.reconciliation.v1`), auto-categorization keyword rules (`moneymap.category_rules.v1`), and legacy optional cache key (`eats-places-cache-v1`, unused since Google Places moved to in-memory session cache) | Text primary key |

## Schema 5–9 reconciliation

- Migration 5 adds nullable `transactions.source_key` and its unique index. Existing transactions remain
  valid with `NULL`; SQLite permits multiple nulls while enforcing uniqueness for assigned keys.
- File and pasted imports derive `import:v1` keys from a SHA-256 content fingerprint, the selected column
  mapping, and source row number. A retry reconciles an unchanged committed row. If that row was edited
  after import, the import action reports it as skipped and keeps the edit while processing other rows;
  direct repository writes with a conflicting source key fail instead of silently changing money data.
- Migration 6 adds the singleton `restore_recovery_snapshot` and `app_metadata` tables. When upgrading an
  existing database, it marks default bootstrap complete; a fresh installation seeds additional defaults
  once. Refreshes do not recreate items a user archived or deleted, and archived account types are not
  treated as missing even if bootstrap metadata is absent.
- Migration 7 adds `transactions.scheduled_date_epoch_millis` and backfills it from the posted date for rows
  still linked to recurring rules. New recurring occurrences persist the scheduled date independently of
  `recurring_rule_id`; `ON DELETE SET NULL` can therefore remove a rule without erasing occurrence provenance.
- Migration 8 adds `account_transfers`. A transfer is one atomic row—not paired income/expense rows—so it
  adjusts account balances while contributing zero to income, expense, category-budget, and net-worth totals.
  New transfers require two active accounts; historical transfers remain valid if an account is archived.
- Migration 9 adds `transaction_groups` and nullable `transactions.split_group_id` (plus index
  `idx_transactions_split_group_id`) to represent multi-category split transactions without altering
  individual category-spend accounting. During upgrade, provable legacy split rows matching `:split:\d+`
  source keys or `(Split X/Y)` note suffixes are grouped non-destructively while ambiguous or orphaned rows
  are left untouched.
- Import parsing retains the source account label. Resolution and all account/transaction inserts occur in
  one database transaction. A committed import whose UI refresh fails reports a distinct uncertain-display
  result; retrying the same source keys reconciles rather than double-posting.
- Recurring catch-up de-duplication is enforced both in application planning and by the partial unique index
  `idx_transactions_recurring_scheduled` on `(recurring_rule_id, scheduled_date_epoch_millis)`.
- JSON backup version 3 includes `transfers` and `transactionGroups`, validating identities, account/group
  references, dates, amounts, and unique source keys before replacement. Version 2 remains readable and
  normalizes omitted transfers/groups to empty arrays. Transaction CSV remains transaction-only by design.
- Student budget template overrides and custom templates are stored under `app_metadata` key
  `moneymap.budget_templates.v1` (with SecureStore fallback). Live Google Places results for Student Eats
  are cached strictly in memory (10-minute TTL) and are not persisted to `app_metadata` to comply with
  Google Maps Platform Terms of Service. Local reset deletes `app_metadata` with the database.

## Whole-peso presentation, exact storage

No schema migration was added for the peso display change. Every persisted money column remains an exact integer minor unit (`*_minor`). New PHP inputs are whole pesos and are stored as `pesos * 100`. Historical fractional rows are not rewritten.

Display and anonymized AI summaries convert once with half-away-from-zero rounding (`50` centavos becomes `₱1`; `-50` becomes `-₱1`). An edit field that is saved unchanged keeps the original minor value, including a fractional remainder. CSV import still accepts up to two decimal places so older exports round-trip exactly. JSON backup version 3 still stores raw minor integers. Settings backup now includes `transactionGroups`, and restore rejects a transaction whose `splitGroupId` has no matching group.

## Lifecycle, privacy, and recovery

### QA integrity corrections (2026-09-28)

Single-statement repository helpers accept both a database and a caller-owned transaction executor. Goal contributions increment atomically in SQL, with a safe-integer overflow guard. Recurring catch-up reads schedules, checks prior posts, inserts, and advances schedules in one serialized transaction, so concurrent callers cannot post duplicate runs or leave partial posts after failure. As of 2026-10-07, only the transaction-scoped executor can join an open transaction; unrelated reads/writes stay queued through commit or rollback.

Restore validates collection shapes, unique source IDs, required references, and safe integer money/timestamps before replacing local data. Unmapped references fail instead of silently skipping rows. Thirty-two concurrent contribution/catch-up checks and rollback/unsafe-backup reproductions pass on real desktop SQLite; native SQLCipher remains unverified. Details and query plans: [QA Verification Report](./QA%20Verification%20Report%202026-09-28.md).

Immediately before a restore replaces finance tables, the current snapshot is serialized into
`restore_recovery_snapshot` in the same transaction. `undoLastRestore` restores and consumes that slot
atomically: a second undo cannot silently reapply the replacement. Later edits made after restore are
replaced by undo, as disclosed in its confirmation copy. This is local recovery, not backup history or
cross-device sync; at-rest encryption on the native target still needs device verification.

- SQLCipher keys are generated separately from App Lock PIN material and stored through SecureStore.
- PIN replacement never migrates or rekeys SQLCipher. Destructive local reset is the only forgotten-PIN
  fallback without native verification: it clears cached finance state, checkpoints/deletes the internal
  database before its key, and uses a persisted pending marker so startup can finish an interrupted reset.
  User-exported backup files outside the app sandbox are not deleted.
- Android automatic backup is disabled; explicit app backup/export is the supported recovery path.
- Foreign keys, `STRICT` tables, WAL, `synchronous=FULL`, and `foreign_key_check` protect local integrity.
- There is no remote database. Import files and exports are user-selected local/share artifacts.

Schema 5–9 upgrades are forward, additive migrations. There is no automated downgrade path; rolling back to
an older app build after migration is unsafe because that build does not understand the v9 contract. Native
device migration, SQLCipher open/reopen, restore/undo, and backup round-trip acceptance remain **UNVERIFIED**
until exercised in a development build on supported Android hardware or an emulator.
