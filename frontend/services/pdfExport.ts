import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getHouses, getGems, getLogsForGem, getAudit } from './database';
import { getDeviceFingerprint } from './crypto';
import { THEMES } from '../constants/Themes';
import i18n from '../i18n/index';

// Get the current locale for formatting dates and numbers
function getCurrentLocale(): string {
  const lang = i18n.language;
  // Map language codes to appropriate locale strings
  const localeMap: Record<string, string> = {
    en: 'en-IN',  // Default to Indian English for currency
    hi: 'hi-IN',
    zh: 'zh-CN',
    es: 'es-ES',
    ar: 'ar-SA',
    fr: 'fr-FR',
    bn: 'bn-IN',
    pt: 'pt-BR',
    ru: 'ru-RU',
    de: 'de-DE',
    ja: 'ja-JP',
    ko: 'ko-KR',
    te: 'te-IN',
    ta: 'ta-IN',
    mr: 'mr-IN',
  };
  return localeMap[lang] || 'en-IN';
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function formatGemFreq(g: { frequency: string; frequency_details?: string }): string {
  if (g.frequency === 'select_days' && g.frequency_details) {
    return g.frequency_details.split(',').map(d => DAY_NAMES[Number(d)]).filter(Boolean).join(', ');
  }
  const freq = g.frequency || 'daily';
  return freq.charAt(0).toUpperCase() + freq.slice(1);
}

function formatPdfDateTime(tsOrStr: number | string): string {
  const d = typeof tsOrStr === 'number' ? new Date(tsOrStr) : new Date(String(tsOrStr));
  if (isNaN(d.getTime())) return String(tsOrStr);
  const locale = getCurrentLocale();
  const dateLabel = d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
  const h = d.getHours(); const m = d.getMinutes();
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${dateLabel}, ${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export async function exportAllHousesPDF(): Promise<{ success: boolean; message: string }> {
  try {
    const fp = await getDeviceFingerprint();
    const maskedId = fp.length >= 8 ? `${fp.slice(0, 4)}****${fp.slice(-4)}` : '****';
    const locale = getCurrentLocale();
    const timestamp = new Date().toLocaleString(locale);
    const houses = await getHouses();

    let houseBlocks = '';
    let totalGems = 0;

    for (const house of houses) {
      const theme = THEMES[house.theme_index] ?? THEMES[0];
      const allGems = await getGems(house.id);
      const gems = allGems.filter(g => g.status !== 'draft');
      totalGems += gems.length;
      if (gems.length === 0) continue;

      const intentRows = gems.map(g =>
        `<tr><td>#${String(g.gem_index).padStart(2, '0')} ${g.name}</td><td>₹${g.amount.toLocaleString(locale)}</td><td>${formatGemFreq(g)}</td><td>${g.start_date || '—'}</td></tr>`
      ).join('');

      const execRows = await Promise.all(gems.map(async g => {
        const logs = await getLogsForGem(g.id);
        const total = logs.reduce((s, l) => s + l.amount, 0);
        return `<tr><td>#${String(g.gem_index).padStart(2, '0')} ${g.name}</td><td>${logs.length}</td><td>₹${total.toLocaleString(locale, { maximumFractionDigits: 0 })}</td></tr>`;
      }));

      const finRows = await Promise.all(gems.map(async g => {
        const logs = await getLogsForGem(g.id);
        const logged = logs.reduce((s, l) => s + l.amount, 0);
        const lifetime = logged + g.legacy_balance;
        return `<tr><td>#${String(g.gem_index).padStart(2, '0')} ${g.name}</td><td>₹${logged.toLocaleString(locale, { maximumFractionDigits: 0 })}</td><td>₹${g.legacy_balance.toLocaleString(locale, { maximumFractionDigits: 0 })}</td><td>₹${lifetime.toLocaleString(locale, { maximumFractionDigits: 0 })}</td></tr>`;
      }));

      const actRows = (await Promise.all(gems.map(async g => {
        const audits = await getAudit(g.id);
        return audits.slice(0, 3).map(a =>
          `<tr><td>#${String(g.gem_index).padStart(2, '0')} ${g.name}</td><td>${a.action}</td><td>${a.details}</td><td>${formatPdfDateTime(a.timestamp)}</td></tr>`
        ).join('');
      }))).join('');

      houseBlocks += `
        <div class="house-section">
          <div class="house-header" style="background:${theme.gradientStart}">
            House #${String(house.id).padStart(2, '0')} — ${house.name}
            <span class="badge">${gems.length} gem(s)</span>
          </div>
          ${house.description ? `<div class="house-desc">${house.description}</div>` : ''}
          <h3>Intent</h3>
          <table><tr><th>Gem Name</th><th>Amount</th><th>Frequency</th><th>Start Date</th></tr>${intentRows}</table>
          <h3>Execution</h3>
          <table><tr><th>Gem Name</th><th>Log Entries</th><th>Total Logged</th></tr>${execRows.join('')}</table>
          <h3>Financials</h3>
          <table><tr><th>Gem Name</th><th>Logged</th><th>Legacy</th><th>Lifetime</th></tr>${finRows.join('')}</table>
          <h3>Activity</h3>
          <table><tr><th>Gem</th><th>Action</th><th>Details</th><th>Date</th></tr>${actRows || '<tr><td colspan="4">No activity.</td></tr>'}</table>
        </div>`;
    }

    if (totalGems === 0) {
      return { success: false, message: 'No active gems found across any house.' };
    }

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 24px; }
  h1 { font-size: 24px; margin-bottom: 4px; }
  h3 { font-size: 13px; color: #555; margin: 14px 0 6px; text-transform: uppercase; letter-spacing: 1px; }
  .house-section { margin-bottom: 40px; page-break-inside: avoid; }
  .house-header {
    color: white; padding: 12px 16px; border-radius: 8px; font-size: 16px;
    font-weight: bold; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;
  }
  .house-desc {
    color: #555; font-size: 12px; font-style: italic; margin: 0 0 12px; padding: 10px 14px;
    background: #f8f8f8; border-left: 3px solid #888; border-radius: 4px;
  }
  .badge { background: rgba(255,255,255,0.2); padding: 3px 10px; border-radius: 12px; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 11px; }
  th { background: #1a1a1a; color: white; padding: 7px 10px; text-align: left; font-size: 10px; text-transform: uppercase; }
  td { padding: 6px 10px; border-bottom: 1px solid #eee; }
  tr:nth-child(even) { background: #f9f9f9; }
  .footer { margin-top: 40px; padding-top: 12px; border-top: 2px solid #ddd; font-size: 10px; color: #888; }
  .summary { background: #f5f5f5; padding: 12px 16px; border-radius: 8px; margin-bottom: 24px; font-size: 13px; }
</style></head><body>
<h1>GemsLogVault — Full Vault Report</h1>
<div class="summary">
  ${houses.length} house(s) · ${totalGems} active gem(s) · Drafts excluded · Generated: ${timestamp}
</div>
${houseBlocks}
<div class="footer">
  Securely generated by GemsLogVault &nbsp;|&nbsp; Device ID: ${maskedId} &nbsp;|&nbsp; Timestamp: ${timestamp}
</div>
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Export Full Vault Report PDF' });
      return { success: true, message: `PDF with ${totalGems} gems across ${houses.length} houses exported.` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e.message}` };
  }
}
