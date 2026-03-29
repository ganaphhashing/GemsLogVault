import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay } from 'date-fns';
import { getGem, getHouse, getLogsForGem, getLogsForRange, getAudit, GemLog } from './database';
import { THEMES } from '../constants/Themes';
import i18n from '../i18n/index';
import { isDateSkipped, buildScheduleSummary } from '../utils/scheduleUtils';

// ── Types ────────────────────────────────────────────────────────────────────
interface ExportResult { success: boolean; message: string; }

// ── Locale helpers ───────────────────────────────────────────────────────────
function getCurrentLocale(): string {
  const lang = i18n.language;
  const map: Record<string, string> = {
    en: 'en-IN', hi: 'hi-IN', zh: 'zh-CN', es: 'es-ES', ar: 'ar-SA',
    fr: 'fr-FR', bn: 'bn-IN', pt: 'pt-BR', ru: 'ru-RU', de: 'de-DE',
    ja: 'ja-JP', ko: 'ko-KR', te: 'te-IN', ta: 'ta-IN', mr: 'mr-IN',
  };
  return map[lang] || 'en-IN';
}

/** Safe: formats YYYY-MM-DD log_date — never returns "undefined" */
function fmtLogDate(logDate: string | undefined | null, locale: string): string {
  if (!logDate) return '—';
  const p = logDate.split('-');
  if (p.length !== 3) return logDate;
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (isNaN(d.getTime())) return logDate;
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Safe: formats Unix ms timestamp to 12h string — never returns "undefined" */
function fmtTs(ts: number | undefined | null, locale: string): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '—';
  const h = d.getHours(); const m = d.getMinutes();
  const period = h >= 12 ? 'PM' : 'AM'; const h12 = h % 12 || 12;
  return `${d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}, ${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/** Returns localized entry type label with universal symbol — uses correct log_status field */
function entryLabel(log: GemLog): string {
  if ((log.log_type ?? 'status') === 'credit') return `● ${i18n.t('ca.status_credit')}`;
  if (log.log_status === 'completed') return `✓ ${i18n.t('ca.status_done')}`;
  if (log.log_status === 'missed') return `✗ ${i18n.t('ca.status_missed')}`;
  if (log.log_status === 'system') return i18n.t('ca.status_event');
  if (log.log_status === 'cleared' && Math.abs(log.amount ?? 0) > 0) return `— ${i18n.t('ca.off_day_txn')}`;
  return i18n.t('ca.status_cleared');
}

/** Returns CSS badge class for entry type */
function badgeCls(log: GemLog): string {
  if ((log.log_type ?? 'status') === 'credit') return 'credit';
  if (log.log_status === 'completed') return 'done';
  if (log.log_status === 'missed') return 'missed';
  if (log.log_status === 'system') return 'event';
  return 'cleared';
}

// ── Snapshot Backfill (in-memory, for exports) ────────────────────────────────
/**
 * Computes balance_snapshot and credit_snapshot for ALL logs in-memory.
 * This handles both old logs (null snapshots) and ensures consistent values
 * for the report export regardless of when the logs were originally created.
 * Mutates the GemLog objects in-place — call once per export function.
 */
function computeSnapshotsInMemory(allLogs: GemLog[], legacyBal: number, legacyCreditBal: number): void {
  const statusLogs = allLogs
    .filter(l => (l.log_type ?? 'status') !== 'credit')
    .sort((a, b) => a.log_date.localeCompare(b.log_date));
  const creditLogs = allLogs
    .filter(l => (l.log_type ?? 'status') === 'credit')
    .sort((a, b) => a.log_date.localeCompare(b.log_date));

  let runBal = legacyBal;
  for (const l of statusLogs) {
    // Use signed amounts: positive = adds to outstanding, negative = credit/reversal
    if (l.log_status === 'completed') {
      runBal += l.amount ?? 0;
    } else if ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0) {
      runBal += l.amount ?? 0; // signed — negative amount means net credit on that day
    }
    l.balance_snapshot = runBal;
  }
  let runCred = legacyCreditBal;
  for (const l of creditLogs) {
    runCred += l.credit_amount ?? 0;
    l.credit_snapshot = runCred;
  }
}


function entryValueHtml(log: GemLog, locale: string, isFinancial: boolean = true, ch1Label?: string, ch2Label?: string): string {
  if ((log.log_type ?? 'status') === 'credit') {
    const c = log.credit_amount ?? 0;
    return `<span class="val-credit">● ${c >= 0 ? '+' : ''}${isFinancial ? '₹' : ''}${Math.abs(c).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;
  }
  if (log.log_status === 'system') return '<span class="val-neutral">—</span>';
  if (!isFinancial) {
    const lbl1 = ch1Label || i18n.t('ca.channel_1_default');
    const lbl2 = ch2Label || i18n.t('ca.channel_2_default');
    const parts = [];
    if ((log.val1 ?? 0) !== 0) parts.push(`<span class="val-done">${lbl1}: ${log.val1}</span>`);
    if ((log.val2 ?? 0) !== 0) parts.push(`<span style="color:#0891b2;font-weight:700">${lbl2}: ${log.val2}</span>`);
    return parts.length > 0 ? parts.join(' &nbsp;|&nbsp; ') : '<span class="val-neutral">—</span>';
  }
  const a = log.amount ?? 0;
  const qty = log.quantity ?? 0;
  const cls = log.log_status === 'completed' ? 'val-done' : log.log_status === 'cleared' ? 'val-offday' : 'val-missed';
  // For missed/cleared: show absolute value (amount owed/due or off-day transaction)
  const qtyStr = (qty > 0 && log.log_status === 'completed')
    ? ` <span style="color:#888;font-size:10px">×${qty % 1 === 0 ? qty : qty.toFixed(2)}</span>`
    : '';
  return `<span class="${cls}">${log.log_status === 'cleared' ? '+' : ''}₹${Math.abs(a).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>${qtyStr}`;
}

/** Builds interleaved log list sorted by log_date DESC, created_at DESC (mirrors app display) */
function buildInterleavedLedger(statusLogs: GemLog[], creditLogs: GemLog[]): GemLog[] {
  return [...statusLogs, ...creditLogs]
    .filter(l => l.log_status !== 'system')
    .sort((a, b) => {
      if (b.log_date !== a.log_date) return b.log_date.localeCompare(a.log_date);
      return (b.created_at ?? 0) - (a.created_at ?? 0);
    });
}

/** Locale-aware day name array starting from Sunday (0) to Saturday (6) */
function localeDayNames(style: 'short' | 'narrow' | 'long' = 'short'): string[] {
  const locale = i18n.language || 'en';
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 7 + i); // 2024-01-07 is Sunday
    return new Intl.DateTimeFormat(locale, { weekday: style }).format(d);
  });
}

