import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { exportAllData, importAllData } from './database';
import { encryptWithDeviceKey, decryptWithDeviceKey } from './crypto';

const BACKUP_VERSION = '1.0';
const MAX_AGE_MS = 72 * 60 * 60 * 1000; // 72 hours

export interface BackupResult { success: boolean; message: string; }

export async function exportBackup(): Promise<BackupResult> {
  let filePath = '';
  try {
    const rawData = await exportAllData() as any;

    // Zero-Bar Policy: wipe wallet balance in backup to prevent bar transfer via backup files
    const safeData = {
      ...rawData,
      wallet: Array.isArray(rawData.wallet)
        ? rawData.wallet.map((row: any) => ({ ...row, balance: 0, reserved: 0 }))
        : rawData.wallet,
    };

    const payload = JSON.stringify(safeData);
    const encrypted = await encryptWithDeviceKey(payload);
    const backup = {
      version: BACKUP_VERSION,
      created_at: Date.now(),
      encrypted_data: encrypted,
    };
    const json = JSON.stringify(backup);
    const filename = `GemsLogVault_${new Date().toISOString().replace(/[:.]/g, '-').split('T')[0]}.glv`;
    filePath = (FileSystem.documentDirectory ?? '') + filename;
    await FileSystem.writeAsStringAsync(filePath, json, { encoding: FileSystem.EncodingType.UTF8 });

    // Integrity Verification: dry-run read + decrypt to confirm the file is valid
    const verifyJson = await FileSystem.readAsStringAsync(filePath, { encoding: FileSystem.EncodingType.UTF8 });
    const verifyBackup = JSON.parse(verifyJson);
    const verified = await decryptWithDeviceKey(verifyBackup.encrypted_data);
    if (!verified) {
      await FileSystem.deleteAsync(filePath, { idempotent: true });
      return { success: false, message: 'Backup verification failed: file could not be decrypted. Local data and wallet are unchanged.' };
    }

    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(filePath, { mimeType: 'application/octet-stream', dialogTitle: 'Export GemsLogVault Backup' });
    }
    return { success: true, message: `Backup exported & verified: ${filename}` };
  } catch (e: any) {
    // Clean up partial file if it exists
    if (filePath) {
      try { await FileSystem.deleteAsync(filePath, { idempotent: true }); } catch {}
    }
    return { success: false, message: `Export failed: ${e.message}` };
  }
}

export async function importBackup(): Promise<BackupResult> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
    });
    if (result.canceled) return { success: false, message: 'Import cancelled.' };
    const file = result.assets[0];
    if (!file.name.endsWith('.glv')) {
      return { success: false, message: 'Invalid file type. Please select a .glv backup file.' };
    }
    const json = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.UTF8 });
    const backup = JSON.parse(json);

    // Version check
    if (!backup.version || !backup.created_at || !backup.encrypted_data) {
      return { success: false, message: 'Invalid backup file format.' };
    }
    // 72-hour freshness check
    const age = Date.now() - backup.created_at;
    if (age > MAX_AGE_MS) {
      const hours = Math.floor(age / 3600000);
      return { success: false, message: `Backup is ${hours}h old. Only backups within 72 hours can be restored.` };
    }
    // Decrypt
    const decrypted = await decryptWithDeviceKey(backup.encrypted_data);
    if (!decrypted) {
      return { success: false, message: 'Decryption failed. This backup may be from a different device.' };
    }
    const data = JSON.parse(decrypted);
    await importAllData(data);
    return { success: true, message: 'Backup restored successfully.' };
  } catch (e: any) {
    return { success: false, message: `Import failed: ${e.message}` };
  }
}
