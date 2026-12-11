# Google Play Data safety — MoneyMap checklist

**Last updated:** 2026-12-12

Use this when filling Play Console. Match the live app behavior and [`docs/privacy-policy.md`](./privacy-policy.md).

## Data collection

| Data type | Collected? | Shared? | Purpose | Notes |
|---|---|---|---|---|
| Financial info (transactions, budgets, goals, transfers) | Yes (on device) | No (to developer) | App functionality | SQLCipher on device only; never synced |
| Financial summary for tips | Only if Online Personalization on + consent | Yes → Google Gemini via Cloud Run proxy | App functionality | Anonymized whole-peso totals (`PHP_WHOLE_PESOS_V2`) and category spend ratios only; no raw rows, notes, or accounts |
| Location (Approximate / Precise) | Optional, ephemeral (only if Online Personalization on + foreground permission granted) | Yes → Google Places API (New) via Cloud Run proxy | App functionality | Used strictly for live Student Eats nearby search; defaults to fixed TIP Quezon City campus origin if denied. Never continuously tracked, never stored persistently, and never sent to Gemini |
| App interactions / diagnostics | No | No | — | No analytics SDK |
| Personal identifiers / account | No | No | — | No user accounts |
| Contacts / photos | No | No | — | Import is user-picked files |

## Security practices

- [x] Data encrypted in transit (HTTPS + Firebase App Check for optional Online Personalization: Gemini & Google Places via Cloud Run proxy)
- [x] Data encrypted at rest (SQLCipher AES-256 + SecureStore/Android Keystore key)
- [x] Users can request deletion by uninstalling / clearing app data (or via in-app destructive local reset)
- [x] Independent security review: not claimed unless performed

## Optional features

- **Online Personalization** (Smart Tips + Student Eats Near Me): declare as optional, default off, explicit user consent required
- **Location** (`ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` via `expo-location`): optional foreground-only; feature still functions around TIP Quezon City campus if denied
- **Notifications**: local only; not used for advertising

## Privacy policy URL

Host `docs/privacy-policy.md` (or exported HTML) at a public URL before production release and link it in Play Console and the store listing.
