import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { exportAllData, importAllData } from './database';
import { encryptWithDeviceKey, decryptWithDeviceKey } from './crypto';

const BACKUP_VERSION = '1.0';
const MAX_AGE_MS = 72 * 60 * 60 * 1000; // 72 hours

export interface BackupResult { success: boolean; message: string; }

export async function exportBackup(): Promise<BackupResult> {
  try {
    const data = await exportAllData();
    const payload = JSON.stringify(data);
    const encrypted = await encryptWithDeviceKey(payload);
    const backup = {
      version: BACKUP_VERSION,
      created_at: Date.now(),
      encrypted_data: encrypted,
    };
    const json = JSON.stringify(backup);
    const filename = `GemsLogVault_${new Date().toISOString().replace(/[:.]/g, '-').split('T')[0]}.glv`;
    const path = FileSystem.documentDirectory + filename;
    await FileSystem.writeAsStringAsync(path, json, { encoding: FileSystem.EncodingType.UTF8 });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(path, { mimeType: 'application/octet-stream', dialogTitle: 'Export GemsLogVault Backup' });
    }
    return { success: true, message: `Backup exported: ${filename}` };
  } catch (e: any) {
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