/** Localized frequency label */
function fmtFreq(gem: any): string {
  if (gem.frequency === 'select_days' && gem.frequency_details) {
    const days = localeDayNames('short');
    return gem.frequency_details.split(',').map((d: string) => days[Number(d)]).filter(Boolean).join(', ');
  }
  const fType = gem.frequency_type ?? gem.frequency ?? 'daily';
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

// ── Shared HTML Assets ────────────────────────────────────────────────────────

function sharedCSS(accentHex: string): string {
  return `
    body{font-family:-apple-system,Arial,sans-serif;color:#111;padding:24px;max-width:800px;margin:0 auto;font-size:13px;line-height:1.5}
    .header{background:linear-gradient(135deg,${accentHex}cc,${accentHex});color:white;padding:20px 24px;border-radius:12px;margin-bottom:24px}
    .header .app-tag{font-size:11px;opacity:.7;text-transform:uppercase;letter-spacing:1px;margin-bottom:6px}
    .header h1{margin:0 0 4px;font-size:22px;font-weight:800}
    .header .sub{font-size:13px;opacity:.85}
    .header .ts{font-size:11px;opacity:.6;margin-top:8px}
    .section{margin-bottom:28px}
    .section h2{font-size:11px;color:#555;text-transform:uppercase;letter-spacing:1px;margin:0 0 12px;padding-bottom:6px;border-bottom:2px solid #eee}
    .stats{display:flex;gap:12px;flex-wrap:wrap}
    .stat{background:#f8f8f8;padding:12px 16px;border-radius:8px;flex:1;min-width:100px}
    .stat-lbl{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:.5px}
    .stat-val{font-size:17px;font-weight:700;color:#333;margin-top:3px}
    table{width:100%;border-collapse:collapse;font-size:11px;margin-top:4px}
    th{background:#1a1a1a;color:white;padding:8px 10px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.5px}
    td{padding:8px 10px;border-bottom:1px solid #eee;vertical-align:middle}
    tr:nth-child(even){background:#f9f9f9}
    .badge{display:inline-block;padding:2px 8px;border-radius:10px;font-size:9px;font-weight:700;white-space:nowrap}
    .badge-done{background:#22c55e20;color:#16a34a;border:1px solid #22c55e50}
    .badge-missed{background:#ef444420;color:#dc2626;border:1px solid #ef444450}
    .badge-credit{background:#0891b220;color:#0891b2;border:1px solid #0891b250}
    .badge-event{background:#60a5fa20;color:#3b82f6;border:1px solid #60a5fa50}
    .badge-cleared{background:#88888820;color:#888;border:1px solid #88888850}
    .val-done{color:#16a34a;font-weight:700}
    .val-missed{color:#dc2626;font-weight:700}
    .val-offday{color:#2563eb;font-weight:700}
    .val-credit{color:#0891b2;font-weight:700}
    .val-neutral{color:#888}
    .bl-grid{width:100%;border-collapse:collapse}
    .bl-grid th{background:#0d4f6e;color:white;padding:8px 12px;font-size:10px;text-transform:uppercase}
    .bl-grid td{padding:9px 12px;border-bottom:1px solid #eee;font-size:12px}
    .bl-lbl{color:#555;font-weight:600}
    .bl-cr{color:#0891b2;font-weight:700;text-align:right}
    .bl-os{color:#333;font-weight:700;text-align:right}
    .net-row td{font-weight:800;font-size:13px}
    .net-pos td{background:#f0fdf4}
    .net-neg td{background:#fef2f2}
    .net-val{font-size:14px;font-weight:900}
    .nv-pos{color:#16a34a}
    .nv-neg{color:#dc2626}
    .cal-g{width:100%;border-collapse:collapse;margin-bottom:4px}
    .cal-g th{background:#333;color:white;padding:8px 4px;font-size:11px;text-align:center}
    .cal-g td{border:1px solid #ddd;padding:4px;height:50px;vertical-align:top;width:14.28%}
    .ce{background:#f8f8f8}
    .cdn{font-weight:700;font-size:12px;color:#333}
    .cda{font-size:10px;color:#555;margin-top:2px}
    .cdc{font-size:10px;color:#0891b2}
    .c-done{background:#f0fdf4;border-color:#22c55e80!important}
    .c-missed{background:#fef2f2;border-color:#ef444480!important}
    .c-skip{background:#f9fafb;border:1px dashed #d1d5db!important;opacity:0.75}
    .irow{display:flex;gap:16px;margin-top:8px;font-size:11px}
    .igrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .iitem{background:#f5f5f5;padding:10px 14px;border-radius:6px}
    .ilbl{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:.5px}
    .ival{font-size:13px;font-weight:600;color:#333;margin-top:2px}
    .fifo-note{background:#f5f5f5;border-left:3px solid #888;padding:8px 12px;font-size:11px;color:#666;margin-top:12px;border-radius:0 4px 4px 0}
    .footer{margin-top:40px;padding:14px 0 4px;border-top:2px solid #ddd;font-size:10px;color:#888;text-align:center;line-height:1.8}
    .footer strong{color:#555}
  `;
}

function footerHtml(timestamp: string): string {
  const appName = i18n.t('gn.app_name');
  const disclaimer = i18n.t('rp.report_disclaimer');
  return `
    <div style="margin-top:24px;padding:12px 16px;border:2px solid #dc2626;border-radius:6px;background:#fef2f2">
      <p style="margin:0 0 5px 0;font-size:10px;font-weight:900;color:#dc2626;letter-spacing:0.9px;text-transform:uppercase">DISCLAIMER</p>
      <p style="margin:0;font-size:10px;font-weight:700;color:#7f1d1d;line-height:1.65">${disclaimer}</p>
    </div>
    <div class="footer">
      Tracked with <strong>${appName}</strong> &nbsp;|&nbsp; ${i18n.t('rp.footer_download', { appName })}<br/>
      <span>${i18n.t('rp.pdf_exported', { date: timestamp })}</span>
    </div>`;
}

function balanceSheetHtml(
  cfCredits: number, cfOutstanding: number,
  periodCredits: number, periodOutstanding: number,
  totalCredits: number, totalOutstanding: number,
  netBalance: number, locale: string
): string {
  const fmt = (n: number) => `₹${Math.abs(n).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const netClass = netBalance >= 0 ? 'net-pos' : 'net-neg';
  const netValClass = netBalance >= 0 ? 'nv-pos' : 'nv-neg';
  return `
    <table class="bl-grid">
      <tr>
        <th style="width:45%"></th>
        <th style="text-align:right;color:#7dd3ea">${i18n.t('fa.label_credits')}</th>
        <th style="text-align:right">${i18n.t('fa.label_outstanding')}</th>
      </tr>
      <tr>
        <td class="bl-lbl">${i18n.t('fa.label_carried_forward')}</td>
        <td class="bl-cr">${fmt(cfCredits)}</td>
        <td class="bl-os">${fmt(cfOutstanding)}</td>
      </tr>
      <tr>
        <td class="bl-lbl">${i18n.t('fa.label_period')}</td>
        <td class="bl-cr">${periodCredits >= 0 ? '+' : '-'}${fmt(periodCredits)}</td>
        <td class="bl-os">${fmt(periodOutstanding)}</td>
      </tr>
      <tr>
        <td class="bl-lbl" style="font-weight:700">${i18n.t('fa.total')}</td>
        <td class="bl-cr" style="font-weight:800">${fmt(totalCredits)}</td>
        <td class="bl-os" style="font-weight:800">${fmt(totalOutstanding)}</td>
      </tr>
      <tr class="${netClass}">
        <td class="bl-lbl" style="font-weight:800">${i18n.t('fa.label_net_total')}</td>
        <td colspan="2" style="text-align:right">
          <span class="net-val ${netValClass}">${netBalance >= 0 ? '+' : ''}₹${netBalance.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </td>
      </tr>
    </table>`;
}

function ledgerTableHtml(logs: GemLog[], locale: string, isFinancial: boolean = true, showNetTotal: boolean = true, ch1Label?: string, ch2Label?: string, bfOutstanding: number = 0, bfCredits: number = 0, bfCh1: number = 0, bfCh2: number = 0): string {
  if (logs.length === 0) return `<p style="color:#888">${i18n.t('rp.no_logs')}</p>`;

  // Running reconciliation state — starts at Brought Forward
  const bfNet = bfCredits - bfOutstanding;
  let runOut = bfOutstanding;
  let runCred = bfCredits;
  // Measurement running totals
  let runCh1 = bfCh1;
  let runCh2 = bfCh2;

  const fmtNet = (n: number) => isFinancial
    ? `${n >= 0 ? '+' : ''}₹${Math.abs(n).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${n >= 0 ? '+' : ''}${Math.abs(n).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const rows = logs.map(l => {
    const isCredit = (l.log_type ?? 'status') === 'credit';
    if (isFinancial) {
      if (isCredit) {
        runCred += l.credit_amount ?? 0;
      } else if (l.log_status === 'completed') {
        runOut += l.amount ?? 0;
      } else if ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0) {
        runOut += l.amount ?? 0;
      }
    } else {
      // Measurement: credits reduce ch1 (single-channel); dual-channel has no credits
      if (isCredit) {
        runCh1 -= (l.credit_amount ?? 0);
      } else if (l.log_status === 'completed') {
        runCh1 += l.val1 ?? 0;
        runCh2 += l.val2 ?? 0;
      }
    }
    const runNet = runCred - runOut;

    let netTotalCell = '';
    if (showNetTotal) {
      if (isFinancial) {
        const netCls = runNet >= 0 ? 'val-credit' : 'val-done';
        netTotalCell = `<span class="${netCls}" style="font-weight:700">${fmtNet(runNet)}</span>`;
      } else {
        // Measurement: single-channel shows Net Balance; dual-channel shows Running Totals
        const fmtV = (v: number) => v % 1 === 0 ? String(v) : v.toFixed(2);
        if (ch1Label && !ch2Label) {
          // Single-channel: runCh1 = logged - credits = Net Balance
          const netColor = runCh1 >= 0 ? '#22c55e' : '#ef4444';
          netTotalCell = `<span style="color:${netColor};font-weight:700">${fmtV(runCh1)} ${ch1Label}</span>`;
        } else {
          const parts: string[] = [];
          if (ch1Label && runCh1 !== bfCh1) parts.push(`<span style="color:#22c55e;font-weight:700">${ch1Label}: ${fmtV(runCh1)}</span>`);
          if (ch2Label && runCh2 !== bfCh2) parts.push(`<span style="color:#0891b2;font-weight:700">${ch2Label}: ${fmtV(runCh2)}</span>`);
          netTotalCell = parts.join('<br>') || '—';
        }
      }
    }
    return `
    <tr>
      <td>${fmtLogDate(l.log_date, locale)}</td>
      <td><span class="badge badge-${badgeCls(l)}">${entryLabel(l)}</span></td>
      <td>${entryValueHtml(l, locale, isFinancial, ch1Label, ch2Label)}</td>
      <td>${l.notes ? `<em style="color:#888">"${l.notes}"</em>` : '—'}</td>
      ${showNetTotal ? `<td>${netTotalCell}</td>` : ''}
      <td style="color:#aaa;font-size:10px">${fmtTs(l.created_at, locale)}</td>
    </tr>`;
  }).join('');

  // Brought Forward header row
  const bfRow = showNetTotal ? `
    <tr style="background:#e0f2fe;font-weight:700;font-style:italic;color:#0c4a6e">
      <td colspan="2" style="color:#0891b2;font-weight:900">● ${i18n.t('rp.brought_forward')}</td>
      <td style="color:#888">—</td>
      <td style="color:#888">—</td>
      <td>${isFinancial
        ? `<span class="${bfNet >= 0 ? 'val-credit' : 'val-done'}" style="font-weight:900;font-size:13px">${fmtNet(bfNet)}</span>`
        : (() => {
            const fmtV = (v: number) => v % 1 === 0 ? String(v) : v.toFixed(2);
            if (ch1Label && !ch2Label) {
              // Single-channel: BF row shows Net Balance
              const netColor = bfCh1 >= 0 ? '#22c55e' : '#ef4444';
              return `<span style="color:${netColor};font-weight:900">${fmtV(bfCh1)} ${ch1Label}</span>`;
            }
            const p: string[] = [];
            if (ch1Label && bfCh1 !== 0) p.push(`<span style="color:#22c55e;font-weight:900">${ch1Label}: ${fmtV(bfCh1)}</span>`);
            if (ch2Label && bfCh2 !== 0) p.push(`<span style="color:#0891b2;font-weight:900">${ch2Label}: ${fmtV(bfCh2)}</span>`);
            return p.join('<br>') || '—';
          })()
      }</td>
      <td style="color:#888">—</td>
    </tr>` : '';

  const isSingleChannelMeas = !isFinancial && !!ch1Label && !ch2Label;
  const runTotalHeader = (isFinancial || isSingleChannelMeas) ? i18n.t('rp.running_net') : i18n.t('ca.running_total');

  return `
    <table>
      <tr>
        <th>${i18n.t('rp.col_date')}</th>
        <th>${i18n.t('rp.col_type')}</th>
        <th>${i18n.t('rp.col_value')}</th>
        <th>${i18n.t('rp.col_notes')}</th>
        ${showNetTotal ? `<th>${runTotalHeader}</th>` : ''}
        <th>${i18n.t('rp.col_logged_at')}</th>
      </tr>
      ${bfRow}
      ${rows}
    </table>`;
}

/** Generates an inline SVG line chart */
function buildLineSvg(
  series: Array<{ label: string; color: string; values: number[] }>,
  xLabels: string[],
  refLines: Array<{ value: number; color: string; label: string }> = [],
  width: number = 560,
  height: number = 180
): string {
  const padL = 52, padR = 16, padT = 16, padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = xLabels.length;
  if (n === 0) return '';
  const allVals = [
    ...series.flatMap(s => s.values.filter(v => !isNaN(v))),
    ...refLines.map(r => r.value)
  ];
  if (allVals.length === 0) return '';
  const yMin = Math.min(0, ...allVals);
  const yMax = Math.max(...allVals) * 1.05;
  const yRange = yMax - yMin || 1;
  const xPos = (i: number) => padL + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const yPos = (v: number) => padT + plotH - ((v - yMin) / yRange) * plotH;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  // Grid lines
  for (let g = 0; g <= 4; g++) {
    const y = padT + (g / 4) * plotH;
    const val = yMax - (g / 4) * yRange;
    svg += `<line x1="${padL}" y1="${y.toFixed(0)}" x2="${width - padR}" y2="${y.toFixed(0)}" stroke="#e5e7eb" stroke-width="1"/>`;
    svg += `<text x="${padL - 4}" y="${(y + 4).toFixed(0)}" font-size="9" text-anchor="end" fill="#6b7280">${Number.isInteger(val) ? val : val.toFixed(1)}</text>`;
  }
  // Axes
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#9ca3af" stroke-width="1.5"/>`;
  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="#9ca3af" stroke-width="1.5"/>`;
  // X labels (max 8)
  const step = Math.max(1, Math.ceil(n / 8));
  for (let i = 0; i < n; i += step) {
    svg += `<text x="${xPos(i).toFixed(0)}" y="${padT + plotH + 14}" font-size="8" text-anchor="middle" fill="#6b7280">${xLabels[i]}</text>`;
  }
  // Reference lines (dashed, drawn before data lines so data is on top)
  for (const r of refLines) {
    const y = yPos(r.value).toFixed(1);
    svg += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="${r.color}" stroke-width="1.5" stroke-dasharray="5,4" opacity="0.75"/>`;
    svg += `<text x="${width - padR + 2}" y="${(Number(y) + 4).toFixed(0)}" font-size="8" fill="${r.color}" font-weight="bold">${r.label}: ${r.value}</text>`;
  }
  // Series lines + dots
  for (const s of series) {
    const pts = s.values.map((v, i) => `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`).join(' ');
    svg += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (n <= 30) {
      s.values.forEach((v, i) => {
        svg += `<circle cx="${xPos(i).toFixed(1)}" cy="${yPos(v).toFixed(1)}" r="2.5" fill="${s.color}"/>`;
      });
    }
  }
  // Legend (data series + ref lines)
  let lx = padL;
  for (const s of series) {
    svg += `<rect x="${lx}" y="${height - 11}" width="12" height="4" fill="${s.color}" rx="2"/>`;
    svg += `<text x="${lx + 15}" y="${height - 7}" font-size="9" fill="#374151">${s.label}</text>`;
    lx += Math.max(s.label.length * 6, 50) + 20;
  }
  for (const r of refLines) {
    svg += `<line x1="${lx}" y1="${height - 9}" x2="${lx + 12}" y2="${height - 9}" stroke="${r.color}" stroke-width="1.5" stroke-dasharray="4,3"/>`;
    svg += `<text x="${lx + 15}" y="${height - 5}" font-size="9" fill="${r.color}">${r.label}</text>`;
    lx += Math.max(r.label.length * 6, 50) + 20;
  }
  svg += '</svg>';
  return svg;
}

/** Generates an inline SVG bar chart */
function buildBarSvg(
  series: Array<{ label: string; color: string; values: number[] }>,
  xLabels: string[],
  width: number = 560,
  height: number = 160
): string {
  const padL = 52, padR = 16, padT = 16, padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = xLabels.length;
  if (n === 0) return '';
  const allVals = series.flatMap(s => s.values.filter(v => !isNaN(v) && v > 0));
  if (allVals.length === 0) return '';
  const yMax = Math.max(...allVals) * 1.1;
  const nS = series.length;
  const slotW = plotW / n;
  const barW = Math.min(Math.max(slotW / (nS + 1), 3), 24);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  for (let g = 0; g <= 4; g++) {
    const y = padT + (g / 4) * plotH;
    const val = yMax - (g / 4) * yMax;
    svg += `<line x1="${padL}" y1="${y.toFixed(0)}" x2="${width - padR}" y2="${y.toFixed(0)}" stroke="#e5e7eb" stroke-width="1"/>`;
    svg += `<text x="${padL - 4}" y="${(y + 4).toFixed(0)}" font-size="9" text-anchor="end" fill="#6b7280">${Number.isInteger(val) ? val : val.toFixed(1)}</text>`;
  }
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#9ca3af" stroke-width="1"/>`;
  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="#9ca3af" stroke-width="1"/>`;
  const step = Math.max(1, Math.ceil(n / 8));
  for (let i = 0; i < n; i += step) {
    const x = padL + (i + 0.5) * slotW;
    svg += `<text x="${x.toFixed(0)}" y="${padT + plotH + 14}" font-size="8" text-anchor="middle" fill="#6b7280">${xLabels[i]}</text>`;
  }
  for (let i = 0; i < n; i++) {
    for (let s = 0; s < nS; s++) {
      const val = series[s].values[i] ?? 0;
      if (val <= 0) continue;
      const barH = (val / yMax) * plotH;
      const offset = (s - (nS - 1) / 2) * (barW + 1);
      const x = padL + (i + 0.5) * slotW + offset - barW / 2;
      const y = padT + plotH - barH;
      svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${barH.toFixed(1)}" fill="${series[s].color}" rx="2" opacity="0.85"/>`;
    }
  }
  let lx = padL;
  for (const s of series) {
    svg += `<rect x="${lx}" y="${height - 11}" width="12" height="8" fill="${s.color}" rx="2"/>`;
    svg += `<text x="${lx + 15}" y="${height - 4}" font-size="9" fill="#374151">${s.label}</text>`;
    lx += Math.max(s.label.length * 6, 50) + 20;
  }
  svg += '</svg>';
  return svg;
}

