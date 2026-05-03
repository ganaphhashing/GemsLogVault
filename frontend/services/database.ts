// Web stub for database service — expo-sqlite is native-only
// This in-memory implementation allows the web preview to work

export interface Wallet { balance: number; reserved: number; }
export interface House { id: number; name: string; description: string; theme_index: number; created_at: number; }
export interface Gem {
  id: number; house_id: number; gem_index: number; name: string;
  description: string; status: 'draft' | 'active' | 'stopped';
  amount: number; frequency: 'daily' | 'weekly' | 'monthly' | 'select_days';
  frequency_details: string;
  start_date: string; start_time: string; notes: string; legacy_balance: number;
  committed_at: number | null; created_at: number; updated_at: number;
  is_frequency_on: number;
  frequency_type: string;
  custom_interval_days: number;
  is_alarm_on: number;
  alarm_sound_index: number;
  is_pinned: number;
  sort_order: number;
  edit_count: number;
  quantity: number;
  unit_label: string;
  penalty_amount: number;
  penalty_quantity: number;
  is_trend_on: number;
  // UUID — logical primary key for notifications & future sync
  gem_uuid: string;
  // Phase 13 — Universal Measurement & Dual-Channel
  is_financial: number;
  ch1_enabled: number;
  ch1_label: string;
  ch1_target: number;
  ch2_enabled: number;
  ch2_label: string;
  ch2_target: number;
  // Phase 26 — Flexible Skip Logic
  skip_weekdays: string;
  skip_occurrences: string;
  // Phase 28 — Step Count Tracker
  is_step_tracker: number;
  step_start_timestamp: string;
}
export interface GemLog {
  id: number; gem_id: number; log_date: string; amount: number; notes: string;
  log_status: string; created_at: number;
  quantity: number;
  penalty_amount: number;
  penalty_quantity: number;
  adjustment: number;
  // Phase 13 — dual-channel measurement values
  val1: number;
  val2: number;
  // Phase 14 — credit ledger
  credit_amount: number;
  // Phase 15 — parallel logging
  log_type: string; // 'status' | 'credit'
  // Phase 17 — snapshots for reporting
  balance_snapshot?: number;
  credit_snapshot?: number;
}
export interface AuditEntry { id: number; gem_id: number; action: string; details: string; timestamp: number; }

let _wallet: Wallet = { balance: 10, reserved: 0 };
let _houses: House[] = [];
let _gems: Gem[] = [];
let _logs: GemLog[] = [];
let _audit: AuditEntry[] = [];
let _nextGemId = 1;
let _nextLogId = 1;
let _nextAuditId = 1;

