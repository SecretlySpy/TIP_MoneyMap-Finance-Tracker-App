# Firebase App Check & Google Cloud Run AI Integration Guide

## 1. Overview & Architecture

MoneyMap is an **offline-first personal finance tracker**. Transactions, accounts, transfers, splits, budgets, recurring rules, goals, and reports remain 100% operational on-device without internet connectivity.

Optional **Online Personalization** powers **Smart Tips** recommendations and **Student Eats Near Me** (live Google Places API (New) discovery on native Google Maps + grounded Gemini meal recommendations). To protect user privacy and project quotas:
- **No Gemini credentials** are ever bundled with the mobile client.
- Outbound AI and Places requests pass through a stateless **Google Cloud Run proxy** (`/v1/smart-tips`, `/v1/eats-tips`, `/v1/places-nearby`, `/health`).
- **Firebase App Check** attests that requests originate from a legitimate, untampered build of MoneyMap before the proxy queries Gemini or Places.
- Only **anonymized whole-peso summaries** (`PHP_WHOLE_PESOS_V2`, never raw transactions, notes, or coordinates) are transmitted to Gemini. Student Eats place results use a 10-minute in-memory session cache only (no offline DB persistence, per Google Maps Platform ToS).

```mermaid
sequenceDiagram
    autonumber
    actor User as Student User
    participant App as MoneyMap App (React Native)
    participant AppCheck as Firebase App Check (Play Integrity / Debug)
    participant Proxy as Cloud Run Proxy (Node.js)
    participant SM as Google Secret Manager
    participant Gemini as Google Gemini API (Free Tier)

    User->>App: Enable Smart Tips + Accept Consent
    App->>AppCheck: Request App Check Token (getToken)
    AppCheck-->>App: Return Attestation Token
    App->>Proxy: POST /v1/smart-tips (Payload + App Check Token + Consent Header)
    Note over Proxy: Validate Token with Firebase Admin SDK
    Note over Proxy: Validate Payload Schema & Rate Limits
    Proxy->>SM: Read GEMINI_API_KEY (injected at startup)
    Proxy->>Gemini: POST generateContent (gemini-3.5-flash-lite)
    Gemini-->>Proxy: Return JSON Tips
    Proxy-->>App: Return Sanitized Tips Array
    App->>User: Display Online Recommendations (✨)
    Note over App: Show unavailable/retry state if any network or quota error occurs (local budget overview stays offline)
```

---

## 2. Cloud Configuration & Project References

| Resource | Value | Notes |
|---|---|---|
| **Google Cloud Project** | `Google-Developer-Program-Trial` | Project ID: `project-50d13184-689a-4396-ab2` |
| **Android Package Name** | `com.moneymap.financetracker` | Must match `app.json` / `app.config.js` |
| **App Check Provider** | Play Integrity (Release) / Debug (Development) | Registered in Firebase Console |
| **Cloud Run Service Account** | `moneymap-ai-run@project-50d13184-689a-4396-ab2.iam.gserviceaccount.com` | Granted `Secret Manager Secret Accessor` on `moneymap-gemini-key` |
| **Secret Manager Secret** | `moneymap-gemini-key:1` | Holds Gemini API key from Archim-Gemini-Default-Project |
| **Allowed Models** | `gemini-3.5-flash-lite`, `gemini-1.5-flash`, `gemini-1.5-flash-8b` | Free Tier only; paid models strictly blocked |
| **Budget & Spend Control** | $1 monthly budget alert + max 1 Cloud Run instance | Enforced to prevent trial credit consumption |

---

## 3. Firebase & Expo Native Configuration

### A. Gitignore & Credentials Safety
Per `AGENTS.md` and Google Cloud security standards, `/google-services.json` is gitignored:
```gitignore
/google-services.json
```
Never commit API keys, service account JSON files, keystores, or debug tokens to version control.

### B. Dynamic Expo Config ([app.config.js](../app.config.js))
Expo loads `.env` via `dotenv`, incorporates `@react-native-firebase/app` and `@react-native-firebase/app-check` plugins, links `./google-services.json`, and wires the Android Google Maps API key:
```javascript
require("dotenv").config();

module.exports = ({ config }) => {
  return {
    ...config,
    android: {
      ...(config.android ?? {}),
      googleServicesFile: "./google-services.json",
      config: {
        ...(config.android?.config ?? {}),
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "",
        },
      },
    },
    plugins: [
      ...(config.plugins ?? []),
      "@react-native-firebase/app",
      "@react-native-firebase/app-check",
    ],
    extra: {
      ...(config.extra ?? {}),
    },
  };
};
```

---

## 4. Mobile Implementation

### A. App Check Token Provider ([src/remote/firebaseAppCheck.js](../src/remote/firebaseAppCheck.js))
- Uses `@react-native-firebase/app-check` modular v27 API.
- Configures `debug` provider in `__DEV__` and `playIntegrity` in production builds.
- Enables `isTokenAutoRefreshEnabled: true` for automatic background renewal.
- Supports `getMoneyMapAppCheckToken(forceRefresh = false)` with single-lifecycle promise memoization and controlled retry.

### B. AI Proxy Client ([src/remote/aiProxyClient.js](../src/remote/aiProxyClient.js))
- Enforces strict fail-closed security: requires `enabled === true`, `consentAccepted === true`, and a valid token.
- Covers `/v1/smart-tips`, `/v1/eats-tips`, and `/v1/places-nearby`.
- Includes automatic retry with `forceRefresh = true` on HTTP 401 responses to recover from expired tokens.
- Enforces a 12-second abort timeout.
- Helper `isAiProxyConfigured()` verifies both the HTTPS backend URL and provider registration.

