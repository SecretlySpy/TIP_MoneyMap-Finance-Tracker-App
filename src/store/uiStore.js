import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";
import { create } from "zustand";
import { clearPin, getPinLockoutStatus, hasStoredPin, setPin, tryLocalAuthentication, tryRecoveryAuthentication, verifyPinWithLockout, } from "../services/appLock";
import { getReminderPermissionStatus, syncBillReminderNotifications, } from "../services/notificationScheduler";
import { clearOnboardingDraft, createOnboardingDraft, loadOnboardingDraftResult, saveOnboardingDraft, } from "../services/onboarding";
import { DEFAULT_PREFERENCES, loadPreferencesResult, savePreferences, SPLASH_SEEN_KEY, } from "../services/preferences";
let preferencesPromise = null;
let onboardingWriteQueue = Promise.resolve();
let preferenceWriteQueue = Promise.resolve();
let appStateSubscriptionAttached = false;
export const PIN_RECOVERY_AUTHORIZATION_MILLIS = 5 * 60 * 1000;
/** Optional finance snapshot supplier registered by financeStore to avoid a circular import. */
let financeSnapshotProvider = null;
export function registerFinanceSnapshotProvider(provider) {
    financeSnapshotProvider = provider;
}
function preferencesFromState(state) {
    const personalizationEnabled = state.onlinePersonalizationEnabled !== undefined
        ? state.onlinePersonalizationEnabled
        : state.smartTipsEnabled;
    const consentAccepted = state.onlinePersonalizationConsentAccepted !== undefined
        ? state.onlinePersonalizationConsentAccepted
        : state.smartTipsConsentAccepted;
    return {
        appLockEnabled: state.appLockEnabled,
        budgetCycle: state.budgetCycle ?? "MONTHLY",
        currencySymbol: state.currencySymbol,
        remindersEnabled: state.remindersEnabled,
        onlinePersonalizationEnabled: personalizationEnabled,
        onlinePersonalizationConsentAccepted: consentAccepted,
        smartTipsEnabled: personalizationEnabled,
        smartTipsConsentAccepted: consentAccepted,
        themePreference: state.themePreference,
    };
}
function queuePreferenceWrite(operation) {
    const pending = preferenceWriteQueue.catch(() => undefined).then(operation);
    preferenceWriteQueue = pending;
    return pending;
}
async function persist(state) {
    await queuePreferenceWrite(() => savePreferences(preferencesFromState(state)));
}
async function updatePreferenceWithRollback(set, get, patch, sideEffect) {
    const previous = preferencesFromState(get());
    const previousPatch = Object.fromEntries(Object.keys(patch).map((key) => [key, get()[key]]));
    set(patch);
    try {
        await queuePreferenceWrite(async () => {
            await savePreferences(preferencesFromState(get()));
            if (sideEffect) {
                await sideEffect();
            }
        });
    } catch (error) {
        set({ ...previous, ...previousPatch });
        throw error;
    }
}
export function shouldFailClosedPreferenceLoad(preferenceStatus, pinExists) {
    return pinExists && preferenceStatus !== "loaded";
}
// Serialize draft writes so rapid form edits cannot finish out of order and revive stale input.
function queueOnboardingWrite(operation) {
    const pending = onboardingWriteQueue.catch(() => undefined).then(operation);
    onboardingWriteQueue = pending;
    return pending;
}
/**
 * Rebuild OS local notifications from the current finance + preference snapshot.
 * @param {{ requestPermissionIfNeeded?: boolean }} [options]
 */
