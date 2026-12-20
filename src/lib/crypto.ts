import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKey(): Buffer {
  const configuredKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!configuredKey) {
    throw new Error("TOKEN_ENCRYPTION_KEY is required to encrypt Plaid tokens");
  }

  const key =
    /^[\da-f]{64}$/i.test(configuredKey)
      ? Buffer.from(configuredKey, "hex")
      : Buffer.from(configuredKey, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must encode exactly 32 bytes");
  }
  return key;
}

export function encryptAccessToken(accessToken: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(accessToken, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [iv, authTag, encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function decryptAccessToken(encryptedToken: string): string {
  const parts = encryptedToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Encrypted access token has an invalid format");
  }

  const [encodedIv, encodedAuthTag, encodedCiphertext] = parts;
  const iv = Buffer.from(encodedIv, "base64url");
  const authTag = Buffer.from(encodedAuthTag, "base64url");
  const ciphertext = Buffer.from(encodedCiphertext, "base64url");
  if (iv.length !== IV_LENGTH || authTag.length !== 16) {
    throw new Error("Encrypted access token has invalid encryption metadata");
  }

  const decipher = createDecipheriv(ALGORITHM, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