/** Builds charts section for both financial and measurement gems */
function chartsHtml(completedLogs: GemLog[], gem: any, locale: string): string {
  if (completedLogs.length < 2) return '';
  // Cap chart data at 60 points to prevent HTML overflow in PDF export
  const MAX_CHART_POINTS = 60;
  let sorted = [...completedLogs].sort((a, b) => a.log_date.localeCompare(b.log_date));
  if (sorted.length > MAX_CHART_POINTS) {
    const step = Math.ceil(sorted.length / MAX_CHART_POINTS);
    sorted = sorted.filter((_, i) => i % step === 0 || i === sorted.length - 1);
  }
  const isFinancial = (gem.is_financial ?? 1) !== 0;
  const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default');
  const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
  const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
  const xLabels = sorted.map(l => {
    const p = l.log_date.split('-');
    return `${p[2]}/${p[1]}`;
  });

  // Build reference lines from gem intent
  const refLines: Array<{ value: number; color: string; label: string }> = [];
  let lineSeries: Array<{ label: string; color: string; values: number[] }>;
  let barSeries: Array<{ label: string; color: string; values: number[] }>;

  if (isFinancial) {
    // Line chart: individual logged amounts with base reference line
    const amounts = sorted.map(l => l.amount ?? 0);
    const baseAmt = gem.amount ?? 0;
    if (baseAmt > 0) {
      refLines.push({ value: baseAmt, color: '#dc2626', label: i18n.t('oi.planned_amt') });
    }
    lineSeries = [{ label: i18n.t('fa.tbl_logged'), color: '#16a34a', values: amounts }];
    barSeries = [{ label: i18n.t('fa.tbl_logged'), color: '#4ade80', values: amounts }];
  } else {
    // Line chart: channel readings with target reference lines
    const ch1Vals = sorted.map(l => l.val1 ?? 0);
    const ch2Vals = sorted.map(l => l.val2 ?? 0);
    const ch1Target = gem.ch1_target;
    const ch2Target = gem.ch2_target;
    if (ch1Target != null && Number(ch1Target) > 0) {
      refLines.push({ value: Number(ch1Target), color: '#d97706', label: ch1Label });
    }
    if (ch2Enabled && ch2Target != null && Number(ch2Target) > 0) {
      refLines.push({ value: Number(ch2Target), color: '#0369a1', label: ch2Label });
    }
    lineSeries = [
      { label: ch1Label, color: '#f59e0b', values: ch1Vals },
      ...(ch2Enabled ? [{ label: ch2Label, color: '#0891b2', values: ch2Vals }] : [])
    ];
    barSeries = [
      { label: ch1Label, color: '#fbbf24', values: ch1Vals },
      ...(ch2Enabled ? [{ label: ch2Label, color: '#22d3ee', values: ch2Vals }] : [])
    ];
  }

  return `<div class="section">
  <h2>${i18n.t('rp.section_charts')}</h2>
  <div style="margin-bottom:24px">
    <div style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">${i18n.t('rp.chart_trend')}</div>
    ${buildLineSvg(lineSeries, xLabels, refLines)}
  </div>
  <div>
    <div style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">${i18n.t('rp.chart_distribution')}</div>
    ${buildBarSvg(barSeries, xLabels)}
  </div>
</div>`;
}