export async function getDB(): Promise<any> { return {}; }
export async function getWallet(): Promise<Wallet> { return { ..._wallet }; }
export async function updateWallet(balance: number, reserved: number): Promise<void> { _wallet = { balance, reserved }; }
export async function getHouses(): Promise<House[]> { return [..._houses]; }
export async function getHouse(id: number): Promise<House | null> { return _houses.find(h => h.id === id) ?? null; }
export async function createHouse(name: string, theme_index: number, description: string = ''): Promise<House | null> {
  if (_houses.length >= 15) return null;
  const ids = _houses.map(h => h.id);
  let nextId = 1;
  for (let i = 1; i <= 15; i++) { if (!ids.includes(i)) { nextId = i; break; } }
  const h: House = { id: nextId, name, description, theme_index, created_at: Date.now() };
  _houses.push(h);
  return h;
}
export async function updateHouse(id: number, name: string, theme_index: number, description: string = ''): Promise<void> {
  const h = _houses.find(h => h.id === id);
  if (h) { h.name = name; h.theme_index = theme_index; h.description = description; }
}
export async function deleteHouse(id: number): Promise<{ success: boolean; message: string }> {
  const gems = _gems.filter(g => g.house_id === id);
  if (gems.length > 0) return { success: false, message: `Cannot delete: ${gems.length} gem(s) still exist.` };
  _houses = _houses.filter(h => h.id !== id);
  return { success: true, message: 'House deleted.' };
}
export async function getGems(house_id: number): Promise<Gem[]> {
  return _gems.filter(g => g.house_id === house_id).sort((a, b) =>
    (b.committed_at || b.created_at) - (a.committed_at || a.created_at));
}
export async function getGem(id: number): Promise<Gem | null> { return _gems.find(g => g.id === id) ?? null; }
export async function getGemCountsByHouse(): Promise<Record<number, number>> {
  const out: Record<number, number> = {};
  for (const g of _gems) out[g.house_id] = (out[g.house_id] ?? 0) + 1;
  return out;
}
export async function getSmallestGemIndex(house_id: number): Promise<number> {
  const indices = _gems.filter(g => g.house_id === house_id).map(g => g.gem_index);
  for (let i = 1; i <= 50; i++) { if (!indices.includes(i)) return i; }
  return -1;
}
export async function createActiveGem(
  house_id: number, gemIndex: number, name: string, description: string,
  amount: number, startDate: string, startTime: string,
  isFrequencyOn: number, frequencyType: string, frequencyDetails: string,
  customIntervalDays: number, isAlarmOn: number, alarmSoundIndex: number, notes: string,
  quantity = 1.0, unitLabel = '', penaltyAmount = 0, penaltyQuantity = 0, isTrendOn = 1,
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
  skipWeekdays = '[]', skipOccurrences = '{}'
): Promise<{ gem: Gem | null; error?: string }> {
  const gemIdx = await getSmallestGemIndex(house_id);
  const finalIndex = gemIndex > 0 ? gemIndex : gemIdx;
  if (finalIndex === -1) return { gem: null, error: 'House is full.' };
  if (_wallet.balance < 1) return { gem: null, error: 'Not enough Bars.' };
  const legacyFreq: any = frequencyType === 'day' ? 'daily' : frequencyType === 'week' ? 'weekly' : 'monthly';
  _wallet = { balance: _wallet.balance - 1, reserved: _wallet.reserved };
  const gem: Gem = {
    id: _nextGemId++, house_id, gem_index: finalIndex, name, description,
    status: 'active', amount, frequency: legacyFreq, frequency_details: frequencyDetails,
    start_date: startDate, start_time: startTime, notes, legacy_balance: 0,
    committed_at: Date.now(), created_at: Date.now(), updated_at: Date.now(),
    is_frequency_on: isFrequencyOn, frequency_type: frequencyType,
    custom_interval_days: customIntervalDays, is_alarm_on: isAlarmOn, alarm_sound_index: alarmSoundIndex,
    is_pinned: 0, sort_order: 0, edit_count: 0,
    quantity, unit_label: unitLabel, penalty_amount: penaltyAmount, penalty_quantity: penaltyQuantity,
    is_trend_on: 1, gem_uuid: `web-${_nextGemId}-${Date.now()}`,
    is_financial: isFinancial, ch1_enabled: ch1Enabled, ch1_label: ch1Label, ch1_target: ch1Target,
    ch2_enabled: ch2Enabled, ch2_label: ch2Label, ch2_target: ch2Target,
    skip_weekdays: skipWeekdays, skip_occurrences: skipOccurrences,
  };
  _gems.push(gem);
  _audit.push({ id: _nextAuditId++, gem_id: gem.id, action: 'created', details: `Created Active: ${name}`, timestamp: Date.now() });
  return { gem };
}
export async function createDraftGem(house_id: number, name: string, description: string, amount: number, frequency: 'daily'|'weekly'|'monthly'|'select_days', frequency_details: string, start_date: string, notes: string): Promise<{ gem: Gem | null; error?: string }> {
  const gemIndex = await getSmallestGemIndex(house_id);
  if (gemIndex === -1) return { gem: null, error: 'House is full.' };
  if (_wallet.balance < 1) return { gem: null, error: 'Not enough Bars.' };
  _wallet = { balance: _wallet.balance - 1, reserved: _wallet.reserved + 1 };
  const gem: Gem = {
    id: _nextGemId++, house_id, gem_index: gemIndex, name, description,
    status: 'draft', amount, frequency, frequency_details, start_date,
    start_time: '09:00', notes, legacy_balance: 0, committed_at: null,
    created_at: Date.now(), updated_at: Date.now(),
    is_frequency_on: 1, frequency_type: 'month', custom_interval_days: 14, is_alarm_on: 0, alarm_sound_index: 1,
    is_pinned: 0, sort_order: 0, edit_count: 0,
    quantity: 1, unit_label: '', penalty_amount: 0, penalty_quantity: 0, is_trend_on: 1,
    gem_uuid: `web-draft-${_nextGemId}-${Date.now()}`,
    is_financial: 1, ch1_enabled: 0, ch1_label: '', ch1_target: 0,
    ch2_enabled: 0, ch2_label: '', ch2_target: 0,
    skip_weekdays: '[]', skip_occurrences: '{}',
  };
  _gems.push(gem);
  return { gem };
}
export async function commitDraftGem(id: number): Promise<void> {
  const g = _gems.find(g => g.id === id);
  if (g) { g.status = 'active'; g.committed_at = Date.now(); g.updated_at = Date.now(); }
  _wallet = { balance: _wallet.balance, reserved: Math.max(0, _wallet.reserved - 1) };
}
export async function cancelDraftGem(id: number): Promise<void> {
  _wallet = { balance: _wallet.balance + 1, reserved: Math.max(0, _wallet.reserved - 1) };
  _gems = _gems.filter(g => g.id !== id);
}
export async function editGem(
  id: number, name: string, description: string,
  amount: number, startDate: string, startTime: string,
  isFrequencyOn: number, frequencyType: string, frequencyDetails: string,
  customIntervalDays: number, isAlarmOn: number, alarmSoundIndex: number, notes: string,
  quantity = 1.0, unitLabel = '', penaltyAmount = 0, penaltyQuantity = 0, isTrendOn = 1,
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
  skipWeekdays = '[]', skipOccurrences = '{}'
): Promise<{ success: boolean; error?: string }> {
  if (_wallet.balance < 1) return { success: false, error: 'Not enough Bars.' };
  const g = _gems.find(g => g.id === id);
  const legacyFreq: any = frequencyType === 'day' ? 'daily' : frequencyType === 'week' ? 'weekly' : 'monthly';
  if (g) {
    Object.assign(g, {
      name, description, amount, frequency: legacyFreq, frequency_details: frequencyDetails,
      start_date: startDate, start_time: startTime, notes, updated_at: Date.now(),
      is_frequency_on: isFrequencyOn, frequency_type: frequencyType,
      custom_interval_days: customIntervalDays, is_alarm_on: isAlarmOn, alarm_sound_index: alarmSoundIndex,
      quantity, unit_label: unitLabel, penalty_amount: penaltyAmount, penalty_quantity: penaltyQuantity,
      is_trend_on: isTrendOn,
      status: 'active',
      edit_count: (g.edit_count ?? 0) + 1,
      skip_weekdays: skipWeekdays, skip_occurrences: skipOccurrences,
    });
  }
  _wallet = { balance: _wallet.balance - 1, reserved: _wallet.reserved };
  const today2 = new Date().toISOString().split('T')[0];
  _logs.push({ id: _nextLogId++, gem_id: id, log_date: today2, amount: 0, notes: `Gem edited & reactivated — ${name}`, log_status: 'system', log_type: 'status', quantity: 0, penalty_amount: 0, penalty_quantity: 0, adjustment: 0, val1: 0, val2: 0, credit_amount: 0, created_at: Date.now() });
  _audit.push({ id: _nextAuditId++, gem_id: id, action: 'edited', details: `Name: ${name}, Amount: ₹${amount}, Qty: ${quantity}`, timestamp: Date.now() });
  return { success: true };
}
// Phase 14 — Universal Search & House Migration
export interface GemWithHouse extends Gem {
  house_name: string;
  house_theme_index: number;
}
export async function getAllGemsWithHouse(): Promise<GemWithHouse[]> { return []; }
export async function migrateGemHouse(_gemId: number, _newHouseId: number): Promise<{ success: boolean; error?: string }> { return { success: true }; }

