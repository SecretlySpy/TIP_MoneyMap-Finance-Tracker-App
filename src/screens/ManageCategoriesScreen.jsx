import { useMemo, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { BottomSheet } from "../components/BottomSheet";
import { PrimaryButton } from "../components/Buttons";
import { Chip } from "../components/Chip";
import { ScreenContainer } from "../components/ScreenContainer";
import { SectionCard } from "../components/SectionCard";
import { TextPromptModal } from "../components/TextPromptModal";
import { resolveDisplayEmoji } from "../domain/services/emoji";
import { useFinanceStore } from "../store/financeStore";
import { useTheme } from "../theme/tokens";

const MATCH_TYPE_OPTIONS = [
  { value: "CONTAINS", label: "Contains" },
  { value: "STARTS_WITH", label: "Starts with" },
  { value: "EXACT", label: "Exact" },
];

export function ManageCategoriesScreen({ navigation }) {
  const theme = useTheme();
  const categories = useFinanceStore((state) => state.categories);
  const categoryRules = useFinanceStore((state) => state.categoryRules) ?? [];
  const addCategory = useFinanceStore((state) => state.addCategory);
  const renameCategory = useFinanceStore((state) => state.renameCategory);
  const deleteCategory = useFinanceStore((state) => state.deleteCategory);
  const addCategoryRule = useFinanceStore((state) => state.addCategoryRule);
  const deleteCategoryRule = useFinanceStore((state) => state.deleteCategoryRule);
  const previewCategoryRules = useFinanceStore((state) => state.previewCategoryRules);
  const applyCategoryRules = useFinanceStore((state) => state.applyCategoryRules);

  const [promptType, setPromptType] = useState(null);
  const [renameId, setRenameId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ruleSheetVisible, setRuleSheetVisible] = useState(false);
  const [draftRulePattern, setDraftRulePattern] = useState("");
  const [draftRuleMatchType, setDraftRuleMatchType] = useState("CONTAINS");
  const [draftRuleCategoryId, setDraftRuleCategoryId] = useState(null);

  const expense = useMemo(
    () => categories.filter((category) => category.type === "EXPENSE"),
    [categories],
  );
  const income = useMemo(
    () => categories.filter((category) => category.type === "INCOME"),
    [categories],
  );

  const handleAdd = async (name) => {
    if (promptType === null) return;
    if (name.trim().length === 0) {
      Alert.alert("Name required", "Enter a category name.");
      return;
    }
    setBusy(true);
    try {
      await addCategory({ name, type: promptType });
      setPromptType(null);
    } catch (error) {
      Alert.alert("Could not add category", error instanceof Error ? error.message : "Unknown error");
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (name) => {
    if (renameId === null) return;
    setBusy(true);
    try {
      await renameCategory(renameId, name);
      setRenameId(null);
    } catch (error) {
      Alert.alert("Rename failed", error instanceof Error ? error.message : "Unknown error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = (category) => {
    Alert.alert(category.name, "Delete this category? Blocked if used by transactions, budgets, or bills.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deleteCategory(category.id).catch((error) => {
            Alert.alert("Cannot delete", error instanceof Error ? error.message : "Unknown error");
          });
        },
      },
    ]);
  };

  const renderGroup = (title, items) => (
    <View style={{ gap: theme.spacing.sm }}>
      <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.small }}>
        {title}
      </Text>
      <SectionCard padding={theme.spacing.lg} style={{ gap: theme.spacing.md }}>
        {items.length === 0 ? (
          <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.body }}>
            No {title.toLowerCase()} categories yet. Add one below.
          </Text>
        ) : (
          items.map((category) => (
            <View
              key={`${category.type}-${category.id}`}
              style={{
                alignItems: "center",
                flexDirection: "row",
                gap: theme.spacing.md,
                minHeight: 44,
              }}
            >
              <Text style={{ fontSize: theme.typeScale.emptyTitle }}>
                {resolveDisplayEmoji({ icon: category.icon, name: category.name })}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.body }}>
                  {category.name}
                </Text>
                <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small }}>
                  {category.isCustom ? "Custom" : "Default"}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                hitSlop={theme.spacing.sm}
                onPress={() => setRenameId(category.id)}
                style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
              >
                <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.label }}>
                  Rename
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                hitSlop={theme.spacing.sm}
                onPress={() => handleDelete(category)}
                style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
              >
                <Text style={{ color: theme.colors.expense, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.label }}>
                  Delete
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </SectionCard>
    </View>
  );

  return (
    <ScreenContainer contentContainerStyle={{ gap: theme.spacing.xl }} testID="manage-categories-screen">
      <View style={{ alignItems: "center", flexDirection: "row", gap: theme.spacing.lg }}>
        <Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Text style={{ color: theme.colors.text, fontSize: theme.typeScale.lockTitle }}>←</Text>
        </Pressable>
        <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.subScreenTitle }}>
          Manage categories
        </Text>
      </View>
      {renderGroup("EXPENSE", expense)}
      {renderGroup("INCOME", income)}
      <PrimaryButton disabled={busy} onPress={() => setPromptType("EXPENSE")}>
        + Add expense category
      </PrimaryButton>
      <PrimaryButton disabled={busy} onPress={() => setPromptType("INCOME")}>
        + Add income category
      </PrimaryButton>

      <View style={{ gap: theme.spacing.sm }}>
        <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.small }}>
            AUTO-CATEGORIZATION RULES
          </Text>
          <Pressable
            accessibilityLabel="Add keyword rule"
            accessibilityRole="button"
            hitSlop={theme.spacing.sm}
            onPress={() => {
              setDraftRulePattern("");
              setDraftRuleMatchType("CONTAINS");
              setDraftRuleCategoryId(expense[0]?.id ?? categories[0]?.id ?? null);
              setRuleSheetVisible(true);
            }}
            style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
          >
            <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.label }}>
              + Add rule
            </Text>
          </Pressable>
        </View>
        <SectionCard padding={theme.spacing.lg} style={{ gap: theme.spacing.md }}>
          {categoryRules.length === 0 ? (
            <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.small }}>
              Match keywords in notes (for example, &quot;jollibee&quot; → Food). Rules never change existing transactions without your confirmation.
            </Text>
          ) : (
            <>
              {categoryRules.map((rule) => {
                const resolvedCategory = categories.find((c) => c.id === rule.categoryId);
                const categoryLabel = resolvedCategory?.name ?? rule.categoryName;
                const matchLabel = MATCH_TYPE_OPTIONS.find((opt) => opt.value === rule.matchType)?.label ?? "Contains";
                return (
                  <View
                    key={rule.id}
                    style={{
                      alignItems: "center",
                      borderBottomColor: theme.colors.outline,
                      borderBottomWidth: theme.spacing.hairline,
                      flexDirection: "row",
                      gap: theme.spacing.md,
                      minHeight: 44,
                      paddingBottom: theme.spacing.sm,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.body }}>
                        {`"${rule.pattern}" → ${categoryLabel}`}
                      </Text>
                      <Text style={{ color: theme.colors.sub, fontFamily: theme.fonts.regular, fontSize: theme.typeScale.tiny }}>
                        {matchLabel}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={`Delete rule ${rule.pattern}`}
                      accessibilityRole="button"
                      hitSlop={theme.spacing.sm}
                      onPress={() => {
                        if (typeof deleteCategoryRule === "function") {
                          void deleteCategoryRule(rule.id).catch((error) => {
                            Alert.alert("Could not delete rule", error instanceof Error ? error.message : "Unknown error");
                          });
                        }
                      }}
                      style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: theme.spacing.sm }}
                    >
                      <Text style={{ color: theme.colors.expense, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.label }}>
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
              <Pressable
                accessibilityLabel="Preview and apply category rules"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  const proposals = typeof previewCategoryRules === "function" ? previewCategoryRules() : [];
                  if (proposals.length === 0) {
                    Alert.alert("No updates needed", "No uncategorized or mismatched transactions matched your rules.");
                    return;
                  }
                  const sample = proposals
                    .slice(0, 3)
                    .map((p) => `• "${p.note || "Note"}" → ${p.proposedCategoryName}`)
                    .join("\n");
                  const extra = proposals.length > 3 ? `\n…and ${proposals.length - 3} more` : "";
                  Alert.alert(
                    `Recategorize ${proposals.length} transaction${proposals.length === 1 ? "" : "s"}?`,
                    `${sample}${extra}`,
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Apply",
                        onPress: () => {
                          if (typeof applyCategoryRules !== "function") return;
                          setBusy(true);
                          void applyCategoryRules()
                            .then(({ updatedCount }) => {
                              Alert.alert("Rules Applied", `Updated ${updatedCount} transaction${updatedCount === 1 ? "" : "s"}.`);
                            })
                            .catch((error) => {
                              Alert.alert("Apply failed", error instanceof Error ? error.message : "Could not apply rules.");
                            })
                            .finally(() => setBusy(false));
                        },
                      },
                    ],
                  );
                }}
                style={{
                  alignItems: "center",
                  backgroundColor: theme.colors.tint,
                  borderColor: theme.colors.primary,
                  borderRadius: theme.radii.button,
                  borderWidth: 1,
                  justifyContent: "center",
                  minHeight: 44,
                  paddingHorizontal: theme.spacing.md,
                }}
              >
                <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold, fontSize: theme.typeScale.label }}>
                  Preview &amp; Apply Rules
                </Text>
              </Pressable>
            </>
          )}
        </SectionCard>
      </View>

      <BottomSheet
        onClose={() => setRuleSheetVisible(false)}
        title="New category rule"
        visible={ruleSheetVisible}
      >
        <View style={{ gap: theme.spacing.md }}>
          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Note keyword
            </Text>
            <TextInput
              accessibilityLabel="Rule keyword"
              onChangeText={setDraftRulePattern}
              placeholder="e.g. jollibee, grab, jeep"
              placeholderTextColor={theme.colors.sub}
              style={{
                backgroundColor: theme.colors.bg,
                borderColor: theme.colors.outline,
                borderRadius: theme.radii.row,
                borderWidth: 1,
                color: theme.colors.text,
                fontFamily: theme.fonts.regular,
                fontSize: theme.typeScale.body,
                height: 48,
                paddingHorizontal: theme.spacing.md,
              }}
              value={draftRulePattern}
            />
          </View>
          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Match mode
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }}>
              {MATCH_TYPE_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  onPress={() => setDraftRuleMatchType(option.value)}
                  selected={draftRuleMatchType === option.value}
                  style={{ minHeight: 44 }}
                >
                  {option.label}
                </Chip>
              ))}
            </View>
          </View>
          <View style={{ gap: theme.spacing.xs }}>
            <Text style={{ color: theme.colors.text, fontFamily: theme.fonts.medium, fontSize: theme.typeScale.small }}>
              Assign category
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }}>
              {categories.map((cat) => {
                const hasDuplicateName = categories.some(
                  (other) => other.id !== cat.id && other.name.toLowerCase() === cat.name.toLowerCase(),
                );
                const chipLabel = hasDuplicateName
                  ? `${cat.name} (${cat.type === "INCOME" ? "Income" : "Expense"})`
                  : cat.name;
                return (
                  <Chip
                    key={cat.id}
                    onPress={() => setDraftRuleCategoryId(cat.id)}
                    selected={draftRuleCategoryId === cat.id}
                    style={{ minHeight: 44 }}
                  >
                    {chipLabel}
                  </Chip>
                );
              })}
            </View>
          </View>
          <PrimaryButton
            disabled={busy}
            onPress={() => {
              if (!draftRulePattern.trim() || !draftRuleCategoryId || typeof addCategoryRule !== "function") {
                Alert.alert("Missing details", "Enter a keyword and pick a category.");
                return;
              }
              setBusy(true);
              void addCategoryRule({
                pattern: draftRulePattern.trim(),
                categoryId: draftRuleCategoryId,
                matchType: draftRuleMatchType,
              })
                .then(() => {
                  setRuleSheetVisible(false);
                  setDraftRulePattern("");
                })
                .catch((error) => {
                  Alert.alert("Could not save rule", error instanceof Error ? error.message : "Unknown error");
                })
                .finally(() => setBusy(false));
            }}
          >
            Save rule
          </PrimaryButton>
        </View>
      </BottomSheet>
      <TextPromptModal
        confirmLabel="Add"
        message="Custom categories stay on this device only."
        onCancel={() => setPromptType(null)}
        onConfirm={(value) => void handleAdd(value)}
        placeholder="Category name"
        title={promptType === "INCOME" ? "New income category" : "New expense category"}
        visible={promptType !== null}
      />
      <TextPromptModal
        confirmLabel="Rename"
        initialValue={categories.find((c) => c.id === renameId)?.name ?? ""}
        message="Used as the label on budgets, history, and entry."
        onCancel={() => setRenameId(null)}
        onConfirm={(value) => void handleRename(value)}
        placeholder="Category name"
        title="Rename category"
        visible={renameId !== null}
      />
    </ScreenContainer>
  );
}