/** Measurement gem channel analytics HTML section */
function measurementAnalyticsHtml(
  statusLogs: GemLog[],
  creditLogs: GemLog[],
  gem: any,
  locale: string
): string {
  const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default');
  const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
  const ch1Enabled = (gem.ch1_enabled ?? 0) !== 0;
  const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
  const onlyCh1 = ch1Enabled && !ch2Enabled;

  const completedLogs = statusLogs.filter(l => l.log_status === 'completed');
  const ch1Vals = completedLogs.map(l => l.val1 ?? 0).filter(v => v !== 0);
  const ch2Vals = completedLogs.map(l => l.val2 ?? 0).filter(v => v !== 0);

  function stats(vals: number[]) {
    if (!vals.length) return { total: 0, avg: 0, median: 0 };
    const total = vals.reduce((s, v) => s + v, 0);
    const avg = total / vals.length;
    const sorted = [...vals].sort((a, b) => a - b);
    const median = sorted.length % 2 === 0
      ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : sorted[Math.floor(sorted.length / 2)];
    return { total, avg, median };
  }

  const s1 = stats(ch1Vals);
  const s2 = stats(ch2Vals);
  const totalCredits = creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0);

  const fmt = (n: number) => n % 1 === 0 ? String(n) : n.toFixed(2);
  const creditSign = totalCredits >= 0 ? '+' : '';

  let html = `<div class="section"><h2>${i18n.t('rp.section_meas_analytics')}</h2><div class="stats">`;
  if (ch1Enabled && ch1Vals.length > 0) {
    html += `
      <div style="background:#f0fdf4;padding:12px 16px;border-radius:8px;min-width:180px">
        <div style="font-size:11px;font-weight:700;color:#16a34a;text-transform:uppercase;margin-bottom:8px">${ch1Label}</div>
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <div><div style="font-size:10px;color:#888">${i18n.t('ca.month_total')}</div><div style="font-size:15px;font-weight:700;color:#16a34a">${fmt(s1.total)}</div></div>
          <div><div style="font-size:10px;color:#888">${i18n.t('ca.meas_avg')}</div><div style="font-size:15px;font-weight:700;color:#16a34a">${fmt(s1.avg)}</div></div>
          <div><div style="font-size:10px;color:#888">${i18n.t('ca.meas_median')}</div><div style="font-size:15px;font-weight:700;color:#16a34a">${fmt(s1.median)}</div></div>
        </div>
      </div>`;
  }
  if (ch2Enabled && ch2Vals.length > 0) {
    html += `
      <div style="background:#e0f2fe;padding:12px 16px;border-radius:8px;min-width:180px">
        <div style="font-size:11px;font-weight:700;color:#0891b2;text-transform:uppercase;margin-bottom:8px">${ch2Label}</div>
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <div><div style="font-size:10px;color:#888">${i18n.t('ca.month_total')}</div><div style="font-size:15px;font-weight:700;color:#0891b2">${fmt(s2.total)}</div></div>
          <div><div style="font-size:10px;color:#888">${i18n.t('ca.meas_avg')}</div><div style="font-size:15px;font-weight:700;color:#0891b2">${fmt(s2.avg)}</div></div>
          <div><div style="font-size:10px;color:#888">${i18n.t('ca.meas_median')}</div><div style="font-size:15px;font-weight:700;color:#0891b2">${fmt(s2.median)}</div></div>
        </div>
      </div>`;
  }
  if (onlyCh1 && totalCredits !== 0) {
    html += `
      <div style="background:#e0f2fe;padding:12px 16px;border-radius:8px;min-width:130px">
        <div style="font-size:10px;color:#888;text-transform:uppercase">${i18n.t('ca.meas_credits_total')}</div>
        <div style="font-size:17px;font-weight:700;color:#0891b2">${creditSign}${fmt(totalCredits)}</div>
      </div>`;
  }
  if (onlyCh1 && ch1Vals.length > 0) {
    const netBal = s1.total - totalCredits;
    const netColor = netBal >= 0 ? '#16a34a' : '#dc2626';
    html += `
      <div style="background:#f0fdf4;padding:12px 16px;border-radius:8px;min-width:130px;border:1px solid #16a34a40">
        <div style="font-size:10px;color:#888;text-transform:uppercase">${i18n.t('ca.net_balance')}</div>
        <div style="font-size:17px;font-weight:700;color:${netColor}">${fmt(netBal)} ${ch1Label}</div>
        <div style="font-size:9px;color:#aaa;margin-top:3px">${fmt(s1.total)} ${i18n.t('ca.meas_total')} − ${fmt(totalCredits)} ${i18n.t('ca.meas_credits_total')}</div>
      </div>`;
  }
  html += '</div></div>';
  return html;
}