### C. Application Entry Hook ([App.js](../App.js))
- Registers the App Check provider before mounting the application root.
- Uses dynamic `await import("./src/remote/firebaseAppCheck")` so native Firebase SDK loading is lazy and decoupled until a token is requested.

### D. UI State Indicators ([src/screens/SmartTipsScreen.jsx](../src/screens/SmartTipsScreen.jsx))
Differentiates all online/local states while keeping the monthly budget overview card 100% offline:
1. **Online recommendations available (✨):** AI suggestions loaded successfully.
2. **Connecting to online personalization (⏳):** Request in flight.
3. **Online personalization disabled (📱):** Toggle off or consent unconfirmed (recommendation cards hidden).
4. **Peso tips only (₱):** Non-`₱` display currency selected (online AI endpoints are PHP-only).
5. **Online personalization not configured (⚙️):** Enabled but backend URL or provider missing.
6. **Online service unavailable (⚠️):** Server/quota/network error; displays retry prompt (no fabricated offline AI cards).

---

## 5. Google Cloud Run Backend

Located in [backend/moneymap-ai/](../backend/moneymap-ai/).

### Deployment Command
```bash
gcloud run deploy moneymap-ai-proxy \
  --source backend/moneymap-ai \
  --region asia-southeast1 \
  --platform managed \
  --allow-unauthenticated \
  --service-account moneymap-ai-run@project-50d13184-689a-4396-ab2.iam.gserviceaccount.com \
  --set-secrets="GEMINI_API_KEY=moneymap-gemini-key:1" \
  --set-env-vars="FIREBASE_PROJECT_ID=project-50d13184-689a-4396-ab2,GEMINI_MODEL=gemini-3.5-flash-lite,EXPECTED_FIREBASE_APP_ID=1:644502021888:android:b55d182b7c556e414f35e5" \
  --max-instances 1 \
  --memory 256Mi \
  --cpu 1 \
  --timeout 15s
```

### Server Safeguards
- **App Check Verification & App ID Check:** Token validated via `firebase-admin/app-check`. When `EXPECTED_FIREBASE_APP_ID` is set, requests from any other app in the same Firebase project are rejected with HTTP 403 (`unauthorized_app`).
- **Free Tier Whitelist:** `ALLOWED_FREE_TIER_MODELS` strictly whitelists `gemini-3.5-flash-lite`, `gemini-1.5-flash`, and `gemini-1.5-flash-8b`. Paid or unlisted models are rejected with 503.
- **Dual-Layer Rate Limiter:** Enforces **8 requests/min** per verified client (`${appId}:${clientIp}`) plus **60 requests/min** at the app/container level (`__app__:${appId}`) with IP regex sanitization and TTL cleanup to block `X-Forwarded-For` spoofing.
- **Payload Validation:** Enforces contract v2 (`contractVersion: 2`, `moneyUnit: "PHP_WHOLE_PESOS_V2"`, whole Philippine pesos) on AI endpoints and bounded coordinates/radius on `/v1/places-nearby`. Rejects legacy centavo fields, transactions, notes, or coordinates in AI payloads with 422, and rejects numeric claims inside AI prose with 503.
- **Cost & Quota Safeguards:** Bounded to 1 instance (`--max-instances 1`) with $1 monthly budget alert. Note: Budget alerts notify administrators of spend, but do not automatically terminate active instances.

---

## 6. Testing & Quality Assurance Runbook

### Running Automated Tests
```bash
# Mobile test suite (68 suites, 500 tests last verified on 2026-10-29)
npm test

# Android launcher environment check
npm run test:android-launcher
npm run android:check

# Backend proxy test suite (15 tests)
cd backend/moneymap-ai && npm test
```

### Android Emulator Testing with App Check Debug Provider
1. Start the Android emulator:
   ```bash
   node scripts/emulator.mjs start
   ```
2. Build and run the development app:
   ```bash
   npm run android:preserve
   ```
3. Inspect Android Logcat for the Firebase App Check debug token:
   ```bash
   adb logcat -s "FirebaseAppCheck" | grep "Debug token"
   ```
4. Copy the generated UUID debug token and register it in the **Firebase Console → App Check → Apps → com.moneymap.financetracker → Manage debug tokens**.
5. Optionally set `EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN=<UUID>` in your local `.env`.
6. Set `EXPO_PUBLIC_MONEYMAP_AI_URL=<Cloud Run Service URL>` in `.env`.
7. Navigate to **Smart Tips** or **Student Eats** in MoneyMap, enable the toggle, accept consent, and verify that the status badge updates to `Online recommendations available`.

---

## 7. Remaining Manual Actions in Google Cloud & Firebase Console

Before live testing with Cloud Run:
1. **Firebase Console:**
   - Under **App Check → Apps**, verify that `com.moneymap.financetracker` is registered under Android.
   - For Play Store release builds: link **Play Integrity** with the Google Play Console signing SHA-256 fingerprint.
   - For emulator testing: register the debug token output from Logcat.
2. **Google Cloud Run:**
   - Run the `gcloud run deploy` command shown in Section 5.
   - Ensure the Cloud Run service URL is placed into `.env` as `EXPO_PUBLIC_MONEYMAP_AI_URL=https://...`.
3. **Secret Manager:**
   - Verify version 1 of `moneymap-gemini-key` contains the valid Gemini API key from `Archim-Gemini-Default-Project`.
