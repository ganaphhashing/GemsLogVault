import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getHouses, getHouse, getGems, getLogsForGem, getLogsForRange, getAudit, GemLog, Gem } from './database';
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

function fmtFreqI18n(gem: Gem): string {
  if (gem.frequency === 'select_days' && gem.frequency_details) {
    return gem.frequency_details.split(',').map((d: string) => DAY_NAMES[Number(d)]).filter(Boolean).join(', ');
  }
  const fType = (gem as any).frequency_type ?? gem.frequency ?? 'daily';
  const FREQ: Record<string, string> = {
    daily: i18n.t('gn.freq_day'), day: i18n.t('gn.freq_day'),
    weekly: i18n.t('gn.freq_week'), week: i18n.t('gn.freq_week'),
    fortnight: i18n.t('gn.freq_fortnight'),
    monthly: i18n.t('gn.freq_month'), month: i18n.t('gn.freq_month'),
    quarter: i18n.t('gn.freq_quarter'), 'half-year': i18n.t('gn.freq_halfyear'),
    year: i18n.t('gn.freq_year'), 'two-years': i18n.t('gn.freq_twoyears'),
  };
  return FREQ[fType] ?? fType;
}

function fmtTimeOnly(ts: number | undefined | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '—';
  const h = d.getHours(); const m = d.getMinutes();
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function fmt2dp(n: number, locale: string): string {
  return n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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


// ============================================================
// HOUSE UNIFIED REPORT — merged daily + summary (one PDF export)
// ============================================================
export async function exportHouseUnifiedPDF(houseId: number): Promise<{ success: boolean; message: string }> {
  try {
    const house = await getHouse(houseId);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();

    // Today in device local time
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayFormatted = now.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timestamp = formatPdfDateTime(Date.now());

    const allGems = await getGems(houseId);
    const gems = allGems.filter(g => g.status !== 'draft');

    if (gems.length === 0) {
      return { success: false, message: 'No active gems in this house.' };
    }

    // Fetch today's logs and all-time logs + audit per gem
    interface UnifiedGemData {
      gem: Gem;
      statusLog: GemLog | null;
      creditLog: GemLog | null;
      allStatusLogs: GemLog[];
      audit: any[];
    }
    const gemData: UnifiedGemData[] = await Promise.all(gems.map(async (gem) => {
      const tLogs = await getLogsForRange(gem.id, todayStr, todayStr);
      const allLogs = await getLogsForGem(gem.id);
      const audit = await getAudit(gem.id);
      return {
        gem,
        statusLog: tLogs.find(l => (l.log_type ?? 'status') === 'status' && l.log_status !== 'system') ?? null,
        creditLog: tLogs.find(l => (l.log_type ?? 'status') === 'credit') ?? null,
        allStatusLogs: allLogs.filter(l => l.log_status !== 'system' && (l.log_type ?? 'status') === 'status'),
        audit: audit.slice(0, 5),
      };
    }));

    // Summary counts
    const doneCount = gemData.filter(d => d.statusLog?.log_status === 'completed').length;
    const missedCount = gemData.filter(d => d.statusLog?.log_status === 'missed').length;
    const unloggedCount = gemData.filter(d => !d.statusLog).length;
    const totalCount = gems.length;
    const executionPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    // ── Today's Activity rows ────────────────────────────────────────────
    const todayRows = gemData.map(({ gem, statusLog, creditLog }) => {
      const isFinancial = (gem.is_financial ?? 1) !== 0;
      const isAlarmOn = (gem.is_alarm_on ?? 0) !== 0;

      let statusBadge: string; let rowStyle = '';
      if (!statusLog) {
        statusBadge = `<span class="badge badge-unlogged">${i18n.t('rp.status_unlogged')}</span>`; rowStyle = 'background:#fffbeb';
      } else if (statusLog.log_status === 'completed') {
        statusBadge = `<span class="badge badge-done">${i18n.t('ca.status_done')}</span>`; rowStyle = 'background:#f0fdf4';
      } else if (statusLog.log_status === 'missed') {
        statusBadge = `<span class="badge badge-missed">${i18n.t('ca.status_missed')}</span>`; rowStyle = 'background:#fef2f2';
      } else {
        statusBadge = `<span class="badge badge-cleared">${i18n.t('ca.status_cleared')}</span>`;
      }

      const gemTypeLabel = isFinancial ? i18n.t('rp.gem_type_fin') : i18n.t('rp.gem_type_meas');
      const alarmLabel = isAlarmOn ? i18n.t('rp.alarm_on') : i18n.t('rp.alarm_off');
      const infoCell = `<div style="font-weight:700;font-size:12px">${i18n.t('gn.gem_badge', { n: String(gem.gem_index).padStart(2, '0') })} ${gem.name}</div>
        <div style="font-size:10px;color:#888;margin-top:2px">${gemTypeLabel} · ${fmtFreqI18n(gem)}</div>
        <div style="font-size:10px;color:#aaa">${alarmLabel}</div>`;

      let goalCell: string; let actualCell: string; let creditsCell: string; let netCell: string; let loggedAtCell: string;

      if (isFinancial) {
        const planAmt = gem.amount ?? 0; const planQty = gem.quantity ?? 1; const planPenalty = gem.penalty_amount ?? 0;
        goalCell = `<div style="font-size:11px">₹${fmt2dp(planAmt, locale)}</div>
          <div style="font-size:10px;color:#888">${i18n.t('rp.col_qty')}: ${planQty % 1 === 0 ? planQty : planQty.toFixed(2)}</div>
          ${planPenalty > 0 ? `<div style="font-size:10px;color:#dc2626">${i18n.t('rp.col_penalty')}: ₹${fmt2dp(planPenalty, locale)}</div>` : ''}`;
        if (statusLog?.log_status === 'completed') {
          const actAmt = statusLog.amount ?? 0; const actQty = statusLog.quantity ?? 0; const actPenalty = statusLog.penalty_amount ?? 0;
          actualCell = `<div style="font-size:13px;color:#16a34a;font-weight:700">₹${fmt2dp(actAmt, locale)}</div>
            ${actQty > 0 ? `<div style="font-size:10px;color:#555">${i18n.t('rp.col_qty')}: ${actQty % 1 === 0 ? actQty : actQty.toFixed(2)}</div>` : ''}
            ${actPenalty !== 0 ? `<div style="font-size:10px;color:#dc2626">${i18n.t('rp.col_penalty')}: ₹${fmt2dp(Math.abs(actPenalty), locale)}</div>` : ''}`;
        } else if (statusLog?.log_status === 'missed') {
          const penAmt = statusLog.penalty_amount ?? 0;
          actualCell = `<div style="font-size:11px;color:#dc2626;font-weight:700">${i18n.t('ca.status_missed')}</div>
            ${penAmt !== 0 ? `<div style="font-size:10px;color:#dc2626">${i18n.t('rp.col_penalty')}: ₹${fmt2dp(Math.abs(penAmt), locale)}</div>` : ''}`;
        } else { actualCell = `<span style="color:#ccc">—</span>`; }
        const creditAmt = creditLog?.credit_amount ?? 0;
        creditsCell = creditAmt !== 0 ? `<span style="color:#0891b2;font-weight:700">+₹${fmt2dp(Math.abs(creditAmt), locale)}</span>` : `<span style="color:#ccc">—</span>`;
        const actExpense = statusLog?.log_status === 'completed' ? (statusLog.amount ?? 0) : 0;
        const actPenaltyNet = statusLog?.penalty_amount ?? 0;
        const net = creditAmt - actExpense - Math.abs(actPenaltyNet);
        netCell = (statusLog || creditAmt !== 0) ? `<span style="font-weight:700;color:${net >= 0 ? '#16a34a' : '#dc2626'}">${net >= 0 ? '+' : ''}₹${fmt2dp(net, locale)}</span>` : `<span style="color:#ccc">—</span>`;
        loggedAtCell = statusLog?.created_at ? `<span style="font-size:10px;color:#555">${fmtTimeOnly(statusLog.created_at)}</span>` : `<span style="color:#ccc">—</span>`;
      } else {
        const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default'); const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
        const ch1Enabled = (gem.ch1_enabled ?? 0) !== 0; const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
        const ch1Target = (gem as any).ch1_target; const ch2Target = (gem as any).ch2_target;
        goalCell = '';
        if (ch1Enabled && ch1Target > 0) goalCell += `<div style="font-size:11px;color:#d97706">${ch1Label} ${i18n.t('ca.meas_target')}: ${ch1Target}</div>`;
        if (ch2Enabled && ch2Target > 0) goalCell += `<div style="font-size:11px;color:#0369a1">${ch2Label} ${i18n.t('ca.meas_target')}: ${ch2Target}</div>`;
        if (!goalCell) goalCell = `<span style="color:#ccc">—</span>`;
        if (statusLog?.log_status === 'completed') {
          const v1 = statusLog.val1 ?? 0; const v2 = statusLog.val2 ?? 0;
          actualCell = '';
          if (ch1Enabled && v1 !== 0) actualCell += `<div style="font-size:12px;color:#f59e0b;font-weight:700">${ch1Label}: ${v1}</div>`;
          if (ch2Enabled && v2 !== 0) actualCell += `<div style="font-size:12px;color:#0891b2;font-weight:700">${ch2Label}: ${v2}</div>`;
          if (!actualCell) actualCell = `<span style="color:#16a34a">${i18n.t('ca.status_done')}</span>`;
        } else if (statusLog?.log_status === 'missed') {
          actualCell = `<span style="color:#dc2626">${i18n.t('ca.status_missed')}</span>`;
        } else { actualCell = `<span style="color:#ccc">—</span>`; }
        const creditAmt = creditLog?.credit_amount ?? 0;
        creditsCell = creditAmt !== 0 ? `<span style="color:#0891b2;font-weight:700">+${creditAmt}</span>` : `<span style="color:#ccc">—</span>`;
        netCell = creditAmt !== 0 ? `<span style="color:#0891b2;font-weight:700">+${creditAmt}</span>` : `<span style="color:#ccc">—</span>`;
        loggedAtCell = statusLog?.created_at ? `<span style="font-size:10px;color:#555">${fmtTimeOnly(statusLog.created_at)}</span>` : `<span style="color:#ccc">—</span>`;
      }

      return `<tr style="${rowStyle}">
        <td style="text-align:center;vertical-align:middle;width:70px">${statusBadge}</td>
        <td style="vertical-align:top;width:155px">${infoCell}</td>
        <td style="vertical-align:top;width:110px">${goalCell}</td>
        <td style="vertical-align:top;width:110px">${actualCell}</td>
        <td style="text-align:center;vertical-align:top;width:68px">${creditsCell}</td>
        <td style="text-align:center;vertical-align:top;width:68px">${netCell}</td>
        <td style="vertical-align:top">${loggedAtCell}</td>
      </tr>`;
    }).join('');

    // ── Gem Overview rows ────────────────────────────────────────────────
    const overviewRows = gemData.map(({ gem, allStatusLogs }) => {
      const isFin = (gem.is_financial ?? 1) !== 0;
      const completedLogs = allStatusLogs.filter(l => l.log_status === 'completed');
      const total = completedLogs.reduce((s, l) => s + (l.amount ?? 0), 0);
      return `<tr>
        <td>#${String(gem.gem_index).padStart(2, '0')} ${gem.name}</td>
        <td>${isFin ? `₹${fmt2dp(gem.amount ?? 0, locale)}` : '—'}</td>
        <td>${fmtFreqI18n(gem)}</td>
        <td>${allStatusLogs.length}</td>
        <td>${isFin ? `₹${fmt2dp(total, locale)}` : '—'}</td>
      </tr>`;
    }).join('');

    // ── Financial Summary rows ───────────────────────────────────────────
    const financialRows = gemData.map(({ gem, allStatusLogs }) => {
      const isFin = (gem.is_financial ?? 1) !== 0;
      const logged = allStatusLogs.filter(l => l.log_status === 'completed').reduce((s, l) => s + (l.amount ?? 0), 0);
      const lifetime = logged + (gem.legacy_balance ?? 0);
      return `<tr>
        <td>${gem.name}</td>
        <td>${isFin ? `₹${fmt2dp(logged, locale)}` : '—'}</td>
        <td>${isFin ? `₹${fmt2dp(gem.legacy_balance ?? 0, locale)}` : '—'}</td>
        <td>${isFin ? `₹${fmt2dp(lifetime, locale)}` : '—'}</td>
      </tr>`;
    }).join('');

    // ── Activity Log rows ────────────────────────────────────────────────
    const activityRows = gemData
      .flatMap(({ gem, audit }) => audit.map((a: any) => ({ gemName: gem.name, a })))
      .sort((x, y) => y.a.timestamp - x.a.timestamp)
      .slice(0, 40)
      .map(({ gemName, a }) =>
        `<tr><td>${gemName}</td><td>${a.action}</td><td>${new Date(a.timestamp).toLocaleDateString(locale)}</td></tr>`
      ).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 18px; max-width: 940px; margin: 0 auto; font-size: 11px; line-height: 1.4; }
  .hdr { background: linear-gradient(135deg, ${theme.gradientStart}dd, ${theme.gradientStart}99); color: white; padding: 16px 20px; border-radius: 12px; margin-bottom: 16px; }
  .hdr .app-tag { font-size: 10px; opacity: .65; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
  .hdr h1 { margin: 0 0 4px; font-size: 18px; font-weight: 800; }
  .hdr .report-for { font-size: 14px; font-weight: 700; opacity: .95; }
  .hdr .ts { font-size: 10px; opacity: .55; margin-top: 5px; }
  .sumbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
  .scard { background: #f8f8f8; padding: 9px 12px; border-radius: 8px; flex: 1; min-width: 66px; text-align: center; }
  .scard-lbl { font-size: 8px; color: #888; text-transform: uppercase; letter-spacing: .5px; }
  .scard-val { font-size: 18px; font-weight: 800; color: #333; margin-top: 2px; }
  .sc-done .scard-val { color: #16a34a; } .sc-missed .scard-val { color: #dc2626; }
  .sc-unlogged .scard-val { color: #d97706; } .sc-exec .scard-val { color: #0891b2; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 20px; }
  th { background: #1a1a1a; color: white; padding: 7px 9px; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .5px; }
  td { padding: 7px 9px; border-bottom: 1px solid #eee; vertical-align: top; }
  .badge { display: inline-block; padding: 3px 7px; border-radius: 10px; font-size: 9px; font-weight: 700; white-space: nowrap; }
  .badge-done { background: #22c55e20; color: #16a34a; border: 1px solid #22c55e50; }
  .badge-missed { background: #ef444420; color: #dc2626; border: 1px solid #ef444450; }
  .badge-unlogged { background: #f59e0b20; color: #d97706; border: 1px solid #f59e0b50; }
  .badge-cleared { background: #88888820; color: #888; border: 1px solid #88888850; }
  .footer { margin-top: 24px; padding: 8px 0 4px; border-top: 2px solid #ddd; font-size: 10px; color: #888; text-align: center; line-height: 1.8; }
  .footer strong { color: #555; }
</style>
</head><body>

<div class="hdr">
  <div class="app-tag">${i18n.t('gn.app_name')}</div>
  <h1>${house?.name ?? i18n.t('gn.house_badge', { n: String(houseId).padStart(2, '0') })}</h1>
  <div class="report-for">${i18n.t('rp.report_for')}: ${todayFormatted}</div>
  <div class="ts">${i18n.t('rp.generated')}: ${timestamp}</div>
</div>

<div class="sumbar">
  <div class="scard"><div class="scard-lbl">${i18n.t('rp.scheduled')}</div><div class="scard-val">${totalCount}</div></div>
  <div class="scard sc-done"><div class="scard-lbl">${i18n.t('ca.status_done')}</div><div class="scard-val">${doneCount}</div></div>
  <div class="scard sc-missed"><div class="scard-lbl">${i18n.t('ca.status_missed')}</div><div class="scard-val">${missedCount}</div></div>
  <div class="scard sc-unlogged"><div class="scard-lbl">${i18n.t('rp.unlogged')}</div><div class="scard-val">${unloggedCount}</div></div>
  <div class="scard sc-exec"><div class="scard-lbl">${i18n.t('rp.exec_pct')}</div><div class="scard-val">${executionPct}%</div></div>
</div>

<table>
  <thead><tr>
    <th>${i18n.t('dp.status')}</th>
    <th>${i18n.t('rp.col_gem_name')}</th>
    <th>${i18n.t('rp.plan')}</th>
    <th>${i18n.t('fa.tbl_logged')}</th>
    <th>${i18n.t('rp.col_credits')}</th>
    <th>${i18n.t('rp.net_today')}</th>
    <th>${i18n.t('rp.logged_at_time')}</th>
  </tr></thead>
  <tbody>${todayRows || `<tr><td colspan="7" style="text-align:center;color:#888;padding:16px">—</td></tr>`}</tbody>
</table>

<table>
  <thead><tr>
    <th>${i18n.t('rp.col_gem_name')}</th>
    <th>${i18n.t('rp.col_amount')}</th>
    <th>${i18n.t('rp.col_frequency')}</th>
    <th>${i18n.t('rp.col_entries')}</th>
    <th>${i18n.t('rp.col_total')}</th>
  </tr></thead>
  <tbody>${overviewRows || `<tr><td colspan="5" style="text-align:center;color:#888;padding:16px">—</td></tr>`}</tbody>
</table>

<table>
  <thead><tr>
    <th>${i18n.t('rp.col_gem_name')}</th>
    <th>${i18n.t('rp.col_logged')} (₹)</th>
    <th>${i18n.t('rp.col_legacy')} (₹)</th>
    <th>${i18n.t('rp.col_lifetime')} (₹)</th>
  </tr></thead>
  <tbody>${financialRows || `<tr><td colspan="4" style="text-align:center;color:#888;padding:16px">—</td></tr>`}</tbody>
</table>

<table>
  <thead><tr>
    <th>${i18n.t('rp.col_gem')}</th>
    <th>${i18n.t('rp.col_action')}</th>
    <th>${i18n.t('rp.col_date')}</th>
  </tr></thead>
  <tbody>${activityRows || `<tr><td colspan="3" style="text-align:center;color:#888;padding:16px">—</td></tr>`}</tbody>
</table>

<div class="footer">
  Tracked with <strong>${i18n.t('gn.app_name')}</strong> &nbsp;|&nbsp; ${i18n.t('rp.footer_download', { appName: i18n.t('gn.app_name') })}<br/>
  <span>${i18n.t('rp.pdf_exported', { date: timestamp })}</span>
</div>
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `${house?.name ?? ''} — ${i18n.t('rp.report_for')}: ${todayStr}`,
      });
      return { success: true, message: `Report exported: ${doneCount}/${totalCount} done.` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e?.message ?? 'Unknown error'}` };
  }
}
export async function exportHouseDailyPDF(houseId: number): Promise<{ success: boolean; message: string }> {
  try {
    const house = await getHouse(houseId);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();

    // Today in device local time (YYYY-MM-DD)
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayFormatted = now.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timestamp = formatPdfDateTime(Date.now());

    // All active gems for this house
    const allGems = await getGems(houseId);
    const gems = allGems.filter(g => g.status !== 'draft');

    if (gems.length === 0) {
      return { success: false, message: 'No active gems in this house.' };
    }

    // Fetch today's logs per gem
    interface GemDay { gem: Gem; statusLog: GemLog | null; creditLog: GemLog | null; }
    const gemData: GemDay[] = await Promise.all(gems.map(async (gem) => {
      const todayLogs = await getLogsForRange(gem.id, todayStr, todayStr);
      const statusLog = todayLogs.find(l =>
        (l.log_type ?? 'status') === 'status' && l.log_status !== 'system'
      ) ?? null;
      const creditLog = todayLogs.find(l => (l.log_type ?? 'status') === 'credit') ?? null;
      return { gem, statusLog, creditLog };
    }));

    // Summary counts
    const doneCount = gemData.filter(d => d.statusLog?.log_status === 'completed').length;
    const missedCount = gemData.filter(d => d.statusLog?.log_status === 'missed').length;
    const unloggedCount = gemData.filter(d => !d.statusLog).length;
    const totalCount = gems.length;
    const executionPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    // Build per-gem rows
    const gemRows = gemData.map(({ gem, statusLog, creditLog }) => {
      const isFinancial = (gem.is_financial ?? 1) !== 0;
      const isAlarmOn = (gem.is_alarm_on ?? 0) !== 0;

      // ── Status badge ──────────────────────────────────────────────────────
      let statusBadge: string;
      let rowStyle = '';
      if (!statusLog) {
        statusBadge = `<span class="badge badge-unlogged">${i18n.t('rp.status_unlogged')}</span>`;
        rowStyle = 'background:#fffbeb';
      } else if (statusLog.log_status === 'completed') {
        statusBadge = `<span class="badge badge-done">${i18n.t('ca.status_done')}</span>`;
        rowStyle = 'background:#f0fdf4';
      } else if (statusLog.log_status === 'missed') {
        statusBadge = `<span class="badge badge-missed">${i18n.t('ca.status_missed')}</span>`;
        rowStyle = 'background:#fef2f2';
      } else {
        statusBadge = `<span class="badge badge-cleared">${i18n.t('ca.status_cleared')}</span>`;
      }

      // ── Gem info cell ─────────────────────────────────────────────────────
      const gemTypeLabel = isFinancial ? i18n.t('rp.gem_type_fin') : i18n.t('rp.gem_type_meas');
      const alarmLabel = isAlarmOn ? i18n.t('rp.alarm_on') : i18n.t('rp.alarm_off');
      const infoCell = `<div style="font-weight:700;font-size:12px">${i18n.t('gn.gem_badge', { n: String(gem.gem_index).padStart(2, '0') })} ${gem.name}</div>
        <div style="font-size:10px;color:#888;margin-top:2px">${gemTypeLabel} · ${fmtFreqI18n(gem)}</div>
        <div style="font-size:10px;color:#aaa">${alarmLabel}</div>`;

      let goalCell: string;
      let actualCell: string;
      let creditsCell: string;
      let netCell: string;
      let loggedAtCell: string;

      if (isFinancial) {
        // ── Goal (plan) ────────────────────────────────────────────────────
        const planAmt = gem.amount ?? 0;
        const planQty = gem.quantity ?? 1;
        const planPenalty = gem.penalty_amount ?? 0;
        goalCell = `<div style="font-size:11px;color:#555"><span style="color:#999;font-size:9px;text-transform:uppercase">${i18n.t('rp.plan')}:</span></div>
          <div style="font-size:11px">₹${fmt2dp(planAmt, locale)}</div>
          <div style="font-size:10px;color:#888">${i18n.t('rp.col_qty')}: ${planQty % 1 === 0 ? planQty : planQty.toFixed(2)}</div>
          ${planPenalty > 0 ? `<div style="font-size:10px;color:#dc2626">${i18n.t('rp.col_penalty')}: ₹${fmt2dp(planPenalty, locale)}</div>` : ''}`;

        // ── Actual (execution) ─────────────────────────────────────────────
        if (statusLog?.log_status === 'completed') {
          const actAmt = statusLog.amount ?? 0;
          const actQty = statusLog.quantity ?? 0;
          const actPenalty = statusLog.penalty_amount ?? 0;
          const actAdj = statusLog.adjustment ?? 0;
          actualCell = `<div style="font-size:13px;color:#16a34a;font-weight:700">₹${fmt2dp(actAmt, locale)}</div>
            ${actQty > 0 ? `<div style="font-size:10px;color:#555">${i18n.t('rp.col_qty')}: ${actQty % 1 === 0 ? actQty : actQty.toFixed(2)}</div>` : ''}
            ${actPenalty !== 0 ? `<div style="font-size:10px;color:#dc2626">${i18n.t('rp.col_penalty')}: ₹${fmt2dp(Math.abs(actPenalty), locale)}</div>` : ''}
            ${actAdj !== 0 ? `<div style="font-size:10px;color:#888">adj: ${actAdj >= 0 ? '+' : ''}${fmt2dp(actAdj, locale)}</div>` : ''}`;
        } else if (statusLog?.log_status === 'missed') {
          const penQty = statusLog.penalty_quantity ?? 0;
          const penAmt = statusLog.penalty_amount ?? 0;
          actualCell = `<div style="font-size:11px;color:#dc2626;font-weight:700">${i18n.t('ca.status_missed')}</div>
            ${penAmt !== 0 ? `<div style="font-size:10px;color:#dc2626">${i18n.t('rp.col_penalty')}: ₹${fmt2dp(Math.abs(penAmt), locale)}</div>` : ''}
            ${penQty > 0 ? `<div style="font-size:10px;color:#888">${i18n.t('rp.col_qty')}: ${penQty}</div>` : ''}`;
        } else {
          actualCell = `<span style="color:#aaa;font-size:10px">—</span>`;
        }

        // ── Credits ────────────────────────────────────────────────────────
        const creditAmt = creditLog?.credit_amount ?? 0;
        creditsCell = creditAmt !== 0
          ? `<span style="color:#0891b2;font-weight:700">+₹${fmt2dp(Math.abs(creditAmt), locale)}</span>`
          : `<span style="color:#ccc">—</span>`;

        // ── Net (today: credits − expense − penalty) ───────────────────────
        const actExpense = statusLog?.log_status === 'completed' ? (statusLog.amount ?? 0) : 0;
        const actPenaltyNet = statusLog?.penalty_amount ?? 0;
        const net = creditAmt - actExpense - Math.abs(actPenaltyNet);
        if (statusLog || creditAmt !== 0) {
          const netColor = net >= 0 ? '#16a34a' : '#dc2626';
          netCell = `<span style="font-weight:700;color:${netColor}">${net >= 0 ? '+' : ''}₹${fmt2dp(net, locale)}</span>`;
        } else {
          netCell = `<span style="color:#ccc">—</span>`;
        }

        // ── Logged at ──────────────────────────────────────────────────────
        loggedAtCell = statusLog?.created_at
          ? `<span style="font-size:10px;color:#555">${fmtTimeOnly(statusLog.created_at)}</span>
            ${creditLog?.created_at ? `<div style="font-size:10px;color:#0891b2">${i18n.t('ca.status_credit')}: ${fmtTimeOnly(creditLog.created_at)}</div>` : ''}`
          : `<span style="color:#ccc;font-size:10px">—</span>`;

      } else {
        // ── Measurement gem ────────────────────────────────────────────────
        const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default');
        const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
        const ch1Enabled = (gem.ch1_enabled ?? 0) !== 0;
        const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;

        // Goal: targets
        const ch1Target = (gem as any).ch1_target;
        const ch2Target = (gem as any).ch2_target;
        goalCell = '';
        if (ch1Enabled && ch1Target && Number(ch1Target) > 0) {
          goalCell += `<div style="font-size:11px;color:#d97706">${ch1Label} ${i18n.t('ca.meas_target')}: ${ch1Target}</div>`;
        }
        if (ch2Enabled && ch2Target && Number(ch2Target) > 0) {
          goalCell += `<div style="font-size:11px;color:#0369a1">${ch2Label} ${i18n.t('ca.meas_target')}: ${ch2Target}</div>`;
        }
        if (!goalCell) goalCell = `<span style="color:#ccc">—</span>`;

        // Actual readings
        if (statusLog?.log_status === 'completed') {
          const v1 = statusLog.val1 ?? 0;
          const v2 = statusLog.val2 ?? 0;
          actualCell = '';
          if (ch1Enabled && v1 !== 0) actualCell += `<div style="font-size:12px;color:#f59e0b;font-weight:700">${ch1Label}: ${v1 % 1 === 0 ? v1 : v1.toFixed(2)}</div>`;
          if (ch2Enabled && v2 !== 0) actualCell += `<div style="font-size:12px;color:#0891b2;font-weight:700">${ch2Label}: ${v2 % 1 === 0 ? v2 : v2.toFixed(2)}</div>`;
          if (!actualCell) actualCell = `<span style="color:#16a34a;font-size:11px">${i18n.t('ca.status_done')}</span>`;
        } else if (statusLog?.log_status === 'missed') {
          actualCell = `<span style="color:#dc2626;font-size:11px">${i18n.t('ca.status_missed')}</span>`;
        } else {
          actualCell = `<span style="color:#aaa;font-size:10px">—</span>`;
        }

        // Credits
        const creditAmt = creditLog?.credit_amount ?? 0;
        creditsCell = creditAmt !== 0
          ? `<span style="color:#0891b2;font-weight:700">+${creditAmt % 1 === 0 ? creditAmt : creditAmt.toFixed(2)}</span>`
          : `<span style="color:#ccc">—</span>`;

        // Net = credits only for measurement
        netCell = creditAmt !== 0
          ? `<span style="color:#0891b2;font-weight:700">+${creditAmt % 1 === 0 ? creditAmt : creditAmt.toFixed(2)}</span>`
          : `<span style="color:#ccc">—</span>`;

        loggedAtCell = statusLog?.created_at
          ? `<span style="font-size:10px;color:#555">${fmtTimeOnly(statusLog.created_at)}</span>
            ${creditLog?.created_at ? `<div style="font-size:10px;color:#0891b2">${i18n.t('ca.status_credit')}: ${fmtTimeOnly(creditLog.created_at)}</div>` : ''}`
          : `<span style="color:#ccc;font-size:10px">—</span>`;
      }

      return `<tr style="${rowStyle}">
          <td style="text-align:center;vertical-align:middle;width:72px">${statusBadge}</td>
          <td style="vertical-align:top;width:160px">${infoCell}</td>
          <td style="vertical-align:top;width:115px">${goalCell}</td>
          <td style="vertical-align:top;width:115px">${actualCell}</td>
          <td style="text-align:center;vertical-align:top;width:72px">${creditsCell}</td>
          <td style="text-align:center;vertical-align:top;width:72px">${netCell}</td>
          <td style="vertical-align:top">${loggedAtCell}</td>
        </tr>`;
    }).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 20px; max-width: 920px; margin: 0 auto; font-size: 12px; line-height: 1.4; }
  .hdr { background: linear-gradient(135deg, ${theme.gradientStart}cc, ${theme.gradientStart}); color: white; padding: 18px 22px; border-radius: 12px; margin-bottom: 18px; }
  .hdr .app-tag { font-size: 10px; opacity: .65; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px; }
  .hdr h1 { margin: 0 0 3px; font-size: 20px; font-weight: 800; }
  .hdr .sub { font-size: 13px; opacity: .85; }
  .hdr .ts { font-size: 10px; opacity: .55; margin-top: 6px; }
  .sumbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
  .scard { background: #f8f8f8; padding: 10px 12px; border-radius: 8px; flex: 1; min-width: 70px; text-align: center; }
  .scard-lbl { font-size: 9px; color: #888; text-transform: uppercase; letter-spacing: .5px; }
  .scard-val { font-size: 20px; font-weight: 800; color: #333; margin-top: 2px; }
  .sc-done .scard-val { color: #16a34a; }
  .sc-missed .scard-val { color: #dc2626; }
  .sc-unlogged .scard-val { color: #d97706; }
  .sc-exec .scard-val { color: #0891b2; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #1a1a1a; color: white; padding: 7px 9px; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .5px; }
  td { padding: 7px 9px; border-bottom: 1px solid #eee; vertical-align: top; }
  .badge { display: inline-block; padding: 3px 7px; border-radius: 10px; font-size: 9px; font-weight: 700; white-space: nowrap; }
  .badge-done { background: #22c55e20; color: #16a34a; border: 1px solid #22c55e50; }
  .badge-missed { background: #ef444420; color: #dc2626; border: 1px solid #ef444450; }
  .badge-unlogged { background: #f59e0b20; color: #d97706; border: 1px solid #f59e0b50; }
  .badge-cleared { background: #88888820; color: #888; border: 1px solid #88888850; }
  .footer { margin-top: 30px; padding: 10px 0 4px; border-top: 2px solid #ddd; font-size: 10px; color: #888; text-align: center; line-height: 1.8; }
  .footer strong { color: #555; }
</style>
</head><body>

<div class="hdr">
  <div class="app-tag">${i18n.t('gn.app_name')} — ${i18n.t('rp.today_report')}</div>
  <h1>${house?.name ?? i18n.t('gn.house_badge', { n: String(houseId).padStart(2, '0') })}</h1>
  <div class="sub">${todayFormatted}</div>
  <div class="ts">${i18n.t('rp.generated')}: ${timestamp}</div>
</div>

<div class="sumbar">
  <div class="scard"><div class="scard-lbl">${i18n.t('rp.scheduled')}</div><div class="scard-val">${totalCount}</div></div>
  <div class="scard sc-done"><div class="scard-lbl">${i18n.t('ca.status_done')}</div><div class="scard-val">${doneCount}</div></div>
  <div class="scard sc-missed"><div class="scard-lbl">${i18n.t('ca.status_missed')}</div><div class="scard-val">${missedCount}</div></div>
  <div class="scard sc-unlogged"><div class="scard-lbl">${i18n.t('rp.unlogged')}</div><div class="scard-val">${unloggedCount}</div></div>
  <div class="scard sc-exec"><div class="scard-lbl">${i18n.t('rp.exec_pct')}</div><div class="scard-val">${executionPct}%</div></div>
</div>

<table>
  <thead>
    <tr>
      <th>${i18n.t('dp.status')}</th>
      <th>${i18n.t('rp.col_gem_name')}</th>
      <th>${i18n.t('rp.plan')}</th>
      <th>${i18n.t('fa.tbl_logged')}</th>
      <th>${i18n.t('rp.col_credits')}</th>
      <th>${i18n.t('rp.net_today')}</th>
      <th>${i18n.t('rp.logged_at_time')}</th>
    </tr>
  </thead>
  <tbody>
    ${gemRows || `<tr><td colspan="7" style="text-align:center;color:#888;padding:20px">${i18n.t('rp.no_events_today')}</td></tr>`}
  </tbody>
</table>

<div class="footer">
  Tracked with <strong>${i18n.t('gn.app_name')}</strong> &nbsp;|&nbsp; ${i18n.t('rp.footer_download', { appName: i18n.t('gn.app_name') })}<br/>
  <span>${i18n.t('rp.pdf_exported', { date: timestamp })}</span>
</div>
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `${house?.name ?? ''} — ${i18n.t('rp.today_report')}`,
      });
      return { success: true, message: `Daily report exported: ${doneCount}/${totalCount} done (${executionPct}%).` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e?.message ?? 'Unknown error'}` };
  }
}
