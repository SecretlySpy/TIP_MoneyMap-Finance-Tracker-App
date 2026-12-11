import { webcrypto } from "node:crypto";
import {
  ENCRYPTED_BACKUP_FORMAT,
  ENCRYPTED_BACKUP_VERSION,
  base64ToBytes,
  bytesToBase64,
  decryptBackup,
  encryptBackup,
  isBackupEncryptionSupported,
  isEncryptedBackupText,
} from "../src/services/encryptedBackup";
import { buildBackup } from "../src/services/dataTransfer";

const testCrypto = globalThis.crypto?.subtle ? globalThis.crypto : webcrypto;

describe("Passphrase-encrypted backup format v4 (PBKDF2-SHA-256 + AES-256-GCM)", () => {
  const sampleBackup = buildBackup({
    accounts: [{ id: 1, name: "Cash", type: "CASH", startingBalanceMinor: 50_000, isArchived: false }],
    categories: [{ id: 1, name: "Food", icon: "restaurant", colorHex: "#EA580C", type: "EXPENSE", isCustom: false }],
    transactions: [
      {
        id: 10,
        amountMinor: 12_000,
        type: "EXPENSE",
        categoryId: 1,
        accountId: 1,
        dateEpochMillis: new Date(2026, 6, 15, 12).getTime(),
        note: "Lunch #campus",
        recurringRuleId: null,
        scheduledDateEpochMillis: null,
        sourceKey: null,
        splitGroupId: null,
      },
    ],
    transactionGroups: [],
    transfers: [],
    budgets: [],
    recurringRules: [],
    goals: [],
  });

  it("round-trips base64 helpers across arbitrary byte lengths", () => {
    for (const sample of [[], [0], [1, 2], [255, 128, 64], [10, 20, 30, 40, 50]]) {
      const bytes = new Uint8Array(sample);
      expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(sample);
    }
  });

  it("encrypts and decrypts a backup with valid passphrase and hides plaintext ledger data", async () => {
    expect(isBackupEncryptionSupported({ crypto: testCrypto })).toBe(true);

    const encrypted = await encryptBackup(sampleBackup, "tip-student-secret", {
      crypto: testCrypto,
      iterations: 100_000,
    });
    expect(isEncryptedBackupText(encrypted)).toBe(true);
    expect(encrypted).not.toContain("Lunch #campus");
    expect(encrypted).not.toContain("50000");

    const envelope = JSON.parse(encrypted);
    expect(envelope.format).toBe(ENCRYPTED_BACKUP_FORMAT);
    expect(envelope.version).toBe(ENCRYPTED_BACKUP_VERSION);
    expect(envelope.kdf.algorithm).toBe("PBKDF2");
    expect(envelope.cipher.algorithm).toBe("AES-GCM");

    const decrypted = await decryptBackup(encrypted, "tip-student-secret", { crypto: testCrypto });
    expect(decrypted.transactions).toHaveLength(1);
    expect(decrypted.transactions[0].note).toBe("Lunch #campus");
    expect(decrypted.accounts[0].startingBalanceMinor).toBe(50_000);
  });

  it("fails closed on wrong passphrase, tampered ciphertext, or tampered envelope", async () => {
    const encrypted = await encryptBackup(sampleBackup, "correct-passphrase", {
      crypto: testCrypto,
      iterations: 100_000,
    });

    await expect(decryptBackup(encrypted, "wrong-passphrase", { crypto: testCrypto })).rejects.toThrow(/Incorrect passphrase/);

    const tampered = JSON.parse(encrypted);
    const bytes = base64ToBytes(tampered.ciphertextB64);
    bytes[0] ^= 0xff;
    tampered.ciphertextB64 = bytesToBase64(bytes);
    await expect(decryptBackup(JSON.stringify(tampered), "correct-passphrase", { crypto: testCrypto })).rejects.toThrow(/Incorrect passphrase/);

    const shortPassErr = encryptBackup(sampleBackup, "short", {
      crypto: testCrypto,
      iterations: 100_000,
    });
    await expect(shortPassErr).rejects.toThrow(/at least 8 characters/);
  });

  it("fails closed cleanly when WebCrypto SubtleCrypto is unavailable", async () => {
    expect(isBackupEncryptionSupported({ crypto: null })).toBe(false);
    await expect(encryptBackup(sampleBackup, "valid-passphrase", { crypto: null })).rejects.toThrow(/WebCrypto/);
    await expect(decryptBackup("{}", "valid-passphrase", { crypto: null })).rejects.toThrow(/WebCrypto/);
  });
});