export async function updateGemPin(id: number, isPinned: number): Promise<void> {
  const g = _gems.find(g => g.id === id);
  if (g) { g.is_pinned = isPinned; g.updated_at = Date.now(); }
}
export async function updateGemSortOrders(updates: { id: number; sortOrder: number }[]): Promise<void> {
  for (const { id, sortOrder } of updates) {
    const g = _gems.find(g => g.id === id);
    if (g) g.sort_order = sortOrder;
  }
}
export async function stopGem(id: number): Promise<void> {
  const g = _gems.find(g => g.id === id);
  if (g) { g.status = 'stopped'; g.updated_at = Date.now(); }
  const today = new Date().toISOString().split('T')[0];
  _logs.push({ id: _nextLogId++, gem_id: id, log_date: today, amount: 0, notes: 'Gem paused / stopped', log_status: 'system', log_type: 'status', quantity: 0, penalty_amount: 0, penalty_quantity: 0, adjustment: 0, val1: 0, val2: 0, credit_amount: 0, created_at: Date.now() });
}
export async function renewGem(id: number): Promise<{ success: boolean; error?: string }> {
  if (_wallet.balance < 1) return { success: false, error: 'Not enough Bars.' };
  const g = _gems.find(g => g.id === id);
  if (g) { g.status = 'active'; g.updated_at = Date.now(); }
  _wallet = { balance: _wallet.balance - 1, reserved: _wallet.reserved };
  return { success: true };
}
export async function deleteGem(id: number): Promise<void> {
  const gem = _gems.find(g => g.id === id);
  if (gem?.status === 'draft') _wallet = { balance: _wallet.balance + 1, reserved: Math.max(0, _wallet.reserved - 1) };
  _gems = _gems.filter(g => g.id !== id);
  _logs = _logs.filter(l => l.gem_id !== id);
  _audit = _audit.filter(a => a.gem_id !== id);
}
export async function getTodayLoggedGems(house_id: number): Promise<Set<number>> {
  const today = new Date().toISOString().split('T')[0];
  const houseGemIds = new Set(_gems.filter(g => g.house_id === house_id).map(g => g.id));
  const loggedIds = new Set<number>();
  for (const l of _logs) { if (houseGemIds.has(l.gem_id) && l.log_date === today) loggedIds.add(l.gem_id); }
  return loggedIds;
}
export async function getLogsForGem(gem_id: number): Promise<GemLog[]> { return _logs.filter(l => l.gem_id === gem_id); }
export async function getLogsForRange(gem_id: number, startDate: string, endDate: string): Promise<GemLog[]> {
  return _logs.filter(l => l.gem_id === gem_id && l.log_date >= startDate && l.log_date <= endDate);
}
export async function upsertGemLog(
  gem_id: number, log_date: string, amount: number, notes: string, log_status = 'completed',
  quantity = 0, penalty_amount = 0, penalty_quantity = 0, adjustment = 0,
  val1 = 0, val2 = 0, credit_amount = 0
): Promise<void> {
  const existing = _logs.find(l => l.gem_id === gem_id && l.log_date === log_date);
  if (existing) {
    Object.assign(existing, { amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, created_at: Date.now() });
  } else {
    _logs.push({ id: _nextLogId++, gem_id, log_date, amount, notes, log_status, log_type: 'status', quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, created_at: Date.now() });
  }
}
export async function getRecentLogs(gem_id: number, limit = 90): Promise<GemLog[]> {
  return _logs.filter(l => l.gem_id === gem_id).sort((a, b) => b.log_date.localeCompare(a.log_date)).slice(0, limit);
}
export async function getPeriodLogStatus(gem_id: number, startDate: string, endDate: string): Promise<'completed' | 'missed' | null> {
  const rows = _logs.filter(l => l.gem_id === gem_id && l.log_date >= startDate && l.log_date <= endDate && l.log_status !== 'system');
  if (rows.length === 0) return null;
  return rows[rows.length - 1].log_status === 'missed' ? 'missed' : 'completed';
}
export async function deleteGemLogForDate(gem_id: number, log_date: string): Promise<void> {
  _logs = _logs.filter(l => !(l.gem_id === gem_id && l.log_date === log_date));
}
export async function deleteStatusLogForDate(gem_id: number, log_date: string): Promise<void> {
  _logs = _logs.filter(l => !(l.gem_id === gem_id && l.log_date === log_date && (l.log_type ?? 'status') === 'status'));
}
export async function deleteGemLog(id: number): Promise<void> { _logs = _logs.filter(l => l.id !== id); }

