import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { OptionChipRow } from "../components/OptionChipRow";
import { ScreenContainer } from "../components/ScreenContainer";
import { SectionCard } from "../components/SectionCard";
import { TextPromptModal } from "../components/TextPromptModal";
import { Toggle } from "../components/Toggle";
import { buildBackup, buildTransactionsCsv, exportFileName, serializeBackup, shareDocument, } from "../services/dataTransfer";
import { encryptBackup, isBackupEncryptionSupported, MIN_PASSPHRASE_LENGTH } from "../services/encryptedBackup";
import { mapsFromState, useFinanceStore } from "../store/financeStore";
import { useUiStore } from "../store/uiStore";
import { useTheme } from "../theme/tokens";

const CURRENCY_OPTIONS = [
    { value: "₱", label: "₱" },
    { value: "$", label: "$" },
    { value: "€", label: "€" },
    { value: "£", label: "£" },
    { value: "¥", label: "¥" },
];
const THEME_OPTIONS = [
    { value: "system", label: "System" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
];
const BUDGET_CYCLE_OPTIONS = [
    { value: "MONTHLY", label: "Monthly" },
    { value: "SEMIMONTHLY", label: "Semi-monthly" },
    { value: "WEEKLY", label: "Weekly" },
];

function SettingsRow({ emoji, label, onPress, subtitle, trailing }) {
    const theme = useTheme();
    return (<Pressable accessibilityRole={onPress === undefined ? "text" : "button"} disabled={onPress === undefined} onPress={onPress} style={{
            alignItems: "center",
            flexDirection: "row",
            gap: theme.spacing.md,
            minHeight: theme.sizes.minTouchTarget,
        }}>
      <Text style={{ fontFamily: theme.fonts.regular, fontSize: theme.typeScale.body, width: theme.typeScale.emptyTitle }}>
        {emoji}
      </Text>
      <View style={{ flex: 1, gap: theme.spacing.xxs }}>
        <Text style={{
            color: theme.colors.text,
            fontFamily: theme.fonts.medium,
            fontSize: theme.typeScale.body,
            lineHeight: theme.typeScale.cardHeader,
        }}>
          {label}
        </Text>
        {subtitle ? (
          <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.tiny }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </Pressable>);
}
function SettingsSection({ children, title }) {
    const theme = useTheme();
    const childArray = Array.isArray(children) ? children.filter(Boolean) : [children];
    return (<View style={{ gap: theme.spacing.sm }}>
      <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.small }}>
        {title}
      </Text>
      <SectionCard padding={theme.spacing.lg} style={{ gap: theme.spacing.md }}>
        {childArray.map((child, idx) => (
          <View key={`settings-card-item-${idx}`} style={{ gap: theme.spacing.md }}>
            {idx > 0 ? <View style={{ height: 1, backgroundColor: theme.colors.outline }} /> : null}
            {child}
          </View>
        ))}
      </SectionCard>
    </View>);
}
export function SettingsScreen({ navigation }) {
    const themePreference = useUiStore((state) => state.themePreference);
    const theme = useTheme();
    const appLockEnabled = useUiStore((state) => state.appLockEnabled);
    const remindersEnabled = useUiStore((state) => state.remindersEnabled);
    const notificationPermissionDenied = useUiStore((state) => state.notificationPermissionDenied);
    const notificationHint = useUiStore((state) => state.notificationHint);
    const hasPin = useUiStore((state) => state.hasPin);
    const setAppLockEnabled = useUiStore((state) => state.setAppLockEnabled);
    const setRemindersEnabled = useUiStore((state) => state.setRemindersEnabled);
    const onlinePersonalizationEnabled = useUiStore((state) => state.onlinePersonalizationEnabled ?? state.smartTipsEnabled);
    const onlinePersonalizationConsentAccepted = useUiStore((state) => state.onlinePersonalizationConsentAccepted ?? state.smartTipsConsentAccepted);
    const setOnlinePersonalizationEnabled = useUiStore((state) => state.setOnlinePersonalizationEnabled ?? state.setSmartTipsEnabled);
    const acceptOnlinePersonalizationConsent = useUiStore((state) => state.acceptOnlinePersonalizationConsent ?? state.acceptSmartTipsConsent);
    const declineOnlinePersonalizationConsent = useUiStore((state) => state.declineOnlinePersonalizationConsent ?? state.declineSmartTipsConsent);
    const currencySymbol = useUiStore((state) => state.currencySymbol);
    const setCurrencySymbol = useUiStore((state) => state.setCurrencySymbol);
    const budgetCycle = useUiStore((state) => state.budgetCycle) ?? "MONTHLY";
    const setBudgetCycle = useUiStore((state) => state.setBudgetCycle);
    const setThemePreference = useUiStore((state) => state.setThemePreference);
    const clearStoredPin = useUiStore((state) => state.clearStoredPin);
    const accounts = useFinanceStore((state) => state.accounts);
    const categories = useFinanceStore((state) => state.categories);
    const transactions = useFinanceStore((state) => state.transactions);
    const transactionGroups = useFinanceStore((state) => state.transactionGroups);
    const transfers = useFinanceStore((state) => state.transfers);
    const budgets = useFinanceStore((state) => state.budgets);
    const recurringRules = useFinanceStore((state) => state.recurringRules);
    const goals = useFinanceStore((state) => state.goals);
    const reconciliationState = useFinanceStore((state) => state.reconciliationState);
    const categoryRules = useFinanceStore((state) => state.categoryRules);
    const tabNavigation = navigation.getParent();
    const rootNavigation = tabNavigation?.getParent();
    const [encryptModalVisible, setEncryptModalVisible] = useState(false);
    const [encryptingBackup, setEncryptingBackup] = useState(false);
    const trailingText = (value) => (<Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.body }}>
      {value}
    </Text>);
    const valuePill = (value) => (<View style={{
            backgroundColor: theme.colors.tint,
            borderRadius: theme.radii.chip,
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: theme.spacing.compact,
        }}>
      <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
        {value}
      </Text>
    </View>);
    const cycleThemePreference = () => {
        const order = THEME_OPTIONS.map((option) => option.value);
        const next = order[(order.indexOf(themePreference) + 1) % order.length];
        void setThemePreference(next);
    };
    const themeLabel = THEME_OPTIONS.find((option) => option.value === themePreference)?.label ?? "System";
    const handleAppLockToggle = async (enabled) => {
        if (enabled) {
            await setAppLockEnabled(true);
            rootNavigation?.navigate("AppLock");
            return;
        }
        Alert.alert("Disable app lock?", "Your PIN will be removed from this device.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Disable",
                style: "destructive",
                onPress: () => {
                    void clearStoredPin();
                },
            },
        ]);
    };
    const handleExportCsv = async () => {
        try {
            const { accountsById, categoriesById } = mapsFromState({ accounts, categories });
            const csv = buildTransactionsCsv(transactions, categoriesById, accountsById);
            await shareDocument(
                "MoneyMap CSV export",
                exportFileName("moneymap-transactions", "csv"),
                csv,
            );
        }
        catch (error) {
            Alert.alert("Export failed", error instanceof Error ? error.message : "Could not share CSV.");
        }
    };
    const sharePlaintextBackup = async () => {
        try {
            const backup = buildBackup({ accounts, categories, transactions, transactionGroups, transfers, budgets, recurringRules, goals, reconciliation: reconciliationState, categoryRules });
            await shareDocument(
                "MoneyMap backup",
                exportFileName("moneymap-backup", "json"),
                serializeBackup(backup),
            );
        }
        catch (error) {
            Alert.alert("Backup failed", error instanceof Error ? error.message : "Could not share backup.");
        }
    };
    const handleEncryptedBackupConfirm = async (passphrase) => {
        if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
            Alert.alert("Passphrase too short", `Use at least ${MIN_PASSPHRASE_LENGTH} characters to encrypt your backup.`);
            return;
        }
        setEncryptingBackup(true);
        try {
            const backup = buildBackup({ accounts, categories, transactions, transactionGroups, transfers, budgets, recurringRules, goals, reconciliation: reconciliationState, categoryRules });
            const encryptedPayload = await encryptBackup(backup, passphrase);
            setEncryptModalVisible(false);
            await shareDocument(
                "MoneyMap encrypted backup",
                exportFileName("moneymap-backup-encrypted", "json"),
                encryptedPayload,
            );
        }
        catch (error) {
            Alert.alert("Encrypted backup failed", error instanceof Error ? error.message : "Could not encrypt backup.");
        }
        finally {
            setEncryptingBackup(false);
        }
    };
    const handleBackup = async () => {
        const supportsEncryption = isBackupEncryptionSupported();
        Alert.alert(
            "Export MoneyMap Backup",
            supportsEncryption
                ? "Choose Encrypted Backup (recommended for cloud drive or messaging apps) or Plaintext JSON."
                : "This backup contains your unencrypted accounts, balances, and complete transaction history. Share only with trusted destinations.",
            supportsEncryption
                ? [
                    { text: "Cancel", style: "cancel" },
                    { text: "Plaintext JSON", onPress: () => { void sharePlaintextBackup(); } },
                    { text: "Encrypted (Recommended)", onPress: () => setEncryptModalVisible(true) },
                ]
                : [
                    { text: "Cancel", style: "cancel" },
                    { text: "Share Backup", onPress: () => { void sharePlaintextBackup(); } },
                ],
        );
    };
    return (<ScreenContainer contentContainerStyle={{ gap: theme.spacing.xl }} testID="settings-screen">
      <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.screenTitle }}>
        Settings
      </Text>

      <SettingsSection title="SECURITY">
        <SettingsRow emoji="🔒" label="Optional app lock (PIN or biometrics)" onPress={() => rootNavigation?.navigate("AppLock")} trailing={<Toggle enabled={appLockEnabled && hasPin} label="App lock" onChange={(enabled) => void handleAppLockToggle(enabled)}/>}/>
        <SettingsRow emoji="🛡️" label="Encrypted database · separate key" trailing={trailingText("On")}/>
      </SettingsSection>

      <SettingsSection title="DATA">
        <SettingsRow emoji="📤" label="Export as CSV" onPress={() => void handleExportCsv()} trailing={trailingText("›")}/>
        <SettingsRow emoji="💾" label="Backup data" onPress={() => void handleBackup()} trailing={trailingText("›")}/>
        <SettingsRow emoji="♻️" label="Restore from backup" onPress={() => navigation.navigate("PasteImport", { mode: "backup" })} trailing={trailingText("›")}/>
        <SettingsRow emoji="📥" label="Import data (CSV / Excel)" onPress={() => navigation.navigate("Import")} trailing={trailingText("›")}/>
      </SettingsSection>

      <SettingsSection title="PREFERENCES">
        <View style={{ gap: theme.spacing.xs }}>
          <OptionChipRow
            accessibilityLabel="Currency symbol"
            label="💱 Currency symbol"
            onChange={(value) => void setCurrencySymbol?.(value)}
            options={CURRENCY_OPTIONS}
            value={currencySymbol}
          />
          <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.tiny }}>
            Display symbol only — stored amounts are not converted. Online tips require ₱.
          </Text>
        </View>
        <View style={{ gap: theme.spacing.xs }}>
          <OptionChipRow
            accessibilityLabel="Allowance and budget cycle"
            label="📅 Allowance cycle"
            onChange={(value) => void setBudgetCycle?.(value)}
            options={BUDGET_CYCLE_OPTIONS}
            value={budgetCycle}
          />
          <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.tiny }}>
            Adjusts Safe-to-Spend pacing on the Dashboard to match weekly, semi-monthly, or monthly student allowances.
          </Text>
        </View>
        <SettingsRow emoji="🎨" label="Theme" onPress={cycleThemePreference} subtitle="Light / Dark / System" trailing={valuePill(themeLabel)}/>
        <SettingsRow emoji="🗂️" label="Manage categories" onPress={() => navigation.navigate("ManageCategories")} trailing={trailingText("›")}/>
        <SettingsRow emoji="🏦" label="Manage accounts" onPress={() => navigation.navigate("ManageAccounts")} trailing={trailingText("›")}/>
        <SettingsRow emoji="📈" label="Reports & debt tools" onPress={() => navigation.navigate("Reports")} trailing={trailingText("›")}/>
      </SettingsSection>

      <SettingsSection title="SMART FEATURES">
        <SettingsRow
          emoji="✨"
          label="Online Personalization"
          onPress={() => {
            tabNavigation?.navigate("Home", { screen: "SmartTips" });
          }}
          subtitle="Get AI-powered budget tips and nearby food recommendations when online."
          trailing={
            <Toggle
              enabled={onlinePersonalizationEnabled}
              label="Online Personalization"
              onChange={(enabled) => {
                if (!enabled) {
                  void setOnlinePersonalizationEnabled(false);
                  return;
                }
                if (onlinePersonalizationConsentAccepted) {
                  void setOnlinePersonalizationEnabled(true);
                  return;
                }
                Alert.alert(
                  "Enable Online Personalization?",
                  "When online, MoneyMap uses Google Gemini to generate budget tips and personalized meal recommendations near campus, and Google Places to discover nearby eateries.\n\nData shared when online:\n• Aggregated financial summary (category names, spend ratios, remaining budget, currency) for Smart Tips.\n• Coarse eatery details (restaurant names, distance bands, price levels) for meal personalization.\n• Approximate search origin for Google Places eatery discovery. Precise device location requires separate permission.\n\nTransaction notes, full transaction histories, account identifiers, private financial records, and precise coordinates are NEVER transmitted to Gemini. You can disable this at any time.",
                  [
                    { text: "Not now", style: "cancel", onPress: () => { void declineOnlinePersonalizationConsent(); } },
                    { text: "I understand", onPress: () => { void acceptOnlinePersonalizationConsent(); } },
                  ],
                );
              }}
            />
          }
        />
        <SettingsRow emoji="🔔" label="Recurring bill reminders" onPress={() => tabNavigation?.navigate("Budgets", { screen: "Recurring" })} trailing={<Toggle enabled={remindersEnabled} label="Recurring bill reminders" onChange={(enabled) => void setRemindersEnabled(enabled)}/>}/>
        {remindersEnabled && (notificationPermissionDenied || notificationHint) ? (
          <Text style={{ color: theme.colors.amberText, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small, marginTop: theme.spacing.sm }}>
            {notificationHint ?? "Notification permission is off. Bill alerts stay in-app only until you allow notifications."}
          </Text>
        ) : null}
      </SettingsSection>
      <TextPromptModal
        busy={encryptingBackup}
        confirmLabel="Encrypt & Share"
        maxLength={128}
        message={`Enter a passphrase (${MIN_PASSPHRASE_LENGTH}+ characters). You will need this exact passphrase to restore the backup.`}
        onCancel={() => setEncryptModalVisible(false)}
        onConfirm={(passphrase) => void handleEncryptedBackupConfirm(passphrase)}
        placeholder="Backup passphrase"
        secureTextEntry
        title="Encrypt backup"
        visible={encryptModalVisible}
      />
    </ScreenContainer>);
}
