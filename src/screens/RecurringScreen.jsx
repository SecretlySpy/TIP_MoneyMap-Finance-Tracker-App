import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { BottomSheet } from "../components/BottomSheet";
import { PrimaryButton } from "../components/Buttons";
import { EmojiGrid } from "../components/EmojiGrid";
import { EmptyState } from "../components/EmptyState";
import { OptionChipRow } from "../components/OptionChipRow";
import { ScreenContainer } from "../components/ScreenContainer";
import { SectionCard } from "../components/SectionCard";
import { TextPromptModal } from "../components/TextPromptModal";
import {
  BUDGET_BILL_EMOJI_PRESETS,
  RECURRING_REMINDER_LEAD_DAYS,
  defaultDueDateISO,
  formatLocalDateISO,
  parseLocalDateToNoonEpoch,
} from "../domain/services/emoji";
import { buildRecurringBills, categoriesForType, nextReminderPreview } from "../domain/services/financeView";
import { detectRecurringCandidates } from "../domain/services/recurringDetection";
import { formatMinor, minorToWholePesos, parseWholePesosToMinor } from "../domain/services/money";
import { mapsFromState, useFinanceStore } from "../store/financeStore";
import { useUiStore } from "../store/uiStore";
import { useTheme } from "../theme/tokens";