// Phase 27 — Deep Clone stub for web
export async function cloneGemLogs(_sId: number, _nId: number, _name: string, _bal: number): Promise<void> {}

// Phase 28 — Step Tracker stubs for web
export async function getActiveGems(): Promise<Gem[]> { return _gems.filter(g => g.status === 'active'); }
export async function getLogsForGemOnDate(gem_id: number, date: string): Promise<GemLog | null> {
  return _logs.find(l => l.gem_id === gem_id && l.log_date === date && (l.log_type ?? 'status') === 'status') ?? null;
}
export async function addGemLog(
  gem_id: number, log_date: string, amount: number, notes: string, log_status: string, val1 = 0, val2 = 0
): Promise<void> {
  _logs.push({ id: _nextLogId++, gem_id, log_date, amount, notes, log_status, log_type: 'status', quantity: 0, penalty_amount: 0, penalty_quantity: 0, adjustment: 0, val1, val2, credit_amount: 0, created_at: Date.now() });
}

// Phase 15 — stubs for parallel credit logging
export async function upsertCreditLog(gem_id: number, log_date: string, credit_amount: number): Promise<void> {
  if (credit_amount === 0) { _logs = _logs.filter(l => !(l.gem_id === gem_id && l.log_date === log_date && (l.log_type ?? 'status') === 'credit')); return; }
  const existing = _logs.find(l => l.gem_id === gem_id && l.log_date === log_date && (l.log_type ?? 'status') === 'credit');
  if (existing) { existing.credit_amount = credit_amount; } else {
    _logs.push({ id: Date.now(), gem_id, log_date, amount: 0, notes: '', log_status: 'credit', quantity: 0, penalty_amount: 0, penalty_quantity: 0, adjustment: 0, val1: 0, val2: 0, credit_amount, log_type: 'credit', created_at: Date.now() } as any);
  }
}
export async function getLogCountForGem(gem_id: number): Promise<number> {
  return _logs.filter(l => l.gem_id === gem_id && l.log_status !== 'system').length;
}
export async function getLastLogCreatedAts(gem_ids: number[]): Promise<Record<number, number | null>> {
  const result: Record<number, number | null> = {};
  for (const id of gem_ids) result[id] = null;
  for (const l of _logs) {
    if (gem_ids.includes(l.gem_id) && l.log_status !== 'system') {
      if (result[l.gem_id] === null || l.created_at > (result[l.gem_id] as number)) {
        result[l.gem_id] = l.created_at;
      }
    }
  }
  return result;
}
export async function getLastLogDates(gem_ids: number[]): Promise<Record<number, string | null>> {
  const result: Record<number, string | null> = {};
  for (const id of gem_ids) result[id] = null;
  for (const l of _logs) {
    if (gem_ids.includes(l.gem_id)) {
      if (!result[l.gem_id] || l.log_date > (result[l.gem_id] as string)) {
        result[l.gem_id] = l.log_date;
      }
    }
  }
  return result;
}
export async function addAudit(gem_id: number, action: string, details: string): Promise<void> {
  _audit.push({ id: _nextAuditId++, gem_id, action, details, timestamp: Date.now() });
}
export async function getAudit(gem_id: number): Promise<AuditEntry[]> {
  return _audit.filter(a => a.gem_id === gem_id).sort((a, b) => b.timestamp - a.timestamp);
}
export async function getAllPurchaseBlocks(): Promise<any[]> { return []; }
export async function createPurchaseBlock(amount: number): Promise<void> {}
export async function verifyLedgerIntegrity(): Promise<{ violations: number[] }> { return { violations: [] }; }
export async function expireOldBlocks(): Promise<void> {}
export async function debugTamperBlock(purchaseId: number): Promise<void> {}
export async function setMeta(key: string, value: string): Promise<void> {}
export async function getMeta(key: string): Promise<string | null> { return null; }
export async function signDB(): Promise<void> {}
export async function verifyDB(): Promise<boolean> { return true; }
export async function performFIFOPurge(): Promise<number> { return 0; }
export async function exportAllData(): Promise<object> {
  return { wallet: [_wallet], houses: _houses, gems: _gems, gem_logs: _logs, audit_log: _audit, metadata: [] };
}
export async function importAllData(data: any): Promise<void> {
  _wallet = data.wallet?.[0] ?? { balance: 10, reserved: 0 };
  _houses = data.houses ?? [];
  _gems = data.gems ?? [];
  _logs = data.gem_logs ?? [];
  _audit = data.audit_log ?? [];
}
export async function getSmallestHouseIndex(existing: number[]): Promise<number> {
  for (let i = 1; i <= 15; i++) { if (!existing.includes(i)) return i; }
  return -1;
}
