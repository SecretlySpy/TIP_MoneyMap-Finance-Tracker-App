/**
 * Passphrase-Encrypted Backup Service (Format v4).
 * Uses standard WebCrypto PBKDF2-HMAC-SHA256 (210,000 iterations) + AES-256-GCM
 * with authenticated associated data (AAD). Never falls back to plaintext or
 * homegrown cryptography when WebCrypto SubtleCrypto is unavailable.
 */

import { parseBackup, serializeBackup } from "./dataTransfer";

export const ENCRYPTED_BACKUP_FORMAT = "moneymap-encrypted-backup";
export const ENCRYPTED_BACKUP_VERSION = 4;
export const PBKDF2_ITERATIONS = 210_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 1_000_000;
export const MIN_PASSPHRASE_LENGTH = 8;

const SALT_BYTES = 16;
const IV_BYTES = 12;
const AAD_TEXT = `${ENCRYPTED_BACKUP_FORMAT}:v${ENCRYPTED_BACKUP_VERSION}`;
const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodeUtf8(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

function decodeUtf8(bytes) {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return decodeURIComponent(escape(binary));
}

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i];
    const hasB = i + 1 < arr.length;
    const hasC = i + 2 < arr.length;
    const b = hasB ? arr[i + 1] : 0;
    const c = hasC ? arr[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += BASE64_CHARS[(triple >> 18) & 63];
    out += BASE64_CHARS[(triple >> 12) & 63];
    out += hasB ? BASE64_CHARS[(triple >> 6) & 63] : "=";
    out += hasC ? BASE64_CHARS[triple & 63] : "=";
  }
  return out;
}

export function base64ToBytes(b64) {
  if (typeof b64 !== "string" || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) {
    throw new Error("Encrypted backup contains malformed base64 data.");
  }
  if (b64.length === 0) {
    return new Uint8Array(0);
  }
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  const outLength = (b64.length / 4) * 3 - padding;
  const out = new Uint8Array(outLength);
  let outIdx = 0;
  for (let i = 0; i < b64.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(b64[i]);
    const c1 = BASE64_CHARS.indexOf(b64[i + 1]);
    const c2 = b64[i + 2] === "=" ? 0 : BASE64_CHARS.indexOf(b64[i + 2]);
    const c3 = b64[i + 3] === "=" ? 0 : BASE64_CHARS.indexOf(b64[i + 3]);
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLength) out[outIdx++] = (triple >> 16) & 255;
    if (outIdx < outLength) out[outIdx++] = (triple >> 8) & 255;
    if (outIdx < outLength) out[outIdx++] = triple & 255;
  }
  return out;
}

function resolveSubtle(options = {}) {
  const cryptoObj = options.crypto !== undefined ? options.crypto : globalThis.crypto;
  const subtle = cryptoObj?.subtle;
  if (
    subtle
    && typeof subtle.importKey === "function"
    && typeof subtle.deriveKey === "function"
    && typeof subtle.encrypt === "function"
    && typeof subtle.decrypt === "function"
  ) {
    return { subtle, cryptoObj };
  }
  return null;
}

async function randomBytes(length, options = {}) {
  if (typeof options.getRandomBytes === "function") {
    const bytes = await options.getRandomBytes(length);
    return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  }
  const cryptoObj = options.crypto !== undefined ? options.crypto : globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buf = new Uint8Array(length);
    cryptoObj.getRandomValues(buf);
    return buf;
  }
  throw new Error("Secure random number generator is unavailable on this device.");
}

export function isBackupEncryptionSupported(options = {}) {
  return resolveSubtle(options) !== null;
}

export function isEncryptedBackupText(raw) {
  if (typeof raw !== "string" || !raw.trim().startsWith("{")) {
    return false;
  }
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === "object" && parsed.format === ENCRYPTED_BACKUP_FORMAT);
  } catch {
    return false;
  }
}

