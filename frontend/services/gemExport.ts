import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay } from 'date-fns';
import { getGem, getHouse, getLogsForGem, getLogsForRange, getAudit, Gem, House, GemLog, AuditEntry } from './database';
import { THEMES } from '../constants/Themes';
import i18n from '../i18n/index';

// Get the current locale for formatting dates and numbers
function getCurrentLocale(): string {
  const lang = i18n.language;
  const localeMap: Record<string, string> = {
    en: 'en-IN', hi: 'hi-IN', zh: 'zh-CN', es: 'es-ES', ar: 'ar-SA',
    fr: 'fr-FR', bn: 'bn-IN', pt: 'pt-BR', ru: 'ru-RU', de: 'de-DE',
    ja: 'ja-JP', ko: 'ko-KR', te: 'te-IN', ta: 'ta-IN', mr: 'mr-IN',
  };
  return localeMap[lang] || 'en-IN';
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatFrequency(gem: Gem): string {
  if (gem.frequency === 'select_days' && gem.frequency_details) {
    return gem.frequency_details.split(',').map(d => DAY_NAMES[Number(d)]).filter(Boolean).join(', ');
  }
  const freq = gem.frequency || 'daily';
  return freq.charAt(0).toUpperCase() + freq.slice(1);
}

function formatDateTime(tsOrStr: number | string): string {
  const d = typeof tsOrStr === 'number' ? new Date(tsOrStr) : new Date(String(tsOrStr));
  if (isNaN(d.getTime())) return String(tsOrStr);
  const locale = getCurrentLocale();
  const dateLabel = d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
  const h = d.getHours(); const m = d.getMinutes();
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${dateLabel}, ${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

interface ExportResult {
  success: boolean;
  message: string;
}

// ============================================================
// EXPORT INDIVIDUAL GEM (Intent + Logs + Audit)
// ============================================================
export async function exportGemPDF(gemId: number): Promise<ExportResult> {
  try {
    const gem = await getGem(gemId);
    if (!gem) return { success: false, message: 'Gem not found.' };
    
    const house = await getHouse(gem.house_id);
    const theme = THEMES[house?.theme_index ?? 0];
    const logs = await getLogsForGem(gemId);
    const audits = await getAudit(gemId);
    const locale = getCurrentLocale();
    const timestamp = new Date().toLocaleString(locale);

    // Calculate totals
    const completedLogs = logs.filter(l => l.status === 'completed');
    const missedLogs = logs.filter(l => l.status === 'missed');
    const totalLogged = logs.reduce((s, l) => s + l.amount, 0);
    const lifetimeTotal = totalLogged + gem.legacy_balance;

    // Build log rows
    const logRows = logs.slice(0, 50).map(l => `
      <tr>
        <td>${l.date}</td>
        <td><span class="status-${l.status ?? 'unknown'}">${(l.status || 'unknown').toUpperCase()}</span></td>
        <td>₹${l.amount.toLocaleString(locale, { maximumFractionDigits: 2 })}</td>
        <td>${l.quantity || '-'}</td>
        <td>${l.notes || '-'}</td>
      </tr>
    `).join('');

    // Build audit rows
    const auditRows = audits.slice(0, 20).map(a => `
      <tr>
        <td>${formatDateTime(a.timestamp)}</td>
        <td>${a.action}</td>
        <td>${a.details}</td>
      </tr>
    `).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 24px; max-width: 800px; margin: 0 auto; }
  .header { background: linear-gradient(135deg, ${theme.gradientStart}, ${theme.gradientEnd}); color: white; padding: 20px; border-radius: 12px; margin-bottom: 20px; }
  .header h1 { margin: 0 0 4px 0; font-size: 22px; }
  .header .gem-index { font-size: 14px; opacity: 0.8; }
  .header .amount { font-size: 20px; font-weight: bold; color: ${theme.accent}; margin-top: 8px; }
  .section { margin-bottom: 24px; }
  .section h2 { font-size: 14px; color: #555; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px; border-bottom: 2px solid #eee; padding-bottom: 6px; }
  .stats { display: flex; gap: 16px; flex-wrap: wrap; }
  .stat-card { background: #f8f8f8; padding: 14px; border-radius: 8px; min-width: 120px; }
  .stat-label { font-size: 11px; color: #888; text-transform: uppercase; }
  .stat-value { font-size: 18px; font-weight: bold; color: #333; margin-top: 4px; }
  .intent-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .intent-item { background: #f5f5f5; padding: 10px 14px; border-radius: 6px; }
  .intent-label { font-size: 10px; color: #888; text-transform: uppercase; }
  .intent-value { font-size: 14px; font-weight: 600; color: #333; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #1a1a1a; color: white; padding: 8px 10px; text-align: left; font-size: 10px; text-transform: uppercase; }
  td { padding: 8px 10px; border-bottom: 1px solid #eee; }
  tr:nth-child(even) { background: #f9f9f9; }
  .status-completed { background: #22c55e20; color: #16a34a; padding: 2px 8px; border-radius: 10px; font-size: 9px; font-weight: bold; }
  .status-missed { background: #ef444420; color: #dc2626; padding: 2px 8px; border-radius: 10px; font-size: 9px; font-weight: bold; }
  .footer { margin-top: 30px; padding-top: 12px; border-top: 2px solid #ddd; font-size: 10px; color: #888; text-align: center; }
</style></head><body>
<div class="header">
  <div class="gem-index">Gem #${String(gem.gem_index).padStart(2, '0')} · ${house?.name || 'Unknown House'}</div>
  <h1>${gem.name}</h1>
  <div class="amount">₹${gem.amount.toLocaleString(locale, { minimumFractionDigits: 2 })} / ${formatFrequency(gem)}</div>
</div>

<div class="section">
  <h2>Summary</h2>
  <div class="stats">
    <div class="stat-card">
      <div class="stat-label">Total Logged</div>
      <div class="stat-value">₹${totalLogged.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Legacy Balance</div>
      <div class="stat-value">₹${gem.legacy_balance.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Lifetime Total</div>
      <div class="stat-value">₹${lifetimeTotal.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Done / Missed</div>
      <div class="stat-value">${completedLogs.length} / ${missedLogs.length}</div>
    </div>
  </div>
</div>

<div class="section">
  <h2>Original Intent</h2>
  <div class="intent-grid">
    <div class="intent-item"><div class="intent-label">Base Amount</div><div class="intent-value">₹${gem.amount.toLocaleString(locale, { minimumFractionDigits: 2 })}</div></div>
    <div class="intent-item"><div class="intent-label">Quantity</div><div class="intent-value">${gem.quantity ?? 1}${gem.unit_label ? ` ${gem.unit_label}` : ''}</div></div>
    <div class="intent-item"><div class="intent-label">Frequency</div><div class="intent-value">${formatFrequency(gem)}</div></div>
    <div class="intent-item"><div class="intent-label">Start Date</div><div class="intent-value">${gem.start_date || 'Not set'}</div></div>
    <div class="intent-item"><div class="intent-label">Status</div><div class="intent-value">${(gem.status || 'active').toUpperCase()}</div></div>
    <div class="intent-item"><div class="intent-label">Penalty</div><div class="intent-value">₹${(gem.penalty_amount ?? 0).toLocaleString(locale)} × ${gem.penalty_quantity ?? 0}</div></div>
  </div>
</div>

<div class="section">
  <h2>Log History (Last 50)</h2>
  ${logs.length > 0 ? `
  <table>
    <tr><th>Date</th><th>Status</th><th>Amount</th><th>Qty</th><th>Notes</th></tr>
    ${logRows}
  </table>` : '<p style="color:#888;">No logs recorded yet.</p>'}
</div>

<div class="section">
  <h2>Audit Trail (Last 20)</h2>
  ${audits.length > 0 ? `
  <table>
    <tr><th>Timestamp</th><th>Action</th><th>Details</th></tr>
    ${auditRows}
  </table>` : '<p style="color:#888;">No audit events.</p>'}
</div>

<div class="footer">
  GemsLogVault — Gem Export · Generated: ${timestamp}
</div>
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Export ${gem.name}` });
      return { success: true, message: `Gem "${gem.name}" exported successfully.` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e.message}` };
  }
}

// ============================================================
// EXPORT MONTHLY CALENDAR LOGS
// ============================================================
export async function exportMonthlyCalendarPDF(gemId: number, year: number, month: number): Promise<ExportResult> {
  try {
    const gem = await getGem(gemId);
    if (!gem) return { success: false, message: 'Gem not found.' };
    
    const house = await getHouse(gem.house_id);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();
    const timestamp = new Date().toLocaleString(locale);

    // Get the month date range
    const monthDate = new Date(year, month - 1, 1);
    const monthStart = startOfMonth(monthDate);
    const monthEnd = endOfMonth(monthDate);
    const monthName = format(monthDate, 'MMMM yyyy');

    // Get all days in the month
    const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
    
    // Get logs for the month
    const logs = await getLogsForRange(gemId, format(monthStart, 'yyyy-MM-dd'), format(monthEnd, 'yyyy-MM-dd'));
    const logsMap = new Map<string, GemLog>();
    logs.forEach(l => logsMap.set(l.date, l));

    // Calculate month stats
    const completedCount = logs.filter(l => l.status === 'completed').length;
    const missedCount = logs.filter(l => l.status === 'missed').length;
    const totalAmount = logs.reduce((s, l) => s + l.amount, 0);

    // Build calendar grid
    const firstDayOfWeek = getDay(monthStart);
    let calendarCells = '';
    
    // Empty cells for days before the month starts
    for (let i = 0; i < firstDayOfWeek; i++) {
      calendarCells += '<td class="empty"></td>';
    }
    
    // Days of the month
    let cellCount = firstDayOfWeek;
    for (const day of days) {
      const dateStr = format(day, 'yyyy-MM-dd');
      const log = logsMap.get(dateStr);
      const dayNum = format(day, 'd');
      
      let cellClass = 'day';
      let content = `<div class="day-num">${dayNum}</div>`;
      
      if (log) {
        cellClass += ` ${log.status}`;
        content += `<div class="day-amount">₹${log.amount.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>`;
      }
      
      calendarCells += `<td class="${cellClass}">${content}</td>`;
      cellCount++;
      
      if (cellCount % 7 === 0 && day !== days[days.length - 1]) {
        calendarCells += '</tr><tr>';
      }
    }
    
    // Empty cells to complete the last row
    while (cellCount % 7 !== 0) {
      calendarCells += '<td class="empty"></td>';
      cellCount++;
    }

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 24px; max-width: 800px; margin: 0 auto; }
  .header { background: linear-gradient(135deg, ${theme.gradientStart}, ${theme.gradientEnd}); color: white; padding: 20px; border-radius: 12px; margin-bottom: 20px; text-align: center; }
  .header h1 { margin: 0; font-size: 24px; }
  .header .subtitle { font-size: 14px; opacity: 0.8; margin-top: 4px; }
  .stats { display: flex; justify-content: center; gap: 20px; margin: 20px 0; }
  .stat { background: #f5f5f5; padding: 12px 20px; border-radius: 8px; text-align: center; }
  .stat-label { font-size: 10px; color: #888; text-transform: uppercase; }
  .stat-value { font-size: 18px; font-weight: bold; margin-top: 2px; }
  .stat-value.done { color: #16a34a; }
  .stat-value.missed { color: #dc2626; }
  .calendar { width: 100%; border-collapse: collapse; margin-top: 20px; }
  .calendar th { background: #333; color: white; padding: 10px; font-size: 12px; text-transform: uppercase; }
  .calendar td { border: 1px solid #ddd; padding: 8px; height: 60px; vertical-align: top; width: 14.28%; }
  .calendar .empty { background: #f8f8f8; }
  .calendar .day { background: white; }
  .calendar .day.completed { background: #dcfce7; }
  .calendar .day.missed { background: #fee2e2; }
  .day-num { font-weight: bold; font-size: 14px; color: #333; }
  .day-amount { font-size: 11px; color: #555; margin-top: 4px; }
  .log-list { margin-top: 30px; }
  .log-list h2 { font-size: 14px; color: #555; text-transform: uppercase; letter-spacing: 1px; border-bottom: 2px solid #eee; padding-bottom: 6px; }
  .log-item { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #eee; font-size: 12px; }
  .log-date { font-weight: 600; }
  .log-status { padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: bold; }
  .log-status.completed { background: #dcfce7; color: #16a34a; }
  .log-status.missed { background: #fee2e2; color: #dc2626; }
  .footer { margin-top: 30px; padding-top: 12px; border-top: 2px solid #ddd; font-size: 10px; color: #888; text-align: center; }
</style></head><body>
<div class="header">
  <h1>${monthName}</h1>
  <div class="subtitle">${gem.name} · Gem #${String(gem.gem_index).padStart(2, '0')}</div>
</div>

<div class="stats">
  <div class="stat"><div class="stat-label">Done</div><div class="stat-value done">${completedCount}</div></div>
  <div class="stat"><div class="stat-label">Missed</div><div class="stat-value missed">${missedCount}</div></div>
  <div class="stat"><div class="stat-label">Total</div><div class="stat-value">₹${totalAmount.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
</div>

<table class="calendar">
  <tr>
    <th>Sun</th><th>Mon</th><th>Tue</th><th>Wed</th><th>Thu</th><th>Fri</th><th>Sat</th>
  </tr>
  <tr>${calendarCells}</tr>
</table>

<div class="log-list">
  <h2>Log Details</h2>
  ${logs.length > 0 ? logs.map(l => `
    <div class="log-item">
      <span class="log-date">${l.date}</span>
      <span class="log-status ${l.status ?? 'unknown'}">${(l.status || 'unknown').toUpperCase()}</span>
      <span>₹${l.amount.toLocaleString(locale, { maximumFractionDigits: 2 })}</span>
      <span>${l.notes || '-'}</span>
    </div>
  `).join('') : '<p style="color:#888;">No logs for this month.</p>'}
</div>

<div class="footer">
  GemsLogVault — Monthly Calendar Export · Generated: ${timestamp}
</div>
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${gem.name} - ${monthName}` });
      return { success: true, message: `${monthName} calendar exported successfully.` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e.message}` };
  }
}

// ============================================================
// CAPTURE VIEW AS IMAGE AND SHARE
// ============================================================
export async function captureAndShareImage(
  viewRef: React.RefObject<any>,
  filename: string
): Promise<ExportResult> {
  try {
    if (!viewRef.current) {
      return { success: false, message: 'No view to capture.' };
    }

    // Capture the view as an image
    const uri = await captureRef(viewRef, {
      format: 'png',
      quality: 1,
    });

    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { 
        mimeType: 'image/png', 
        dialogTitle: `Share ${filename}` 
      });
      return { success: true, message: 'Image shared successfully.' };
    }
    return { success: true, message: `Image saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Capture failed: ${e.message}` };
  }
}

// ============================================================
// EXPORT ANALYTICS CHART AS PDF
// ============================================================
export async function exportAnalyticsPDF(
  gemId: number,
  chartData: { sparkline: { date: string; amount: number; label: string }[]; trend: number[] },
  stats: { thisMonth: number; lastMonth: number; totalLogged: number; legacyBalance: number }
): Promise<ExportResult> {
  try {
    const gem = await getGem(gemId);
    if (!gem) return { success: false, message: 'Gem not found.' };
    
    const house = await getHouse(gem.house_id);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();
    const timestamp = new Date().toLocaleString(locale);
    
    const lifetimeTotal = stats.totalLogged + stats.legacyBalance;
    const changePercent = stats.lastMonth > 0 
      ? Math.round(((stats.thisMonth - stats.lastMonth) / stats.lastMonth) * 100)
      : 0;

    // Build sparkline SVG
    const sparklineMax = Math.max(...chartData.sparkline.map(d => d.amount), 1);
    const sparklinePoints = chartData.sparkline.map((d, i) => {
      const x = (i / 6) * 280 + 10;
      const y = 50 - (d.amount / sparklineMax) * 40;
      return `${x},${y}`;
    }).join(' ');

    // Build trend line SVG
    const trendMax = Math.max(...chartData.trend, 1);
    const trendPoints = chartData.trend.map((v, i) => {
      const x = (i / 29) * 280 + 10;
      const y = 50 - (v / trendMax) * 40;
      return `${x},${y}`;
    }).join(' ');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: -apple-system, Arial, sans-serif; color: #111; padding: 24px; max-width: 800px; margin: 0 auto; }
  .header { background: linear-gradient(135deg, ${theme.gradientStart}, ${theme.gradientEnd}); color: white; padding: 20px; border-radius: 12px; margin-bottom: 20px; }
  .header h1 { margin: 0 0 4px 0; font-size: 22px; }
  .header .subtitle { font-size: 14px; opacity: 0.8; }
  .section { margin-bottom: 24px; background: #f8f8f8; padding: 20px; border-radius: 10px; }
  .section h2 { font-size: 14px; color: #555; text-transform: uppercase; letter-spacing: 1px; margin: 0 0 16px 0; }
  .stats { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 20px; }
  .stat-card { background: white; padding: 16px; border-radius: 8px; min-width: 140px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
  .stat-label { font-size: 11px; color: #888; text-transform: uppercase; }
  .stat-value { font-size: 22px; font-weight: bold; color: #333; margin-top: 4px; }
  .stat-change { font-size: 12px; margin-top: 4px; }
  .stat-change.up { color: #16a34a; }
  .stat-change.down { color: #dc2626; }
  .chart-container { background: white; padding: 16px; border-radius: 8px; margin-top: 16px; }
  .chart-title { font-size: 12px; color: #666; margin-bottom: 12px; font-weight: 600; }
  .sparkline-labels { display: flex; justify-content: space-between; font-size: 10px; color: #888; margin-top: 8px; }
  .footer { margin-top: 30px; padding-top: 12px; border-top: 2px solid #ddd; font-size: 10px; color: #888; text-align: center; }
</style></head><body>
<div class="header">
  <div class="subtitle">Analytics Report · Gem #${String(gem.gem_index).padStart(2, '0')}</div>
  <h1>${gem.name}</h1>
</div>

<div class="section">
  <h2>Financial Summary</h2>
  <div class="stats">
    <div class="stat-card">
      <div class="stat-label">This Month</div>
      <div class="stat-value">₹${stats.thisMonth.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
      ${changePercent !== 0 ? `<div class="stat-change ${changePercent > 0 ? 'up' : 'down'}">${changePercent > 0 ? '↑' : '↓'} ${Math.abs(changePercent)}% vs last month</div>` : ''}
    </div>
    <div class="stat-card">
      <div class="stat-label">Last Month</div>
      <div class="stat-value">₹${stats.lastMonth.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Total Logged</div>
      <div class="stat-value">₹${stats.totalLogged.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Lifetime Total</div>
      <div class="stat-value">₹${lifetimeTotal.toLocaleString(locale, { maximumFractionDigits: 0 })}</div>
    </div>
  </div>
</div>

<div class="section">
  <h2>7-Day Activity</h2>
  <div class="chart-container">
    <svg width="300" height="60" viewBox="0 0 300 60">
      <polyline points="${sparklinePoints}" fill="none" stroke="${theme.accent}" stroke-width="2"/>
      ${chartData.sparkline.map((d, i) => {
        const x = (i / 6) * 280 + 10;
        const y = 50 - (d.amount / sparklineMax) * 40;
        return `<circle cx="${x}" cy="${y}" r="3" fill="${theme.accent}"/>`;
      }).join('')}
    </svg>
    <div class="sparkline-labels">
      ${chartData.sparkline.map(d => `<span>${d.label}</span>`).join('')}
    </div>
  </div>
</div>

<div class="section">
  <h2>30-Day Trend</h2>
  <div class="chart-container">
    <svg width="300" height="60" viewBox="0 0 300 60">
      <polyline points="${trendPoints}" fill="none" stroke="${theme.gradientStart}" stroke-width="2"/>
    </svg>
  </div>
</div>

<div class="footer">
  GemsLogVault — Analytics Export · Generated: ${timestamp}
</div>
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${gem.name} Analytics` });
      return { success: true, message: 'Analytics exported successfully.' };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e.message}` };
  }
}