export async function syncRemindersFromStores(options = {}) {
    const ui = useUiStore.getState();
    const snapshot = financeSnapshotProvider ? financeSnapshotProvider() : null;
    const rules = snapshot?.recurringRules ?? [];
    const categoriesById = new Map((snapshot?.categories ?? []).map((category) => [category.id, category]));
    const result = await syncBillReminderNotifications({
        rules,
        categoriesById,
        remindersEnabled: ui.remindersEnabled,
        currencySymbol: ui.currencySymbol,
        requestPermissionIfNeeded: options.requestPermissionIfNeeded === true,
    });
    useUiStore.setState({
        notificationPermissionDenied: result.permissionDenied,
        notificationHint: result.errorMessage,
    });
    return result;
}
export const useUiStore = create((set, get) => ({
    ...DEFAULT_PREFERENCES,
    hasPin: false,
    hasSeenSplash: false,
    isLocked: false,
    onboardingDraft: null,
    onboardingLoadError: null,
    onboardingDraftInvalid: false,
    splashReadError: null,
    preferenceLoadError: null,
    preferencesReady: false,
    notificationPermissionDenied: false,
    notificationHint: null,
    pinRecoveryAuthorizedAt: null,
    localDataGeneration: 0,
    localResetInProgress: false,
    ensurePreferencesLoaded: async () => {
        if (get().preferencesReady) {
            return;
        }
        if (preferencesPromise !== null) {
            await preferencesPromise;
            return;
        }
        preferencesPromise = (async () => {
            const [preferenceResult, pinResult, splashResult, onboardingResult] = await Promise.all([
                loadPreferencesResult(),
                hasStoredPin()
                    .then((exists) => ({ exists, status: "loaded" }))
                    .catch(() => ({ exists: false, status: "unreadable" })),
                SecureStore.getItemAsync(SPLASH_SEEN_KEY)
                    .then((value) => ({ value, status: "loaded" }))
                    .catch(() => ({ value: null, status: "unreadable" })),
                loadOnboardingDraftResult(),
            ]);
            const preferences = preferenceResult.preferences;
            const pinStateUnreadable = pinResult.status === "unreadable";
            const failClosedForPinState = pinStateUnreadable
                && (preferences.appLockEnabled || preferenceResult.status !== "loaded");
            const pinExists = pinResult.exists || failClosedForPinState;
            const failClosed = shouldFailClosedPreferenceLoad(preferenceResult.status, pinExists)
                || failClosedForPinState;
            const firstRun = splashResult.value !== "true";
            set({
                ...preferences,
                hasPin: pinExists,
                hasSeenSplash: splashResult.value === "true",
                isLocked: (preferences.appLockEnabled && pinExists) || failClosed,
                onboardingDraft: firstRun && onboardingResult.status === "loaded"
                    ? onboardingResult.draft
                    : null,
                onboardingLoadError: firstRun && onboardingResult.status === "unreadable"
                    ? "Saved setup progress could not be read. Try again before starting so it is not overwritten."
                    : firstRun && onboardingResult.status === "invalid"
                        ? "Saved setup progress is damaged or from a newer version. It has not been deleted."
                        : null,
                onboardingDraftInvalid: firstRun && onboardingResult.status === "invalid",
                splashReadError: splashResult.status === "unreadable"
                    ? "Saved app start state could not be read. Retry before starting setup."
                    : null,
                preferenceLoadError: pinStateUnreadable && failClosed
                    ? "Secure app-lock data could not be read. Retry when device secure storage is available."
                    : failClosed
                        ? "App preferences could not be verified. Unlock with your stored PIN to restore secure defaults."
                        : null,
                preferencesReady: true,
            });
            if (preferences.remindersEnabled) {
                const permission = await getReminderPermissionStatus();
                set({
                    notificationPermissionDenied: !permission.granted && permission.status !== "undetermined",
                    notificationHint: !permission.granted && permission.status !== "undetermined"
                        ? "Notification permission is off. Enable it in system settings to get bill alerts."
                        : null,
                });
                // Cold start: schedule if already permitted; never prompt here.
                void syncRemindersFromStores({ requestPermissionIfNeeded: false });
            }
            if (!appStateSubscriptionAttached) {
                appStateSubscriptionAttached = true;
                // Lock only on true backgrounding. Android "inactive" fires for share sheets and
                // system dialogs and must not force the PIN gate mid-action.
                AppState.addEventListener("change", (next) => {
                    if (next !== "background") {
                        return;
                    }
                    const current = get();
                    if (current.appLockEnabled && current.hasPin && !current.isLocked) {
                        set({ isLocked: true, pinRecoveryAuthorizedAt: null });
                    }
                    else if (current.pinRecoveryAuthorizedAt !== null) {
                        set({ pinRecoveryAuthorizedAt: null });
                    }
                });
            }
        })();
        try {
            await preferencesPromise;
        }
        finally {
            preferencesPromise = null;
        }
    },
    lockNow: () => {
        const current = get();
        if (current.appLockEnabled && current.hasPin) {
            set({ isLocked: true, pinRecoveryAuthorizedAt: null });
        }
        else if (current.pinRecoveryAuthorizedAt !== null) {
            set({ pinRecoveryAuthorizedAt: null });
        }
    },
    setHasSeenSplash: async (seen) => {
        await SecureStore.setItemAsync(SPLASH_SEEN_KEY, seen ? "true" : "false");
        set({ hasSeenSplash: seen, splashReadError: null });
    },
    beginOnboarding: async () => {
        if (get().splashReadError !== null) {
            let seen;
            try {
                seen = await SecureStore.getItemAsync(SPLASH_SEEN_KEY);
            }
            catch {
                throw new Error("Saved app start state is still unavailable. No setup draft was written.");
            }
            if (seen === "true") {
                set({ hasSeenSplash: true, splashReadError: null });
                return null;
            }
            set({ splashReadError: null });
        }
        const existing = get().onboardingDraft;
        if (existing !== null) {
            return existing;
        }
        if (get().onboardingLoadError !== null) {
            const result = await loadOnboardingDraftResult();
            if (result.status === "unreadable" || result.status === "invalid") {
                throw new Error(result.status === "invalid"
                    ? "Saved setup progress cannot be resumed. Discard it explicitly before starting again."
                    : "Saved setup progress is still unavailable. No new draft was written.");
            }
            if (result.status === "loaded" && result.draft !== null) {
                set({ onboardingDraft: result.draft, onboardingLoadError: null, onboardingDraftInvalid: false });
                return result.draft;
            }
            set({ onboardingLoadError: null, onboardingDraftInvalid: false });
        }
        const draft = createOnboardingDraft();
        const saved = await queueOnboardingWrite(() => saveOnboardingDraft(draft));
        set({ onboardingDraft: saved, onboardingLoadError: null, onboardingDraftInvalid: false });
        return saved;
    },
    discardInvalidOnboardingDraft: async () => {
        await queueOnboardingWrite(async () => {
            const result = await loadOnboardingDraftResult();
            if (result.status === "unreadable") {
                throw new Error("Saved setup progress is still unavailable. Nothing was deleted.");
            }
            if (result.status === "loaded" && result.draft !== null) {
                set({ onboardingDraft: result.draft, onboardingLoadError: null, onboardingDraftInvalid: false });
                return;
            }
            if (result.status === "invalid") {
                await clearOnboardingDraft();
            }
            set({ onboardingLoadError: null, onboardingDraftInvalid: false });
        });
    },
    saveOnboardingProgress: async (draft) => {
        const saved = await queueOnboardingWrite(() => saveOnboardingDraft(draft));
        set({ onboardingDraft: saved });
        return saved;
    },
    completeOnboarding: async () => {
        await onboardingWriteQueue;
        await SecureStore.setItemAsync(SPLASH_SEEN_KEY, "true");
        set({ hasSeenSplash: true, onboardingDraft: null, onboardingLoadError: null, onboardingDraftInvalid: false, splashReadError: null });
        // The completion marker is authoritative; a failed cleanup cannot roll it back.
        await queueOnboardingWrite(() => clearOnboardingDraft()).catch(() => undefined);
    },
    setAppLockEnabled: async (enabled) => {
        if (enabled) {
            const pinExists = await hasStoredPin();
            await updatePreferenceWithRollback(set, get, { appLockEnabled: true, hasPin: pinExists, isLocked: pinExists });
        }
        else {
            await updatePreferenceWithRollback(set, get, { appLockEnabled: false, isLocked: false, pinRecoveryAuthorizedAt: null });
        }
    },
    setRemindersEnabled: async (enabled) => {
        await updatePreferenceWithRollback(
            set,
            get,
            { remindersEnabled: enabled, notificationHint: null },
            () => syncRemindersFromStores({ requestPermissionIfNeeded: enabled }),
        );
    },
    setCurrencySymbol: async (symbol) => {
        const next = symbol.trim().slice(0, 4) || "₱";
        await updatePreferenceWithRollback(
            set,
            get,
            { currencySymbol: next },
            () => {
                if (get().remindersEnabled) {
                    void syncRemindersFromStores({ requestPermissionIfNeeded: false });
                }
            },
        );
    },
    setOnlinePersonalizationEnabled: async (enabled) => {
        await updatePreferenceWithRollback(set, get, {
            onlinePersonalizationEnabled: enabled,
            smartTipsEnabled: enabled,
        });
    },
    acceptOnlinePersonalizationConsent: async () => {
        await updatePreferenceWithRollback(set, get, {
            onlinePersonalizationConsentAccepted: true,
            onlinePersonalizationEnabled: true,
            smartTipsConsentAccepted: true,
            smartTipsEnabled: true,
        });
    },
    declineOnlinePersonalizationConsent: async () => {
        await updatePreferenceWithRollback(set, get, {
            onlinePersonalizationConsentAccepted: false,
            onlinePersonalizationEnabled: false,
            smartTipsConsentAccepted: false,
            smartTipsEnabled: false,
        });
    },
    setSmartTipsEnabled: async (enabled) => {
        await get().setOnlinePersonalizationEnabled(enabled);
    },
    acceptSmartTipsConsent: async () => {
        await get().acceptOnlinePersonalizationConsent();
    },
    declineSmartTipsConsent: async () => {
        await get().declineOnlinePersonalizationConsent();
    },
    setThemePreference: async (theme) => {
        await updatePreferenceWithRollback(set, get, { themePreference: theme });
    },
    setBudgetCycle: async (cycle) => {
        const next = cycle === "WEEKLY" || cycle === "SEMIMONTHLY" ? cycle : "MONTHLY";
        await updatePreferenceWithRollback(set, get, { budgetCycle: next });
    },
    setupPin: async (pin) => {
        await setPin(pin);
        await updatePreferenceWithRollback(set, get, { hasPin: true, appLockEnabled: true, isLocked: false, pinRecoveryAuthorizedAt: null });
    },
    clearStoredPin: async () => {
        await clearPin();
        set({ hasPin: false, appLockEnabled: false, isLocked: false });
        await persist(get());
    },
    unlockWithPin: async (pin) => {
        const result = await verifyPinWithLockout(pin);
        if (result.ok) {
            const recoveringPreferences = get().preferenceLoadError !== null;
            set({
                appLockEnabled: recoveringPreferences ? true : get().appLockEnabled,
                isLocked: false,
                pinRecoveryAuthorizedAt: null,
                preferenceLoadError: null,
            });
            if (recoveringPreferences) {
                // Unlock the current session even if SecureStore is still unavailable; the
                // app remains configured to re-lock on background and on the next cold start.
                await persist(get()).catch(() => {
                    set({ preferenceLoadError: "Secure app-lock preferences could not be rewritten. The next launch will require your PIN again." });
                });
            }
        }
        return result;
    },
    readPinLockout: async () => getPinLockoutStatus(),
    unlockWithBiometrics: async () => {
        const result = await tryLocalAuthentication();
        if (result === "success") {
            const recoveringPreferences = get().preferenceLoadError !== null;
            set({
                appLockEnabled: recoveringPreferences ? true : get().appLockEnabled,
                isLocked: false,
                pinRecoveryAuthorizedAt: null,
                preferenceLoadError: null,
            });
            if (recoveringPreferences) {
                // A verified biometric unlock restores the same fail-closed defaults as PIN
                // recovery, including background relocking for the current session.
                await persist(get()).catch(() => {
                    set({ preferenceLoadError: "Secure app-lock preferences could not be rewritten. The next launch will require authentication again." });
                });
            }
        }
        return result;
    },
    beginPinRecovery: async () => {
        set({ pinRecoveryAuthorizedAt: null });
        const result = await tryRecoveryAuthentication();
        if (result === "success") {
            set({ pinRecoveryAuthorizedAt: Date.now() });
        }
        return result;
    },
    cancelPinRecovery: () => set({ pinRecoveryAuthorizedAt: null }),
    completePinRecovery: async (pin, now = Date.now()) => {
        const authorizedAt = get().pinRecoveryAuthorizedAt;
        const authorized = Number.isSafeInteger(authorizedAt)
            && now >= authorizedAt
            && now - authorizedAt <= PIN_RECOVERY_AUTHORIZATION_MILLIS;
        if (!authorized) {
            set({ pinRecoveryAuthorizedAt: null });
            return { ok: false, reason: "authorization-expired" };
        }
        set({ pinRecoveryAuthorizedAt: null });
        await setPin(pin);
        set({
            appLockEnabled: true,
            hasPin: true,
            isLocked: false,
            preferenceLoadError: null,
        });
        await queuePreferenceWrite(() => savePreferences({
            ...preferencesFromState(get()),
            appLockEnabled: true,
        })).catch(() => {
            set({ preferenceLoadError: "Your new PIN was saved, but secure app-lock settings could not be rewritten. The next launch will require your new PIN again." });
        });
        return { ok: true };
    },
    beginLocalReset: async () => {
        set({ localResetInProgress: true, pinRecoveryAuthorizedAt: null });
        await Promise.all([
            onboardingWriteQueue.catch(() => undefined),
            preferenceWriteQueue.catch(() => undefined),
        ]);
    },
    cancelLocalReset: () => set({ localResetInProgress: false }),
    resetUiAfterLocalReset: () => {
        preferencesPromise = null;
        onboardingWriteQueue = Promise.resolve();
        preferenceWriteQueue = Promise.resolve();
        set((state) => ({
            ...DEFAULT_PREFERENCES,
            hasPin: false,
            hasSeenSplash: false,
            isLocked: false,
            onboardingDraft: null,
            onboardingLoadError: null,
            onboardingDraftInvalid: false,
            splashReadError: null,
            preferenceLoadError: null,
            preferencesReady: true,
            notificationPermissionDenied: false,
            notificationHint: null,
            pinRecoveryAuthorizedAt: null,
            localDataGeneration: state.localDataGeneration + 1,
            localResetInProgress: false,
        }));
    },
}));