// ============================================================
// 1. GEM INTENT REPORT
// ============================================================
export async function exportGemPDF(gemId: number): Promise<ExportResult> {
  try {
    const gem = await getGem(gemId);
    if (!gem) return { success: false, message: 'Gem not found.' };
    const house = await getHouse(gem.house_id);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();
    const timestamp = fmtTs(Date.now(), locale);
    const audits = await getAudit(gemId);

    // Fetch all logs — use correct field names
    const allLogs = await getLogsForGem(gemId);
    const statusLogs = allLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system');
    const creditLogs = allLogs.filter(l => (l.log_type ?? 'status') === 'credit');

    const completedCount = statusLogs.filter(l => l.log_status === 'completed').length;
    const missedCount = statusLogs.filter(l => l.log_status === 'missed').length;
    const totalLogged = statusLogs.filter(l => l.log_status === 'completed').reduce((s, l) => s + l.amount, 0)
      + statusLogs.filter(l => (l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0).reduce((s, l) => s + (l.amount ?? 0), 0);
    const totalCredits = creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const legacyBal = gem.legacy_balance ?? 0;
    const legacyCreditBal = (gem as any).legacy_credit_balance ?? 0;
    const lifetimeTotal = totalLogged + legacyBal;
    const netBalance = (totalCredits + legacyCreditBal) - lifetimeTotal;
    const isFinancial = (gem.is_financial ?? 1) !== 0;
    const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default');
    const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
    const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;

    // Compute running snapshots across full history in-memory
    computeSnapshotsInMemory(allLogs, legacyBal, legacyCreditBal);

    // Brought Forward = all activity before the current FIFO window (legacy) + activity up to today in window
    const bfOutstanding = legacyBal;
    const bfCredits = legacyCreditBal;
    const bfNet = bfCredits - bfOutstanding;

    const settingsHtml = `
      <div class="igrid">
        <div class="iitem"><div class="ilbl">${i18n.t('oi.gem_name')}</div><div class="ival">${gem.name}</div></div>
        ${isFinancial ? `
        <div class="iitem"><div class="ilbl">${i18n.t('oi.planned_amt')}</div><div class="ival">₹${(gem.amount ?? 0).toLocaleString(locale, { minimumFractionDigits: 2 })}</div></div>
        <div class="iitem"><div class="ilbl">${i18n.t('oi.quantity')}</div><div class="ival">${gem.quantity ?? 1}${gem.unit_label ? ` ${gem.unit_label}` : ''}</div></div>
        ` : `
        ${(gem.ch1_enabled ?? 0) !== 0 ? `<div class="iitem"><div class="ilbl">${ch1Label} ${i18n.t('oi.target_label')}</div><div class="ival">${gem.ch1_target ?? '—'}</div></div>` : ''}
        ${ch2Enabled ? `<div class="iitem"><div class="ilbl">${ch2Label} ${i18n.t('oi.target_label')}</div><div class="ival">${gem.ch2_target ?? '—'}</div></div>` : ''}
        `}
        <div class="iitem"><div class="ilbl">${i18n.t('oi.frequency')}</div><div class="ival">${fmtFreq(gem)}</div></div>
        <div class="iitem"><div class="ilbl">${i18n.t('oi.start_date')}</div><div class="ival">${gem.start_date || '—'}</div></div>
        <div class="iitem"><div class="ilbl">${i18n.t('oi.alarm')}</div><div class="ival">${gem.is_alarm_on ? i18n.t('oi.enabled') : i18n.t('oi.off')}</div></div>
        <div class="iitem"><div class="ilbl">${i18n.t('oi.gem_index')}</div><div class="ival">${i18n.t('gn.gem_badge', { n: String(gem.gem_index).padStart(2, '0') })}</div></div>
        <div class="iitem"><div class="ilbl">${i18n.t('oi.created')}</div><div class="ival">${fmtTs(gem.created_at, locale)}</div></div>
        ${gem.description ? `<div class="iitem" style="grid-column:1/-1"><div class="ilbl">${i18n.t('oi.description')}</div><div class="ival">${gem.description}</div></div>` : ''}
      </div>`;

    const auditRows = audits.slice(0, 15).map(a => `
      <tr>
        <td>${fmtTs(a.timestamp, locale)}</td>
        <td>${a.action}</td>
        <td>${a.details}</td>
      </tr>`).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${sharedCSS(theme.gradientStart)}</style></head><body>
<div class="header">
  <div class="app-tag">${i18n.t('gn.app_name')} — ${i18n.t('rp.report_intent')}</div>
  <h1>${gem.name}</h1>
  <div class="sub">${house?.name ?? '—'} · ${i18n.t('gn.gem_badge', { n: String(gem.gem_index).padStart(2, '0') })}</div>
  <div class="ts">${i18n.t('rp.pdf_exported', { date: timestamp })}</div>
</div>

<div class="section">
  <h2>${i18n.t('rp.section_summary')}</h2>
  <div class="stats">
    ${isFinancial ? `
    <div class="stat" style="background:#e0f2fe;border:1px solid #0891b2"><div class="stat-lbl" style="color:#0891b2">● ${i18n.t('rp.brought_forward')}</div><div class="stat-val" style="color:${bfNet >= 0 ? '#0891b2' : '#dc2626'}">${bfNet >= 0 ? '+' : ''}₹${Math.abs(bfNet).toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">${i18n.t('rp.col_logged')}</div><div class="stat-val">₹${totalLogged.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">${i18n.t('gn.label_credits_measurement')}</div><div class="stat-val">₹${totalCredits.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">${i18n.t('rp.col_lifetime')}</div><div class="stat-val">₹${lifetimeTotal.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    ` : ''}
    <div class="stat"><div class="stat-lbl">✓ ${i18n.t('ca.status_done')} / ✗ ${i18n.t('ca.status_missed')}</div><div class="stat-val">${completedCount} / ${missedCount}</div></div>
  </div>
</div>

<div class="section">
  <h2>${i18n.t('rp.section_settings')}</h2>
  ${settingsHtml}
</div>

${(gem.frequency_type === 'day' || gem.frequency_type === 'week') ? `
<div class="section">
  <h2>${i18n.t('oi.schedule_rules')}</h2>
  ${(() => {
    const summary = buildScheduleSummary(gem.frequency_type || '', JSON.parse(gem.skip_weekdays || '[]'), JSON.parse(gem.skip_occurrences || '{}'));
    if (!summary) return `<p style="color:#6b7280;font-style:italic">${i18n.t('oi.all_active')}</p>`;
    return `<div style="padding:8px 12px;background:#f9fafb;border:1px dashed #d1d5db;border-radius:6px;font-weight:600;color:#374151">${summary}</div>`;
  })()}
</div>` : ''}

${chartsHtml(statusLogs.filter(l => l.log_status === 'completed'), gem, locale)}

${isFinancial ? `
<div class="section">
  <h2>${i18n.t('fa.label_balance_sheet')}</h2>
  ${balanceSheetHtml(legacyCreditBal, legacyBal, totalCredits, totalLogged, legacyCreditBal + totalCredits, lifetimeTotal, netBalance, locale)}
</div>
` : measurementAnalyticsHtml(statusLogs, creditLogs, gem, locale)}

${audits.length > 0 ? `
<div class="section">
  <h2>${i18n.t('rp.section_activity')}</h2>
  <table>
    <tr><th>${i18n.t('rp.col_date')}</th><th>${i18n.t('rp.col_action')}</th><th>${i18n.t('rp.col_gem_name')}</th></tr>
    ${auditRows}
  </table>
</div>` : ''}

${footerHtml(timestamp)}
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${gem.name} — ${i18n.t('rp.report_intent')}` });
      return { success: true, message: `Gem "${gem.name}" exported.` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e?.message ?? 'Unknown error'}` };
  }
}

