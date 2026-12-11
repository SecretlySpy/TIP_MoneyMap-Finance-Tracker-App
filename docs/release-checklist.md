# MoneyMap release checklist (Task 18)

## Before EAS production build

1. **Package ID** — set in `app.json` / `app.config.js`  
   Current: `com.moneymap.financetracker` (replace `com.example.*`).
2. **EAS project** — run `npx eas-cli login` then `npx eas-cli init` and commit the real `extra.eas.projectId` (not all zeros).
3. **Secrets and proxy** — keep `GEMINI_API_KEY` (and optional `GOOGLE_PLACES_API_KEY`) only in Google Secret Manager; deploy the protected Cloud Run proxy using the dedicated runtime service account. Do NOT use EAS/Expo extras for the Gemini key. Configure a package/SHA-1-restricted `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (or `GOOGLE_MAPS_API_KEY`) for native Google Maps tiles in Student Eats. Register and verify native Firebase App Check first. See `backend/moneymap-ai/README.md`.
4. **Secure screen (`FLAG_SECURE`)** — `plugins/withAndroidSecureScreen.js` automatically enables `FLAG_SECURE` for `production` and `preview` EAS profiles (and `eas.json` sets `SECURE_SCREEN_ENABLED=true`). Confirm it is not overridden with `SECURE_SCREEN_ENABLED=false` for release builds.
5. **Icon / splash** — `assets/splash-icon.png` referenced as icon + adaptive icon; regenerate with `npm run asset:splash` if branding changes.
6. **Privacy** — publish `docs/privacy-policy.md`; complete Play Data safety using `docs/play-data-safety.md`.
7. **Version** — bump `expo.version` and `android.versionCode`.

## Build commands

```bash
npm ci
npm test
npx expo-doctor
# Development APK
eas build --profile development --platform android
# Store AAB
eas build --profile production --platform android
```

## Verify install

Execute and attach the required P0/P1 results from [`docs/native-mobile-test-suite.md`](./native-mobile-test-suite.md). The abbreviated items below are not a substitute for that evidence.

1. Install APK/AAB on a clean device/emulator (API 26+).
2. Cold start &lt; ~2s on mid-range hardware after first open.
3. With Online Personalization **off**, confirm zero outbound proxy/Gemini/Places traffic. With Online Personalization **on + consented** in airplane mode, confirm local budget overview stays functional and Smart Tips / Student Eats display their unavailable/retry states cleanly without fabricating offline AI cards.
4. With Online Personalization **on + consented** online, verify Student Eats Google Maps tiles, Google Places discovery (both with location granted and denied → TIP QC fallback), and grounded Gemini recommendations.
4. Enable reminders → grant notifications → create recurring bill → confirm schedule.
5. Import sample CSV and XLSX; bad rows reported.
6. App lock: immediate fourth-digit PIN unlock, wrong-PIN cooldown, ordinary biometric fallback, Forgot PIN native-auth success/cancel/unavailable, replacement PIN with unchanged ledger/key, deliberate local reset, and interrupted-reset resume.
7. Backup → wipe app data → restore.
8. Complete SQLCipher byte/wrong-key/key-loss and schema-upgrade checks with synthetic data.
9. Complete TalkBack, Accessibility Scanner, maximum text size, keyboard, safe-area, rotation, and tablet checks.
10. Compare representative phone/tablet states against the live Figma file with exact revision and frame/node IDs recorded.
11. Confirm destructive-reset evidence uses a disposable synthetic fixture, preserves external backup files, removes the internal database/key/PIN state, and never captures secrets or real financial records.

## Out of scope (do not ship)

Bank sync, cloud ledger sync, multi-user, ads, analytics, FCM marketing push, TypeScript migration.