async function deriveAesKey(subtle, passphrase, salt, iterations) {
  const keyMaterial = await subtle.importKey(
    "raw",
    encodeUtf8(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts a MoneyMap backup object with a user passphrase using PBKDF2-SHA-256 + AES-256-GCM.
 * @param {object} backup
 * @param {string} passphrase
 * @param {{ crypto?: Crypto, getRandomBytes?: (n: number) => Promise<Uint8Array>, iterations?: number }} [options]
 * @returns {Promise<string>}
 */
export async function encryptBackup(backup, passphrase, options = {}) {
  const resolved = resolveSubtle(options);
  if (!resolved) {
    throw new Error("Encrypted backups require WebCrypto support, which is unavailable in this runtime. Use plaintext backup only to a trusted destination.");
  }
  if (typeof passphrase !== "string" || passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  const iterations = Number.isSafeInteger(options.iterations)
    ? options.iterations
    : PBKDF2_ITERATIONS;
  if (iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
    throw new Error("Invalid KDF iteration count.");
  }

  const plaintext = serializeBackup(backup);
  const salt = await randomBytes(SALT_BYTES, options);
  const iv = await randomBytes(IV_BYTES, options);
  const aesKey = await deriveAesKey(resolved.subtle, passphrase, salt, iterations);

  const ciphertextBuffer = await resolved.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: encodeUtf8(AAD_TEXT),
    },
    aesKey,
    encodeUtf8(plaintext),
  );

  const envelope = {
    format: ENCRYPTED_BACKUP_FORMAT,
    version: ENCRYPTED_BACKUP_VERSION,
    kdf: {
      algorithm: "PBKDF2",
      hash: "SHA-256",
      iterations,
      saltB64: bytesToBase64(salt),
    },
    cipher: {
      algorithm: "AES-GCM",
      ivB64: bytesToBase64(iv),
    },
    ciphertextB64: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  };
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

/**
 * Decrypts and validates a passphrase-encrypted MoneyMap backup envelope (v4).
 * Fails closed on wrong passphrase, tampered ciphertext/envelope, or invalid inner backup schema.
 * @param {string} rawEnvelopeText
 * @param {string} passphrase
 * @param {{ crypto?: Crypto }} [options]
 * @returns {Promise<object>}
 */
export async function decryptBackup(rawEnvelopeText, passphrase, options = {}) {
  const resolved = resolveSubtle(options);
  if (!resolved) {
    throw new Error("Encrypted backup decryption requires WebCrypto support, which is unavailable in this runtime.");
  }
  if (typeof passphrase !== "string" || passphrase.length === 0) {
    throw new Error("Enter the backup passphrase.");
  }
  let envelope;
  try {
    envelope = JSON.parse(rawEnvelopeText);
  } catch {
    throw new Error("Encrypted backup is not valid JSON.");
  }
  if (
    !envelope
    || typeof envelope !== "object"
    || envelope.format !== ENCRYPTED_BACKUP_FORMAT
    || envelope.version !== ENCRYPTED_BACKUP_VERSION
  ) {
    throw new Error("Unsupported or invalid encrypted backup envelope.");
  }
  if (
    envelope.kdf?.algorithm !== "PBKDF2"
    || envelope.kdf?.hash !== "SHA-256"
    || !Number.isSafeInteger(envelope.kdf?.iterations)
    || envelope.kdf.iterations < MIN_PBKDF2_ITERATIONS
    || envelope.kdf.iterations > MAX_PBKDF2_ITERATIONS
    || envelope.cipher?.algorithm !== "AES-GCM"
  ) {
    throw new Error("Unsupported encryption parameters in backup envelope.");
  }

  const salt = base64ToBytes(envelope.kdf.saltB64);
  const iv = base64ToBytes(envelope.cipher.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error("Encrypted backup contains invalid cryptographic parameters.");
  }

  const aesKey = await deriveAesKey(resolved.subtle, passphrase, salt, envelope.kdf.iterations);
  let plaintextBuffer;
  try {
    plaintextBuffer = await resolved.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: encodeUtf8(AAD_TEXT),
      },
      aesKey,
      ciphertext,
    );
  } catch {
    throw new Error("Incorrect passphrase or corrupted encrypted backup.");
  }

  const decryptedJson = decodeUtf8(new Uint8Array(plaintextBuffer));
  return parseBackup(decryptedJson);
}