// ============================================================
// 2. MONTHLY CALENDAR AUDIT REPORT
// ============================================================
export async function exportMonthlyCalendarPDF(gemId: number, year: number, month: number): Promise<ExportResult> {
  try {
    const gem = await getGem(gemId);
    if (!gem) return { success: false, message: 'Gem not found.' };
    const house = await getHouse(gem.house_id);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();
    const timestamp = fmtTs(Date.now(), locale);
    const monthDate = new Date(year, month - 1, 1);
    const monthStart = startOfMonth(monthDate);
    const monthEnd = endOfMonth(monthDate);
    const monthName = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(monthDate);
    const startStr = format(monthStart, 'yyyy-MM-dd');
    const endStr = format(monthEnd, 'yyyy-MM-dd');

    // Fetch ALL gem logs (needed for correct balance snapshot history)
    const allGemLogs = await getLogsForGem(gemId);
    const legacyBal = (gem as any).legacy_balance ?? 0;
    const legacyCreditBal = (gem as any).legacy_credit_balance ?? 0;
    // Compute running snapshots across full history in-memory
    computeSnapshotsInMemory(allGemLogs, legacyBal, legacyCreditBal);

    // Brought Forward = all completed/credit activity BEFORE this month
    // KEY FIX: Also include missed and cleared entries with non-zero amounts
    const logsBeforeMonth = allGemLogs.filter(l => l.log_date < startStr);
    const bfOutstanding = legacyBal + logsBeforeMonth
      .filter(l => (l.log_type ?? 'status') !== 'credit' && (l.log_status === 'completed' || ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0)))
      .reduce((s, l) => s + (l.amount ?? 0), 0); // signed amounts
    const bfCredits = legacyCreditBal + logsBeforeMonth
      .filter(l => (l.log_type ?? 'status') === 'credit')
      .reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const bfNet = bfCredits - bfOutstanding;
    // Measurement brought forward totals — for single-channel, net of credits (logged - credits)
    const bfCh1Logged = (gem.is_financial ?? 1) !== 0 ? 0 : logsBeforeMonth.filter(l => l.log_status === 'completed' && (l.log_type ?? 'status') !== 'credit').reduce((s, l) => s + (l.val1 ?? 0), 0);
    const bfCh2 = (gem.is_financial ?? 1) !== 0 ? 0 : logsBeforeMonth.filter(l => l.log_status === 'completed' && (l.log_type ?? 'status') !== 'credit').reduce((s, l) => s + (l.val2 ?? 0), 0);
    const bfCredsMeas = ((gem.is_financial ?? 1) === 0 && !(gem.ch2_enabled ?? 0)) ? logsBeforeMonth.filter(l => (l.log_type ?? 'status') === 'credit').reduce((s, l) => s + (l.credit_amount ?? 0), 0) : 0;
    const bfCh1 = (gem.is_financial ?? 1) !== 0 ? 0 : bfCh1Logged - bfCredsMeas;

    // Filter to current month
    const allMonthLogs = allGemLogs.filter(l => l.log_date >= startStr && l.log_date <= endStr);
    const statusLogs = allMonthLogs.filter(l => (l.log_type ?? 'status') !== 'credit');
    const creditLogs = allMonthLogs.filter(l => (l.log_type ?? 'status') === 'credit');

    // Monthly stats — use log_status (NOT status)
    const completedLogs = statusLogs.filter(l => l.log_status === 'completed');
    const missedLogs = statusLogs.filter(l => l.log_status === 'missed');
    const totalAmt = completedLogs.reduce((s, l) => s + l.amount, 0);
    const totalCreditAmt = creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const isFinancial = (gem.is_financial ?? 1) !== 0;
    const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default');
    const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
    const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
    const showNetTotal = true; // Always show running totals column
    // Measurement monthly totals
    const ch1MTotal = completedLogs.reduce((s, l) => s + (l.val1 ?? 0), 0);
    const ch2MTotal = completedLogs.reduce((s, l) => s + (l.val2 ?? 0), 0);
    const isSingleChannelMeas = !isFinancial && !ch2Enabled;
    const measMonthNetBal = ch1MTotal - totalCreditAmt;

    // Calendar grid — build from log_date field
    const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
    const firstDow = getDay(monthStart);
    const statusMap: Record<string, GemLog> = {};
    const creditMap: Record<string, GemLog> = {};
    statusLogs.forEach(l => { if (l.log_date) statusMap[l.log_date] = l; });
    creditLogs.forEach(l => { if (l.log_date) creditMap[l.log_date] = l; });

    const DAY_ABBR = localeDayNames('short');
    let calRows = '<tr>';
    let cellCount = 0;
    for (let i = 0; i < firstDow; i++) { calRows += '<td class="ce"></td>'; cellCount++; }
    for (const day of days) {
      const ds = format(day, 'yyyy-MM-dd');
      const sl = statusMap[ds];
      const cl = creditMap[ds];
      // Phase 26 — Determine if this day is a "skip" day
      const isSkipDay = !sl && isDateSkipped(ds, {
        frequency_type: gem.frequency_type,
        skip_weekdays: gem.skip_weekdays || '[]',
        skip_occurrences: gem.skip_occurrences || '{}',
      });
      let cls = isSkipDay ? 'c-skip' : '';
      if (sl?.log_status === 'completed') cls = 'c-done';
      else if (sl?.log_status === 'missed') cls = 'c-missed';
      const amt = sl && sl.amount > 0 ? `<div class="cda">₹${sl.amount >= 1000 ? `${(sl.amount/1000).toFixed(1)}k` : sl.amount.toFixed(0)}</div>` : '';
      const crd = cl && (cl.credit_amount ?? 0) !== 0 ? `<div class="cdc">+₹${Math.abs(cl.credit_amount ?? 0) >= 1000 ? `${(Math.abs(cl.credit_amount ?? 0)/1000).toFixed(1)}k` : Math.abs(cl.credit_amount ?? 0).toFixed(0)}</div>` : '';
      const sym = sl?.log_status === 'completed'
        ? '<span style="color:#16a34a;font-size:10px;font-weight:900">✓</span>'
        : sl?.log_status === 'missed'
        ? '<span style="color:#dc2626;font-size:10px;font-weight:900">✗</span>'
        : isSkipDay
        ? '<span style="color:#9ca3af;font-size:11px;font-weight:700">—</span>'
        : '';
      calRows += `<td class="${cls}"><div class="cdn">${day.getDate()}</div>${sym}${amt}${crd}</td>`;
      cellCount++;
      if (cellCount % 7 === 0) calRows += '</tr><tr>';
    }
    while (cellCount % 7 !== 0) { calRows += '<td class="ce"></td>'; cellCount++; }
    calRows += '</tr>';

    // Interleaved ledger — correct sort
    const ledger = buildInterleavedLedger(statusLogs, creditLogs);

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${sharedCSS(theme.gradientStart)}</style></head><body>
<div class="header">
  <div class="app-tag">${i18n.t('gn.app_name')} — ${i18n.t('rp.report_calendar')}</div>
  <h1>${monthName}</h1>
  <div class="sub">${gem.name} · ${house?.name ?? '—'}</div>
  <div class="ts">${i18n.t('rp.pdf_exported', { date: timestamp })}</div>
</div>

<div class="section">
  <h2>${i18n.t('rp.section_summary')}</h2>
  <div class="stats">
    <div class="stat"><div class="stat-lbl">✓ ${i18n.t('ca.status_done')}</div><div class="stat-val" style="color:#16a34a">${completedLogs.length}</div></div>
    <div class="stat"><div class="stat-lbl">✗ ${i18n.t('ca.status_missed')}</div><div class="stat-val" style="color:#dc2626">${missedLogs.length}</div></div>
    ${isFinancial ? `
    <div class="stat" style="background:#e0f2fe;border:1px solid #0891b2"><div class="stat-lbl" style="color:#0891b2">● ${i18n.t('rp.brought_forward')}</div><div class="stat-val" style="color:${bfNet >= 0 ? '#0891b2' : '#dc2626'}">${bfNet >= 0 ? '+' : ''}₹${Math.abs(bfNet).toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">${i18n.t('fa.tbl_cumulative')}</div><div class="stat-val">₹${totalAmt.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">● ${i18n.t('fa.label_credits')}</div><div class="stat-val" style="color:#0891b2">+₹${totalCreditAmt.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat" style="background:#f0fdf4;border:1px solid #16a34a"><div class="stat-lbl" style="color:#16a34a">${i18n.t('rp.running_net')}</div><div class="stat-val" style="color:${(bfNet + totalCreditAmt - totalAmt) >= 0 ? '#16a34a' : '#dc2626'}">${(bfNet + totalCreditAmt - totalAmt) >= 0 ? '+' : ''}₹${Math.abs(bfNet + totalCreditAmt - totalAmt).toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    ` : `
    ${ch1MTotal > 0 ? `<div class="stat" style="background:#f0fdf4"><div class="stat-lbl" style="color:#16a34a">${ch1Label}</div><div class="stat-val" style="color:#16a34a">${ch1MTotal % 1 === 0 ? ch1MTotal : ch1MTotal.toFixed(2)}</div></div>` : ''}
    ${ch2MTotal > 0 ? `<div class="stat" style="background:#e0f2fe"><div class="stat-lbl" style="color:#0891b2">${ch2Label}</div><div class="stat-val" style="color:#0891b2">${ch2MTotal % 1 === 0 ? ch2MTotal : ch2MTotal.toFixed(2)}</div></div>` : ''}
    ${totalCreditAmt > 0 ? `<div class="stat"><div class="stat-lbl">● ${i18n.t('fa.label_credits')}</div><div class="stat-val" style="color:#0891b2">+${totalCreditAmt % 1 === 0 ? totalCreditAmt : totalCreditAmt.toFixed(2)}</div></div>` : ''}
    ${isSingleChannelMeas && ch1MTotal > 0 ? `<div class="stat" style="background:#f0fdf4;border:1px solid #16a34a40"><div class="stat-lbl" style="color:#16a34a">${i18n.t('ca.net_balance')}</div><div class="stat-val" style="color:${measMonthNetBal >= 0 ? '#16a34a' : '#dc2626'}">${measMonthNetBal % 1 === 0 ? measMonthNetBal : measMonthNetBal.toFixed(2)} ${ch1Label}</div></div>` : ''}
    `}
  </div>
</div>

${!isFinancial ? measurementAnalyticsHtml(statusLogs, creditLogs, gem, locale) : ''}

${chartsHtml(completedLogs, gem, locale)}

  <div class="section">
  <h2>${i18n.t('rp.section_calendar')}</h2>
  ${(() => {
    const summary = buildScheduleSummary(gem.frequency_type || '', JSON.parse(gem.skip_weekdays || '[]'), JSON.parse(gem.skip_occurrences || '{}'));
    return summary ? `<div style="font-size:11px;color:#6b7280;margin-bottom:10px;padding:6px 10px;background:#f9fafb;border-radius:6px;border:1px dashed #d1d5db">${i18n.t('gr.schedule_preview')}: <strong>${summary}</strong></div>` : '';
  })()}
  <table class="cal-g">
    <tr>${DAY_ABBR.map(d => `<th>${d}</th>`).join('')}</tr>
    ${calRows}
  </table>
  <div class="irow">
    <span><span style="color:#16a34a;font-weight:900;margin-right:4px">✓</span>${i18n.t('ca.status_done')}</span>
    <span><span style="color:#dc2626;font-weight:900;margin-right:4px">✗</span>${i18n.t('ca.status_missed')}</span>
    <span style="color:#0891b2">● ${i18n.t('ca.status_credit')}</span>
    <span style="color:#9ca3af;font-weight:700">— ${i18n.t('ca.skip_label', { defaultValue: 'Skipped' })}</span>
  </div>
</div>

<div class="section" style="page-break-before:always">
  <h2>${i18n.t('rp.section_ledger')} (${ledger.length})</h2>
  ${ledgerTableHtml(ledger, locale, isFinancial, showNetTotal, ch1Label, ch2Label, bfOutstanding, bfCredits, bfCh1, bfCh2)}
  <div class="fifo-note">${i18n.t('ca.info_fifo_disclaimer')}</div>
</div>

${footerHtml(timestamp)}
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${gem.name} — ${monthName}` });
      return { success: true, message: `${monthName} calendar exported.` };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e?.message ?? 'Unknown error'}` };
  }
}