export function RecurringScreen({ navigation }) {
  const theme = useTheme();
  const currencySymbol = useUiStore((state) => state.currencySymbol);
  const remindersEnabled = useUiStore((state) => state.remindersEnabled);
  const notificationPermissionDenied = useUiStore((state) => state.notificationPermissionDenied);
  const notificationHint = useUiStore((state) => state.notificationHint);
  const categories = useFinanceStore((state) => state.categories);
  const accounts = useFinanceStore((state) => state.accounts);
  const recurringRules = useFinanceStore((state) => state.recurringRules);
  const transactions = useFinanceStore((state) => state.transactions);
  const addRecurringBill = useFinanceStore((state) => state.addRecurringBill);
  const updateRecurringRule = useFinanceStore((state) => state.updateRecurringRule);
  const deleteRecurringById = useFinanceStore((state) => state.deleteRecurringById);
  const payRecurringBillNow = useFinanceStore((state) => state.payRecurringBillNow);
  const snoozeRecurringBill = useFinanceStore((state) => state.snoozeRecurringBill);

  const [busy, setBusy] = useState(false);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [step, setStep] = useState(null); // rename | editAmount | editDue

  // Form draft state for 09b Add Recurring Bill
  const [draftName, setDraftName] = useState("");
  const [draftEmoji, setDraftEmoji] = useState("🧾");
  const [draftAmountText, setDraftAmountText] = useState("");
  const [draftDueText, setDraftDueText] = useState(defaultDueDateISO(RECURRING_REMINDER_LEAD_DAYS));
  const [draftFrequency, setDraftFrequency] = useState("MONTHLY");
  const [draftCategory, setDraftCategory] = useState(null);
  const [draftLeadDays, setDraftLeadDays] = useState(RECURRING_REMINDER_LEAD_DAYS);
  const [draftAccountId, setDraftAccountId] = useState(null);

  const [activeBillId, setActiveBillId] = useState(null);
  const [dismissedKeys, setDismissedKeys] = useState([]);
  const [editingCandidateMinor, setEditingCandidateMinor] = useState(null);

  const { categoriesById, accountsById } = useMemo(
    () => mapsFromState({ accounts, categories }),
    [accounts, categories],
  );
  const bills = useMemo(
    () => buildRecurringBills(recurringRules, categoriesById, accountsById),
    [recurringRules, categoriesById, accountsById],
  );
  const candidates = useMemo(
    () => detectRecurringCandidates({ transactions, recurringRules, dismissedKeys }),
    [transactions, recurringRules, dismissedKeys]
  );
  const reminder = useMemo(() => nextReminderPreview(bills), [bills]);

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);
  const accountOptions = useMemo(
    () => activeAccounts.map((a) => ({ value: String(a.id), label: a.name })),
    [activeAccounts],
  );

  const expenseCategoryOptions = useMemo(
    () => categoriesForType(categories, "EXPENSE").map((c) => ({ value: c.name, label: c.name })),
    [categories],
  );

  const beginAdd = () => {
    setDraftName("");
    setDraftEmoji("🧾");
    setDraftAmountText("");
    setDraftDueText(defaultDueDateISO(RECURRING_REMINDER_LEAD_DAYS));
    setActiveBillId(null);
    setEditingCandidateMinor(null);
    setDraftFrequency("MONTHLY");
    setDraftCategory(expenseCategoryOptions[0]?.value ?? null);
    setDraftAccountId(activeAccounts[0]?.id ? String(activeAccounts[0].id) : null);
    setDraftLeadDays(RECURRING_REMINDER_LEAD_DAYS);
    setIsAddOpen(true);
  };

  const finishCreate = async () => {
    if (busy) return;
    const trimmedName = draftName.trim();
    if (!trimmedName) {
      Alert.alert("Name required", "Enter a name for this recurring bill.");
      return;
    }

    let amountMinor = 0;
    try {
      amountMinor = editingCandidateMinor != null && draftAmountText.trim() === String(minorToWholePesos(editingCandidateMinor))
        ? editingCandidateMinor
        : parseWholePesosToMinor(draftAmountText.trim());
      if (amountMinor <= 0) throw new Error("Enter a positive bill amount.");
    } catch (err) {
      Alert.alert("Invalid amount", err instanceof Error ? err.message : "Enter a valid amount.");
      return;
    }

    const dueIso = draftDueText.trim() || defaultDueDateISO(draftLeadDays);
    const expenseCategories = categoriesForType(categories, "EXPENSE");
    const preferred =
      expenseCategories.find((category) => category.name === "Bills") ?? expenseCategories[0];
    if (preferred === undefined) {
      Alert.alert("No categories", "Add an expense category before creating a recurring bill.");
      return;
    }

    setBusy(true);
    try {
      const dueEpochMillis = parseLocalDateToNoonEpoch(dueIso);
      await addRecurringBill({
        accountId: draftAccountId ? Number(draftAccountId) : undefined,
        amountMinor,
        categoryName: draftCategory ?? preferred.name,
        name: trimmedName,
        icon: draftEmoji,
        dueEpochMillis,
        frequency: draftFrequency,
        leadDays: draftLeadDays,
      });
      setIsAddOpen(false);
      setDraftName("");
      setDraftAmountText("");
    } catch (error) {
      Alert.alert("Add bill failed", error instanceof Error ? error.message : "Could not add bill.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCandidate = async (candidate) => {
    if (busy) return;
    setBusy(true);
    try {
      const expenseCategories = categoriesForType(categories, "EXPENSE");
      const preferred =
        expenseCategories.find((cat) => cat.id === candidate.categoryId) ||
        expenseCategories.find((cat) => cat.name === "Bills") ||
        expenseCategories[0];
      await addRecurringBill({
        accountId: candidate.accountId,
        amountMinor: candidate.latestAmountMinor,
        categoryName: preferred?.name || "Bills",
        name: candidate.merchant,
        icon: "🧾",
        dueEpochMillis: candidate.nextExpectedEpochMillis,
        frequency: candidate.frequency,
        leadDays: draftLeadDays,
      });
      setDismissedKeys((prev) => [...prev, candidate.key]);
      Alert.alert("Bill Confirmed", `“${candidate.merchant}” is now tracked as a recurring bill.`);
    } catch (err) {
      Alert.alert("Confirm failed", err instanceof Error ? err.message : "Could not track bill.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReminder = (candidate) => {
    Alert.alert(
      `Reminder for ${candidate.merchant}`,
      `MoneyMap reminds you ${draftLeadDays} days before due date.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Set 3-day reminder",
          onPress: () => {
            setDraftLeadDays(3);
            Alert.alert("Reminder Configured", "Local reminder set to 3 days prior.");
          },
        },
      ]
    );
  };

  const handleEditCandidate = (candidate) => {
    setDraftName(candidate.merchant);
    setDraftAmountText(String(minorToWholePesos(candidate.latestAmountMinor)));
    setEditingCandidateMinor(candidate.latestAmountMinor);
    setDraftFrequency(candidate.frequency);
    if (candidate.accountId) setDraftAccountId(String(candidate.accountId));
    setIsAddOpen(true);
  };

  const handleRename = async (value) => {
    if (activeBillId === null || busy) return;
    const name = value.trim();
    if (!name) {
      Alert.alert("Name required", "Enter a bill name.");
      return;
    }
    setBusy(true);
    try {
      await updateRecurringRule(activeBillId, { note: name });
      setStep(null);
      setActiveBillId(null);
    } catch (error) {
      Alert.alert("Rename failed", error instanceof Error ? error.message : "Could not rename.");
    } finally {
      setBusy(false);
    }
  };

  const handleEditAmount = async (value) => {
    if (activeBillId === null || busy) return;
    setBusy(true);
    try {
      const originalMinor = recurringRules.find((rule) => rule.id === activeBillId)?.amountMinor;
      const amountMinor = originalMinor != null && value.trim() === String(minorToWholePesos(originalMinor))
        ? originalMinor
        : parseWholePesosToMinor(value.trim());
      if (amountMinor <= 0) throw new Error("Enter a positive amount.");
      await updateRecurringRule(activeBillId, { amountMinor });
      setStep(null);
      setActiveBillId(null);
    } catch (error) {
      Alert.alert("Update failed", error instanceof Error ? error.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  };

  const handleEditDue = async (value) => {
    if (activeBillId === null || busy) return;
    setBusy(true);
    try {
      const dueEpochMillis = parseLocalDateToNoonEpoch(value);
      await updateRecurringRule(activeBillId, {
        nextRunEpochMillis: dueEpochMillis,
        anchorDay: new Date(dueEpochMillis).getDate(),
      });
      setStep(null);
      setActiveBillId(null);
    } catch (error) {
      Alert.alert("Update failed", error instanceof Error ? error.message : "Could not update due date.");
    } finally {
      setBusy(false);
    }
  };

  const openBillActions = (bill) => {
    const id = Number(bill.id);
    Alert.alert(bill.name, "Manage this recurring bill.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Edit",
        onPress: () => {
          Alert.alert(bill.name, "What do you want to change?", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Rename",
              onPress: () => {
                setActiveBillId(id);
                setDraftName(bill.name);
                setStep("rename");
              },
            },
            {
              text: "More…",
              onPress: () => {
                Alert.alert(bill.name, "Edit details", [
                  {
                    text: bill.isActive ? "Pause" : "Resume",
                    onPress: () => {
                      void updateRecurringRule(id, { isActive: !bill.isActive }).catch((error) => {
                        Alert.alert("Update failed", error instanceof Error ? error.message : "Could not update.");
                      });
                    },
                  },
                  {
                    text: "Amount",
                    onPress: () => {
                      setActiveBillId(id);
                      setStep("editAmount");
                    },
                  },
                  {
                    text: "Due date",
                    onPress: () => {
                      setActiveBillId(id);
                      setStep("editDue");
                    },
                  },
                ]);
              },
            },
          ]);
        },
      },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          Alert.alert("Delete bill?", `Remove “${bill.name}”? This cannot be undone.`, [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: () => {
                void deleteRecurringById(id).catch((error) => {
                  Alert.alert(
                    "Delete failed",
                    error instanceof Error ? error.message : "Could not delete.",
                  );
                });
              },
            },
          ]);
        },
      },
    ]);
  };

  const activeRule = recurringRules.find((r) => r.id === activeBillId);

  return (
    <ScreenContainer contentContainerStyle={{ gap: theme.spacing.xl }} testID="recurring-screen">
      <View style={{ alignItems: "center", flexDirection: "row", gap: theme.spacing.lg }}>
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={theme.spacing.md}
          onPress={() => navigation.goBack()}
        >
          <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.lockTitle }}>
            ←
          </Text>
        </Pressable>
        <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.subScreenTitle }}>
          Recurring & Reminders
        </Text>
      </View>

      {!remindersEnabled ? (
        <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.label }}>
          Bill reminders are off. Enable them in Settings to schedule local notifications.
        </Text>
      ) : notificationPermissionDenied || notificationHint ? (
        <Text style={{ color: theme.colors.amberText, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.label }}>
          {notificationHint
            ?? "Notification permission denied. Upcoming bills still show in the app."}
        </Text>
      ) : (
        <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small }}>
          Reminders fire {RECURRING_REMINDER_LEAD_DAYS} days before each bill’s due date.
        </Text>
      )}

      {reminder !== null && remindersEnabled ? (
        <View
          accessible
          accessibilityRole="summary"
          style={{
            alignItems: "center",
            backgroundColor: theme.colors.amberBg,
            borderRadius: theme.radii.row,
            flexDirection: "row",
            gap: theme.spacing.md,
            minHeight: theme.sizes.reminderPreview,
            paddingHorizontal: theme.spacing.xl,
            paddingVertical: theme.spacing.lg,
          }}
        >
          <Text style={{ fontFamily: theme.fonts.regular, fontSize: theme.typeScale.subScreenTitle }}>🔔</Text>
          <View style={{ flex: 1, gap: theme.spacing.xxs }}>
            <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.body }}>
              {reminder.title}
            </Text>
            <Text style={{ color: theme.colors.amberText, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small }}>
              Set aside {formatMinor(reminder.detailAmountMinor, { currencySymbol, showCents: false })} by{" "}
              {reminder.dueLabel}
            </Text>
          </View>
        </View>
      ) : null}

      {candidates.length > 0 ? (
        <View style={{ gap: theme.spacing.sm }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.body }}>
              Detected Subscriptions ({candidates.length})
            </Text>
            <Text style={{ color: theme.colors.sub, fontSize: theme.typeScale.tiny }}>
              Local review queue
            </Text>
          </View>
          {candidates.map((c) => (
            <View
              key={c.key}
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outline,
                borderRadius: theme.radii.card,
                borderWidth: 1,
                gap: theme.spacing.sm,
                padding: theme.spacing.md,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.body }}>
                    {c.merchant}
                  </Text>
                  <Text style={{ color: theme.colors.sub, fontSize: theme.typeScale.small }}>
                    {`Likely recurring (seen ${c.occurrenceCount} times). Confidence: high.`}
                  </Text>
                </View>
                <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.body }}>
                  {formatMinor(c.latestAmountMinor, { currencySymbol })}
                </Text>
              </View>

              {/* Frame 299:2791 Invariant Notice */}
              <View style={{ backgroundColor: theme.colors.bg, borderRadius: theme.radii.chip, gap: 2, padding: theme.spacing.xs }}>
                <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.tiny }}>
                  Confirm • Dismiss • Edit • Reminder
                </Text>
                <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.tiny }}>
                  Never auto-mutates ledger.
                </Text>
              </View>

              {c.hasPriceChange ? (
                <View style={{ backgroundColor: theme.colors.tint, borderRadius: theme.radii.chip, padding: theme.spacing.xs }}>
                  <Text style={{ color: theme.colors.primary, fontSize: theme.typeScale.tiny, fontFamily: theme.fonts.bold }}>
                    ⚠️ Price changed: recently {formatMinor(c.latestAmountMinor, { currencySymbol })} vs usual {formatMinor(c.usualAmountMinor, { currencySymbol })}
                  </Text>
                </View>
              ) : null}

              {/* Actions: Confirm • Dismiss • Edit • Reminder */}
              <View style={{ alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm, justifyContent: "flex-end" }}>
                <Pressable
                  accessibilityLabel="Reminder"
                  accessibilityRole="button"
                  onPress={() => handleToggleReminder(c)}
                  style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
                >
                  <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
                    Reminder
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Edit"
                  accessibilityRole="button"
                  onPress={() => handleEditCandidate(c)}
                  style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
                >
                  <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
                    Edit
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Dismiss"
                  accessibilityRole="button"
                  onPress={() => setDismissedKeys((prev) => [...prev, c.key])}
                  style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
                >
                  <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
                    Dismiss
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Confirm"
                  accessibilityRole="button"
                  onPress={() => void handleConfirmCandidate(c)}
                  style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
                >
                  <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.small }}>
                    Confirm
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Track as Bill"
                  accessibilityRole="button"
                  onPress={() => handleEditCandidate(c)}
                  style={{
                    backgroundColor: theme.colors.tint,
                    borderColor: theme.colors.primary,
                    borderRadius: theme.radii.chip,
                    borderWidth: 1,
                    justifyContent: "center",
                    minHeight: 44,
                    paddingHorizontal: theme.spacing.md,
                  }}
                >
                  <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.small }}>
                    Track as Bill
                  </Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.label }}>
        Upcoming Bills
      </Text>

      {bills.length === 0 ? (
        <EmptyState
          actionLabel="+ Add recurring bill"
          emoji="🔔"
          message="Name, icon, amount, and due date. Each bill uses its own lead time for reminders. Long-press a card to edit or delete."
          onAction={beginAdd}
          title="No recurring bills yet"
        />
      ) : (
        bills.map((bill) => (
          <SectionCard key={bill.id} padding={theme.spacing.lg} style={{ gap: theme.spacing.md, minHeight: theme.sizes.billCard }}>
            <Pressable
              accessibilityHint="Long press to rename, edit amount or due date, or delete"
              accessibilityLabel={bill.name}
              accessibilityRole="button"
              delayLongPress={350}
              onLongPress={() => openBillActions(bill)}
            >
              <View style={{ alignItems: "center", flexDirection: "row", gap: theme.spacing.md }}>
                <View
                  style={{
                    alignItems: "center",
                    backgroundColor: theme.colors.avatarBg,
                    borderRadius: theme.radii.round,
                    height: theme.sizes.avatar,
                    justifyContent: "center",
                    width: theme.sizes.avatar,
                  }}
                >
                  <Text style={{ fontFamily: theme.fonts.regular, fontSize: theme.typeScale.emptyTitle }}>
                    {bill.emoji}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: theme.spacing.xxs }}>
                  <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.listName }}>
                    {bill.name}
                  </Text>
                  <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small }}>
                    {bill.frequencyLabel} · Due {bill.due}{bill.accountName ? ` · ${bill.accountName}` : ""}
                  </Text>
                </View>
                <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.listName }}>
                  {formatMinor(bill.amountMinor, { currencySymbol, showCents: false })}
                </Text>
              </View>
            </Pressable>
            <View
              style={{
                alignItems: "center",
                flexDirection: "row",
                flexWrap: "wrap",
                gap: theme.spacing.sm,
                justifyContent: "space-between",
              }}
            >
              <View
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: theme.colors.tint,
                  borderRadius: theme.radii.chip,
                  flexDirection: "row",
                  gap: theme.spacing.compact,
                  paddingHorizontal: theme.spacing.md,
                  paddingVertical: theme.spacing.sm,
                }}
              >
                <Text style={{ fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small }}>
                  {bill.reminderEnabled ? "🔔" : "🔕"}
                </Text>
                <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
                  {bill.reminderEnabled
                    ? (bill.leadDays === 0 ? "Remind on the due date" : `Remind ${bill.leadDays} day${bill.leadDays === 1 ? "" : "s"} before`)
                    : "Reminders off"}
                </Text>
              </View>

              {bill.isActive ? (
                <View style={{ alignItems: "center", flexDirection: "row", gap: theme.spacing.sm }}>
                  <Pressable
                    accessibilityLabel={`Snooze ${bill.name} 3 days`}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                      if (typeof snoozeRecurringBill !== "function") return;
                      setBusy(true);
                      void snoozeRecurringBill(Number(bill.id), 3)
                        .then(() => {
                          if (isMountedRef.current) {
                            Alert.alert("Snoozed", `${bill.name} moved forward by 3 days.`);
                          }
                        })
                        .catch((error) => {
                          if (isMountedRef.current) {
                            Alert.alert("Snooze failed", error instanceof Error ? error.message : "Could not snooze bill.");
                          }
                        })
                        .finally(() => {
                          if (isMountedRef.current) setBusy(false);
                        });
                    }}
                    style={{
                      borderColor: theme.colors.outline,
                      borderRadius: theme.radii.chip,
                      borderWidth: 1,
                      justifyContent: "center",
                      minHeight: 44,
                      paddingHorizontal: theme.spacing.md,
                    }}
                  >
                    <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
                      Snooze 3d
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel={`Mark ${bill.name} paid now`}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                      if (typeof payRecurringBillNow !== "function") return;
                      setBusy(true);
                      void payRecurringBillNow(Number(bill.id))
                        .then(() => {
                          if (isMountedRef.current) {
                            Alert.alert("Bill Paid", `Recorded ${bill.name} and advanced its next due date.`);
                          }
                        })
                        .catch((error) => {
                          if (isMountedRef.current) {
                            Alert.alert("Payment failed", error instanceof Error ? error.message : "Could not record payment.");
                          }
                        })
                        .finally(() => {
                          if (isMountedRef.current) setBusy(false);
                        });
                    }}
                    style={{
                      backgroundColor: theme.colors.tint,
                      borderColor: theme.colors.primary,
                      borderRadius: theme.radii.chip,
                      borderWidth: 1,
                      justifyContent: "center",
                      minHeight: 44,
                      paddingHorizontal: theme.spacing.md,
                    }}
                  >
                    <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.small }}>
                      Mark paid
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </SectionCard>
        ))
      )}

      {bills.length > 0 ? (
        <>
          <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.tiny }}>
            Tip: press and hold a bill card to edit or delete.
          </Text>
          <PrimaryButton disabled={busy} onPress={beginAdd}>
            {busy ? "Saving…" : "+ Add recurring bill"}
          </PrimaryButton>
        </>
      ) : null}

      {/* Figma 09b Add Recurring Bill Bottom Sheet */}
      <BottomSheet
        onClose={() => setIsAddOpen(false)}
        title="Add recurring bill"
        visible={isAddOpen}
      >
        <View style={{ gap: theme.spacing.md }}>
          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Bill name
            </Text>
            <TextInput
              accessibilityLabel="Bill name"
              onChangeText={setDraftName}
              placeholder="Internet plan"
              placeholderTextColor={theme.colors.sub}
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outline,
                borderRadius: theme.radii.card,
                borderWidth: 1,
                color: theme.colors.text,
                fontFamily: theme.fonts.regular,
                fontSize: theme.typeScale.body,
                minHeight: 48,
                paddingHorizontal: theme.spacing.lg,
              }}
              value={draftName}
            />
          </View>

          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Amount ({currencySymbol})
            </Text>
            <TextInput
              accessibilityLabel="Bill amount"
              keyboardType="number-pad"
              onChangeText={setDraftAmountText}
              placeholder="999"
              placeholderTextColor={theme.colors.sub}
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outline,
                borderRadius: theme.radii.card,
                borderWidth: 1,
                color: theme.colors.text,
                fontFamily: theme.fonts.regular,
                fontSize: theme.typeScale.body,
                minHeight: 48,
                paddingHorizontal: theme.spacing.lg,
              }}
              value={draftAmountText}
            />
          </View>

          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Due date (YYYY-MM-DD)
            </Text>
            <TextInput
              accessibilityLabel="Due date"
              maxLength={10}
              onChangeText={setDraftDueText}
              placeholder={defaultDueDateISO(draftLeadDays)}
              placeholderTextColor={theme.colors.sub}
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outline,
                borderRadius: theme.radii.card,
                borderWidth: 1,
                color: theme.colors.text,
                fontFamily: theme.fonts.regular,
                fontSize: theme.typeScale.body,
                minHeight: 48,
                paddingHorizontal: theme.spacing.lg,
              }}
              value={draftDueText}
            />
          </View>

          <OptionChipRow
            accessibilityLabel="Repeat frequency"
            label="Repeats"
            onChange={setDraftFrequency}
            options={[
              { value: "DAILY", label: "Daily" },
              { value: "WEEKLY", label: "Weekly" },
              { value: "MONTHLY", label: "Monthly" },
            ]}
            value={draftFrequency}
          />

          {expenseCategoryOptions.length > 0 ? (
            <OptionChipRow
              accessibilityLabel="Bill category"
              label="Category"
              onChange={setDraftCategory}
              options={expenseCategoryOptions}
              value={draftCategory ?? expenseCategoryOptions[0].value}
            />
          ) : null}

          {accountOptions.length > 0 ? (
            <OptionChipRow
              accessibilityLabel="Bill account"
              label="Account"
              onChange={setDraftAccountId}
              options={accountOptions}
              value={draftAccountId ?? accountOptions[0].value}
            />
          ) : null}

          <OptionChipRow
            accessibilityLabel="Reminder lead time"
            label="Remind me"
            onChange={(value) => setDraftLeadDays(Number(value))}
            options={[
              { value: "0", label: "On the day" },
              { value: "1", label: "1 day" },
              { value: "3", label: "3 days" },
              { value: "7", label: "7 days" },
              { value: "14", label: "14 days" },
            ]}
            value={String(draftLeadDays)}
          />

          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Choose icon
            </Text>
            <EmojiGrid onChange={setDraftEmoji} value={draftEmoji} />
          </View>

          <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.md }}>
            <PrimaryButton disabled={busy} onPress={() => void finishCreate()}>
              {busy ? "Saving…" : "Save bill"}
            </PrimaryButton>
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsAddOpen(false)}
              style={{ alignItems: "center", justifyContent: "center", minHeight: 44 }}
            >
              <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.body }}>
                Cancel
              </Text>
            </Pressable>
          </View>
        </View>
      </BottomSheet>

      {/* Edit modals for existing bills */}
      <TextPromptModal
        confirmLabel="Rename"
        initialValue={draftName}
        onCancel={() => {
          setStep(null);
          setActiveBillId(null);
        }}
        onConfirm={(value) => void handleRename(value)}
        placeholder="Bill name"
        title="Rename bill"
        visible={step === "rename"}
      />
      <TextPromptModal
        confirmLabel="Save"
        initialValue={activeRule ? String(minorToWholePesos(activeRule.amountMinor)) : "1000"}
        keyboardType="number-pad"
        onCancel={() => {
          setStep(null);
          setActiveBillId(null);
        }}
        onConfirm={(value) => void handleEditAmount(value)}
        placeholder="1000"
        title="Edit amount"
        visible={step === "editAmount"}
      />
      <TextPromptModal
        confirmLabel="Save"
        initialValue={
          activeRule
            ? formatLocalDateISO(activeRule.nextRunEpochMillis)
            : defaultDueDateISO(RECURRING_REMINDER_LEAD_DAYS)
        }
        message={`Due date (YYYY-MM-DD). Reminder stays ${activeRule?.reminderLeadDays ?? RECURRING_REMINDER_LEAD_DAYS} day${(activeRule?.reminderLeadDays ?? RECURRING_REMINDER_LEAD_DAYS) === 1 ? "" : "s"} before.`}
        onCancel={() => {
          setStep(null);
          setActiveBillId(null);
        }}
        onConfirm={(value) => void handleEditDue(value)}
        placeholder="2026-09-01"
        title="Edit due date"
        visible={step === "editDue"}
      />
    </ScreenContainer>
  );
}
