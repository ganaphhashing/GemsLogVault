import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import CryptoJS from 'crypto-js';

// Polyfill global.crypto.getRandomValues using expo-crypto so CryptoJS
// can generate random IVs/salts on Android/iOS (React Native has no window.crypto)
if (typeof global !== 'undefined') {
  if (!(global as any).crypto) {
    (global as any).crypto = {};
  }
  if (!(global as any).crypto.getRandomValues) {
    (global as any).crypto.getRandomValues = (buffer: Uint8Array) => {
      const bytes = Crypto.getRandomBytes(buffer.length);
      buffer.set(bytes);
      return buffer;
    };
  }
}

const FINGERPRINT_KEY = 'glv_device_fingerprint';

export async function getDeviceFingerprint(): Promise<string> {
  try {
    const stored = await SecureStore.getItemAsync(FINGERPRINT_KEY);
    if (stored) return stored;
    const uuid = Crypto.randomUUID();
    await SecureStore.setItemAsync(FINGERPRINT_KEY, uuid);
    return uuid;
  } catch {
    // Fallback for platforms where SecureStore is unavailable
    return 'glv-default-fingerprint-web-fallback';
  }
}

export async function computeHMAC(data: string): Promise<string> {
  const fp = await getDeviceFingerprint();
  return CryptoJS.HmacSHA256(data, fp).toString(CryptoJS.enc.Hex);
}

export function encryptData(plaintext: string, key: string): string {
  return CryptoJS.AES.encrypt(plaintext, key).toString();
}

export function decryptData(ciphertext: string, key: string): string | null {
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, key);
    const decrypted = bytes.toString(CryptoJS.enc.Utf8);
    if (!decrypted) return null;
    return decrypted;
  } catch {
    return null;
  }
}

export async function encryptWithDeviceKey(plaintext: string): Promise<string> {
  const fp = await getDeviceFingerprint();
  const key = CryptoJS.SHA256(fp + 'gemslogvault-aes').toString(CryptoJS.enc.Hex);
  return encryptData(plaintext, key);
}

export async function decryptWithDeviceKey(ciphertext: string): Promise<string | null> {
  const fp = await getDeviceFingerprint();
  const key = CryptoJS.SHA256(fp + 'gemslogvault-aes').toString(CryptoJS.enc.Hex);
  return decryptData(ciphertext, key);
}