// ============================================================
// 3. ANALYTICS REPORT (Context-Aware, Range-Filtered)
// ============================================================
export async function exportAnalyticsPDF(
  gemId: number,
  rangeLabel: string,
  rangeStart: string,
  rangeEnd: string,
): Promise<ExportResult> {
  try {
    const gem = await getGem(gemId);
    if (!gem) return { success: false, message: 'Gem not found.' };
    const house = await getHouse(gem.house_id);
    const theme = THEMES[house?.theme_index ?? 0];
    const locale = getCurrentLocale();
    const timestamp = fmtTs(Date.now(), locale);
    const legacyBal = gem.legacy_balance ?? 0;
    const legacyCreditBal = (gem as any).legacy_credit_balance ?? 0;

    // Fetch ALL logs for balance sheet + range logs for stats table
    const allLogs = await getLogsForGem(gemId);
    // Compute running snapshots across full history in-memory (handles old entries with null snapshots)
    computeSnapshotsInMemory(allLogs, legacyBal, legacyCreditBal);

    // Use allLogs for range filtering (so snapshot mutations carry through to range items)
    const rangeLogs = rangeStart
      ? allLogs.filter(l => l.log_date >= rangeStart && l.log_date <= rangeEnd)
      : allLogs;

    // Separate by type — use correct log_type and log_status fields
    const allStatus = allLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system');
    const allCredit = allLogs.filter(l => (l.log_type ?? 'status') === 'credit');
    const rangeStatus = rangeLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system');
    const rangeCredit = rangeLogs.filter(l => (l.log_type ?? 'status') === 'credit');

    // Range stats — use log_status (NOT status)
    const rangeCompleted = rangeStatus.filter(l => l.log_status === 'completed');
    const rangeMissed = rangeStatus.filter(l => l.log_status === 'missed');
    const rangeCumulative = rangeCompleted.reduce((s, l) => s + l.amount, 0);
    const periodCreditTotal = rangeCredit.reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const amounts = rangeCompleted.map(l => l.amount).filter(a => a > 0);
    const avg = amounts.length ? rangeCumulative / amounts.length : 0;
    const maxAmt = amounts.length ? Math.max(...amounts) : 0;
    const minAmt = amounts.length ? Math.min(...amounts) : 0;
    const sorted = [...amounts].sort((a, b) => a - b);
    const median = sorted.length === 0 ? 0
      : sorted.length % 2 === 0 ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : sorted[Math.floor(sorted.length / 2)];

    // Quantity stats for financial gems
    const quantities = rangeCompleted.map(l => l.quantity ?? 0).filter(q => q > 0);
    const totalQty = quantities.reduce((s, q) => s + q, 0);
    const avgQty = quantities.length ? totalQty / quantities.length : 0;
    const maxQty = quantities.length ? Math.max(...quantities) : 0;
    const minQty = quantities.length ? Math.min(...quantities) : 0;
    const sortedQty = [...quantities].sort((a, b) => a - b);
    const medianQty = sortedQty.length === 0 ? 0
      : sortedQty.length % 2 === 0 ? (sortedQty[sortedQty.length / 2 - 1] + sortedQty[sortedQty.length / 2]) / 2
      : sortedQty[Math.floor(sortedQty.length / 2)];

    // Balance Sheet calculation — FIFO-persistent (mirrors FinancialAnalytics component)
    const isFinancial = (gem.is_financial ?? 1) !== 0;
    const ch1Label = gem.ch1_label || i18n.t('ca.channel_1_default');
    const ch2Label = gem.ch2_label || i18n.t('ca.channel_2_default');
    const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
    const showNetTotal = true; // Always show running totals column
    const cfCredits = legacyCreditBal + (rangeStart
      ? allCredit.filter(l => l.log_date < rangeStart).reduce((s, l) => s + (l.credit_amount ?? 0), 0)
      : 0);
    const cfOutstanding = legacyBal + (rangeStart
      ? allStatus.filter(l => l.log_date < rangeStart && (l.log_status === 'completed' || l.log_status === 'done' || ((l.log_status === 'missed' || l.log_status === 'cleared') && l.amount !== 0))).reduce((s, l) => s + l.amount, 0)
      : 0);
    const bfNet = cfCredits - cfOutstanding;
    // Measurement carried-forward totals — for single-channel, net of credits (logged - credits before range)
    const cfCh1Logged = isFinancial ? 0 : (rangeStart ? allStatus.filter(l => l.log_date < rangeStart && l.log_status === 'completed').reduce((s, l) => s + (l.val1 ?? 0), 0) : 0);
    const cfCh2 = isFinancial ? 0 : (rangeStart ? allStatus.filter(l => l.log_date < rangeStart && l.log_status === 'completed').reduce((s, l) => s + (l.val2 ?? 0), 0) : 0);
    const cfCredsMeas = (!isFinancial && !ch2Enabled && rangeStart) ? allLogs.filter(l => (l.log_type ?? 'status') === 'credit' && l.log_date < rangeStart).reduce((s, l) => s + (l.credit_amount ?? 0), 0) : 0;
    const cfCh1 = isFinancial ? 0 : cfCh1Logged - cfCredsMeas;
    const periodOutstanding = rangeCompleted.reduce((s, l) => s + l.amount, 0)
      + rangeMissed.filter(l => (l.amount ?? 0) !== 0).reduce((s, l) => s + (l.amount ?? 0), 0)
      + (allStatus.filter(l => l.log_status === 'cleared' && (l.amount ?? 0) !== 0 && l.log_date >= (rangeStart ?? '') && l.log_date <= (rangeEnd ?? '9999')).reduce((s, l) => s + (l.amount ?? 0), 0));
    const totalCredits = cfCredits + periodCreditTotal;
    const totalOutstanding = cfOutstanding + periodOutstanding;
    const netBalance = totalCredits - totalOutstanding;

    // Measurement range totals
    const ch1RangeTotal = rangeCompleted.reduce((s, l) => s + (l.val1 ?? 0), 0);
    const ch2RangeTotal = rangeCompleted.reduce((s, l) => s + (l.val2 ?? 0), 0);
    const isSingleChannelMeasA = !isFinancial && !ch2Enabled;
    const measRangeNetBal = ch1RangeTotal - periodCreditTotal;

    // Interleaved ledger — sorted by log_date DESC, created_at DESC
    const ledger = buildInterleavedLedger(rangeStatus, rangeCredit);
    const rangeLabelFull = rangeStart
      ? `${rangeStart.split('-').reverse().join('/')} → ${rangeEnd.split('-').reverse().join('/')}`
      : i18n.t('fa.lifetime');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${sharedCSS(theme.gradientStart)}</style></head><body>
<div class="header">
  <div class="app-tag">${i18n.t('gn.app_name')} — ${i18n.t('rp.report_analytics')}</div>
  <h1>${gem.name}</h1>
  <div class="sub">${house?.name ?? '—'} · ${i18n.t('gn.gem_badge', { n: String(gem.gem_index).padStart(2, '0') })} · ${rangeLabel}</div>
  <div class="ts">${i18n.t('rp.pdf_exported', { date: timestamp })}</div>
</div>

<div class="section">
  <h2>${i18n.t('fa.label_report_range')}: ${rangeLabelFull}</h2>
  <div class="stats">
    <div class="stat"><div class="stat-lbl">✓ ${i18n.t('fa.tbl_logged')}</div><div class="stat-val" style="color:#16a34a">${rangeCompleted.length}</div></div>
    <div class="stat"><div class="stat-lbl">✗ ${i18n.t('fa.tbl_missed')}</div><div class="stat-val" style="color:#dc2626">${rangeMissed.length}</div></div>
    ${isFinancial ? `
    <div class="stat" style="background:#e0f2fe;border:1px solid #0891b2"><div class="stat-lbl" style="color:#0891b2">● ${i18n.t('rp.brought_forward')}</div><div class="stat-val" style="color:${bfNet >= 0 ? '#0891b2' : '#dc2626'}">${bfNet >= 0 ? '+' : ''}₹${Math.abs(bfNet).toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">${i18n.t('fa.tbl_cumulative')}</div><div class="stat-val">₹${rangeCumulative.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat"><div class="stat-lbl">● ${i18n.t('fa.label_credits')}</div><div class="stat-val" style="color:#0891b2">+₹${periodCreditTotal.toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    <div class="stat" style="background:#f0fdf4;border:1px solid #16a34a"><div class="stat-lbl" style="color:#16a34a">${i18n.t('rp.running_net')}</div><div class="stat-val" style="color:${netBalance >= 0 ? '#16a34a' : '#dc2626'}">${netBalance >= 0 ? '+' : ''}₹${Math.abs(netBalance).toLocaleString(locale, { maximumFractionDigits: 0 })}</div></div>
    ${totalQty > 0 ? `<div class="stat"><div class="stat-lbl">${i18n.t('rp.col_qty')}</div><div class="stat-val">${totalQty % 1 === 0 ? totalQty : totalQty.toFixed(2)}</div></div>` : ''}
    ` : `
    ${ch1RangeTotal > 0 ? `<div class="stat" style="background:#f0fdf4"><div class="stat-lbl" style="color:#16a34a">${ch1Label}</div><div class="stat-val" style="color:#16a34a">${ch1RangeTotal % 1 === 0 ? ch1RangeTotal : ch1RangeTotal.toFixed(2)}</div></div>` : ''}
    ${ch2RangeTotal > 0 ? `<div class="stat" style="background:#e0f2fe"><div class="stat-lbl" style="color:#0891b2">${ch2Label}</div><div class="stat-val" style="color:#0891b2">${ch2RangeTotal % 1 === 0 ? ch2RangeTotal : ch2RangeTotal.toFixed(2)}</div></div>` : ''}
    ${periodCreditTotal > 0 ? `<div class="stat"><div class="stat-lbl">● ${i18n.t('fa.label_credits')}</div><div class="stat-val" style="color:#0891b2">+${periodCreditTotal % 1 === 0 ? periodCreditTotal : periodCreditTotal.toFixed(2)}</div></div>` : ''}
    ${isSingleChannelMeasA && ch1RangeTotal > 0 ? `<div class="stat" style="background:#f0fdf4;border:1px solid #16a34a40"><div class="stat-lbl" style="color:#16a34a">${i18n.t('ca.net_balance')}</div><div class="stat-val" style="color:${measRangeNetBal >= 0 ? '#16a34a' : '#dc2626'}">${measRangeNetBal % 1 === 0 ? measRangeNetBal : measRangeNetBal.toFixed(2)} ${ch1Label}</div></div>` : ''}
    `}
  </div>
  ${isFinancial ? `
  <table style="margin-top:12px">
    <tr>
      <th style="width:80px"></th>
      <th>${i18n.t('fa.tbl_average')}</th>
      <th>${i18n.t('fa.tbl_max')}</th>
      <th>${i18n.t('fa.tbl_min')}</th>
      <th>${i18n.t('fa.tbl_median')}</th>
    </tr>
    <tr>
      <td style="font-weight:700;color:#555;font-size:10px;text-transform:uppercase">${i18n.t('rp.col_amount')}</td>
      <td>₹${avg.toFixed(2)}</td>
      <td>₹${maxAmt.toFixed(2)}</td>
      <td>₹${minAmt.toFixed(2)}</td>
      <td>₹${median.toFixed(2)}</td>
    </tr>
    ${quantities.length > 0 ? `<tr>
      <td style="font-weight:700;color:#555;font-size:10px;text-transform:uppercase">${i18n.t('rp.col_qty')}</td>
      <td>${avgQty.toFixed(2)}</td>
      <td>${maxQty % 1 === 0 ? maxQty : maxQty.toFixed(2)}</td>
      <td>${minQty % 1 === 0 ? minQty : minQty.toFixed(2)}</td>
      <td>${medianQty.toFixed(2)}</td>
    </tr>` : ''}
  </table>` : ''}
</div>

${isFinancial ? `
<div class="section">
  <h2>${i18n.t('fa.label_balance_sheet')}</h2>
  ${balanceSheetHtml(cfCredits, cfOutstanding, periodCreditTotal, periodOutstanding, totalCredits, totalOutstanding, netBalance, locale)}
</div>
` : measurementAnalyticsHtml(rangeStatus, rangeCredit, gem, locale)}

${chartsHtml(rangeCompleted, gem, locale)}

<div class="section" style="page-break-before:always">
  <h2>${i18n.t('rp.section_ledger')} (${ledger.length} ${i18n.t('fa.entries')})</h2>
  ${ledgerTableHtml(ledger, locale, isFinancial, showNetTotal, ch1Label, ch2Label, cfOutstanding, cfCredits, cfCh1, cfCh2)}
  <div class="fifo-note">${i18n.t('ca.info_fifo_disclaimer')}</div>
</div>

${footerHtml(timestamp)}
</body></html>`;

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${gem.name} — ${i18n.t('rp.report_analytics')}` });
      return { success: true, message: 'Analytics report exported.' };
    }
    return { success: true, message: `PDF saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Export failed: ${e?.message ?? 'Unknown error'}` };
  }
}

// ============================================================
// 4. CAPTURE VIEW AS JPG SNAPSHOT (Analytics Dashboard)
// ============================================================
export async function captureAndShareImage(
  viewRef: React.RefObject<any>,
  filename: string
): Promise<ExportResult> {
  try {
    if (!viewRef.current) return { success: false, message: 'No view to capture.' };
    const uri = await captureRef(viewRef, { format: 'jpg', quality: 0.92 });
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', dialogTitle: `Share ${filename}` });
      return { success: true, message: 'Image shared successfully.' };
    }
    return { success: true, message: `Image saved to: ${uri}` };
  } catch (e: any) {
    return { success: false, message: `Capture failed: ${e?.message ?? 'Unknown error'}` };
  }
}
