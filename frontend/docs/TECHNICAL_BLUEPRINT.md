# GemsLogVault — Technical Blueprint v1.0
## Final Architectural Report & Logic Audit (Simplified Security Edition)

**Document Version:** 1.0  
**Last Updated:** December 2025  
**Build Status:** Pre-Deployment Ready

---

## Table of Contents
1. [Core Business Logic & State Management](#1-core-business-logic--state-management)
2. [Notification & Alarm Orchestration](#2-notification--alarm-orchestration)
3. [System Mind Map](#3-system-mind-map)
4. [Future Payment Architecture](#4-future-payment-architecture)
5. [Zero-Cloud Verification](#5-zero-cloud-verification)

---

## 1. Core Business Logic & State Management

### 1.1 Financial Engine

#### `multiplyAndRound()` — The Currency Precision Formula

```typescript
// Location: /frontend/utils/currency.ts

export function multiplyAndRound(a: number, b: number): number {
  return Math.round((a * b) * 100) / 100;
}
```

**Mathematical Breakdown:**
1. **Input:** Two floating-point numbers (e.g., amount = 49.99, quantity = 3)
2. **Step 1:** Multiply raw values: `49.99 × 3 = 149.97`
3. **Step 2:** Scale to cents: `149.97 × 100 = 14997`
4. **Step 3:** Round to nearest integer: `Math.round(14997) = 14997`
5. **Step 4:** Scale back to currency: `14997 / 100 = 149.97`

**Why This Matters:**
JavaScript's IEEE 754 floating-point can cause precision errors:
```
0.1 + 0.2 = 0.30000000000000004  // WRONG
Math.round((0.1 + 0.2) * 100) / 100 = 0.3  // CORRECT
```

**Usage Context:**
- `Done Total = multiplyAndRound(Amount, Quantity) + Adjustment`
- `Missed Total = multiplyAndRound(PenaltyAmount, PenaltyQuantity) + Adjustment`

#### Bar Wallet System

**Initial State:**
```sql
-- Location: /frontend/services/database.native.ts (line 102-103)
INSERT OR IGNORE INTO wallet (id, balance, reserved) VALUES (1, 50, 0)
```

**Wallet Schema:**
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| balance | INTEGER | 50 | Available Bars |
| reserved | INTEGER | 0 | Bars reserved for draft gems (legacy) |

**Bar Deduction Rules:**

| Action | Cost | Function | Line |
|--------|------|----------|------|
| Create Active Gem | -1 Bar | `createActiveGem()` | 244 |
| Edit Gem | -1 Bar | `editGem()` | 332 |
| Renew Stopped Gem | -1 Bar | `renewGem()` | 376 |
| Delete Draft Gem | +1 Bar (refund) | `deleteGem()` | 388 |

**Wallet Limit:**
```typescript
// Location: /frontend/store/AppContext.tsx (lines 133-141)
const purchaseBars = async (amount: 100 | 200) => {
  const total = current.balance + current.reserved + amount;
  if (total > 300) {
    return { success: false, message: 'Cannot exceed 300-bar limit' };
  }
  // ... purchase logic
};
```

**Maximum Wallet Capacity:** 300 Bars

#### Penalty Deduction Logic

**Penalty Formula (for Missed status):**
```
Missed Total = (Penalty Amount × Penalty Quantity) + Adjustment
```

**Database Storage:**
```typescript
// Location: /frontend/services/database.native.ts (line 421)
export async function upsertGemLog(
  gem_id, log_date, amount, notes, log_status,
  quantity, penalty_amount, penalty_quantity, adjustment
)
```

**Penalty Fields in Gem Schema:**
```sql
penalty_amount REAL NOT NULL DEFAULT 0
penalty_quantity REAL NOT NULL DEFAULT 0
```

---

### 1.2 The "Gem" Lifecycle

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        GEM STATE MACHINE                                │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  ┌──────────┐    createActiveGem()    ┌──────────┐                     │
│  │ (Start)  │ ─────────────────────── │  ACTIVE  │                     │
│  └──────────┘         -1 Bar          └────┬─────┘                     │
│                                            │                            │
│       ┌────────────────────────────────────┼─────────────────────────┐ │
│       │                                    │                         │ │
│       ▼                                    ▼                         ▼ │
│  ┌─────────────┐                    ┌─────────────┐           ┌───────┐│
│  │   LOGGED    │                    │   MISSED    │           │STOPPED││
│  │ (completed) │                    │  (penalty)  │           │       ││
│  └─────────────┘                    └─────────────┘           └───┬───┘│
│       │                                    │                      │    │
│       │ handleGemLogged()                  │ handleGemLogged()    │    │
│       │ → Cancel alarm                     │ → Cancel alarm       │    │
│       │ → Schedule next                    │ → Schedule next      │    │
│       ▼                                    ▼                      │    │
│  ┌─────────────────────────────────────────────┐                  │    │
│  │          NEXT PERIOD SCHEDULED              │◄─────────────────┘    │
│  │   (Alarm set for next occurrence)           │  renewGem() -1 Bar   │
│  └─────────────────────────────────────────────┘                       │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

**State Definitions:**

| State | Database Value | Triggers | Exit Conditions |
|-------|----------------|----------|-----------------|
| **Active** | `status='active'` | Gem creation, renewal, edit | Log entry, stop, delete |
| **Logged (Success)** | `log_status='completed'` | User marks "Done" | Period ends, next cycle |
| **Missed (Penalty)** | `log_status='missed'` | User marks "Missed" | Period ends, next cycle |
| **Stopped** | `status='stopped'` | User pauses gem | renewGem() |
| **System** | `log_status='system'` | Auto-generated events | N/A (read-only) |

---

### 1.3 SQLite & Secure Storage

#### Database Schema

```sql
-- Location: /frontend/services/database.native.ts

-- Core Tables
wallet (id, balance, reserved)
houses (id, name, description, theme_index, created_at)
gems (id, house_id, gem_index, name, description, status, amount, ...)
gem_logs (id, gem_id, log_date, amount, notes, log_status, ...)
audit_log (id, gem_id, action, details, timestamp)
metadata (key, value)

-- Database Configuration
PRAGMA journal_mode = WAL;       -- Write-Ahead Logging for crash recovery
PRAGMA foreign_keys = ON;        -- Referential integrity enforcement
```

#### HMAC Integrity Signing

```typescript
// Location: /frontend/services/database.native.ts (lines 516-527)

export async function signDB(): Promise<void> {
  const payload = JSON.stringify({ houses, gems, wallet });
  const hmac = await computeHMAC(payload);  // SHA-256 based
  await setMeta('db_hmac', hmac);
  await setMeta('db_signed_at', String(Date.now()));
}
```

**Integrity Verification Flow:**
1. App startup → `verifyDB()` computes fresh HMAC
2. Compare against stored `db_hmac` in metadata table
3. Mismatch → `dbIntegrity: false` → Warning shown to user

#### Secure Storage (expo-secure-store)

**Legal Consent Flag:**
```typescript
// Location: /frontend/app/_layout.tsx (lines 14, 44-50)

const CONSENT_KEY = 'legal_consent_v1';

// Check consent on app load
const accepted = await SecureStore.getItemAsync(CONSENT_KEY);
if (accepted !== 'true') {
  setShowLegal(true);  // Block access until consent given
}

// Store consent after user accepts
await SecureStore.setItemAsync(CONSENT_KEY, 'true');
```

**Platform-Specific Storage:**
- **iOS:** Keychain Services (encrypted)
- **Android:** EncryptedSharedPreferences + Keystore
- **Web:** Fallback to localStorage (less secure)

**Other Secure Storage Keys:**
| Key | Purpose |
|-----|---------|
| `legal_consent_v1` | Legal disclaimer acceptance |
| `app_language` | User's language preference |

---

## 2. Notification & Alarm Orchestration

### 2.1 Single-Trigger Logic

**Core Principle:** One gem event → One notification → Never duplicated.

```typescript
// Location: /frontend/services/alarmService.ts (lines 120-134)

export async function scheduleGemAlarm(params): Promise<string | null> {
  // CRITICAL: Cancel ALL existing alarms for this gem FIRST
  await cancelGemAlarm(gemId);  // Line 123
  
  // Only then schedule the new alarm
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: `Gem Reminder: ${gemName}`,
      data: { gemId, type: 'gem-alarm' },  // Tagged for identification
      priority: Notifications.AndroidNotificationPriority.HIGH,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerDate,
      channelId: Platform.OS === 'android' ? 'gem-alarms' : undefined,
    },
  });
  return id;
}
```

**Why This Works:**
1. `cancelGemAlarm(gemId)` iterates ALL scheduled notifications
2. Filters by `content.data.gemId === gemId`
3. Cancels each match before scheduling new
4. Result: Only ONE notification per gemId exists at any time

---

### 2.2 Suppression Engine

**Trigger Points for `cancelGemAlarm()`:**

| Location | File | Function | Trigger |
|----------|------|----------|---------|
| Quick-Log (Done) | `index.tsx:533` | `handleGemLogged(gem)` | User marks Done |
| Quick-Log (Missed) | `index.tsx:542` | `handleGemLogged(gem)` | User marks Missed |
| Calendar (Today) | `CalendarAudit.tsx:120,129` | `cancelGemAlarmById(gemId)` | Log for today |
| Bulk Fill (Today) | `CalendarAudit.tsx:218-221` | `cancelGemAlarmById(gemId)` | Range includes today |
| Stop Gem | `ActionHeader.tsx:35` | `cancelGemAlarmById(gem.id)` | User stops gem |
| Delete Gem | `ActionHeader.tsx:46` | `cancelGemAlarmById(gem.id)` | User deletes gem |

**`handleGemLogged()` Function:**
```typescript
// Location: /frontend/services/alarmService.ts (lines 175-186)

export async function handleGemLogged(gem: Gem): Promise<void> {
  // 1. ALWAYS cancel existing alarm (suppression)
  await cancelGemAlarm(gem.id);
  
  // 2. Schedule NEXT occurrence (if recurrence enabled)
  if (gem.is_alarm_on && gem.is_frequency_on) {
    await scheduleNextOccurrence(gem);
  }
}
```

---

### 2.3 Dual-Trigger Prevention (Alarm vs Overdue)

**Problem:** A gem could receive BOTH:
- High-priority gem alarm (scheduled)
- Low-priority overdue notification (immediate)

**Solution:**
```typescript
// Location: /frontend/services/overdueNotification.ts (lines 32-45)

async function getGemsWithPendingAlarms(): Promise<Set<number>> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    if (data?.type === 'gem-alarm') {
      gemIds.add(data.gemId);  // Track gems with pending alarms
    }
  }
  return gemIds;
}

// In updateOverdueBadge():
const gemsWithAlarms = await getGemsWithPendingAlarms();
const overdueWithoutAlarms = gems.filter(g => !gemsWithAlarms.has(g.id));
// Only notify for gems WITHOUT pending alarms
```

---

### 2.4 Android Battery Optimization (IMPORTANCE_HIGH)

```typescript
// Location: /frontend/services/alarmService.ts (lines 76-99)

export async function setupNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  
  // HIGH-PRIORITY: Gem Alarms (bypasses Doze mode)
  await Notifications.setNotificationChannelAsync('gem-alarms', {
    name: 'Gem Alarms',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#FFD700',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    sound: 'default',
  });
  
  // DEFAULT-PRIORITY: Overdue Reminders (can be delayed)
  await Notifications.setNotificationChannelAsync('overdue-reminders', {
    name: 'Overdue Reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 100],
    sound: 'default',
  });
}
```

**Channel Initialization:**
```typescript
// Location: /frontend/app/_layout.tsx (lines 24-26)

useEffect(() => {
  setupNotificationChannel();  // Called once on app startup
}, []);
```

**Samsung/MIUI/Huawei Compatibility:**
- `IMPORTANCE_HIGH` → System treats as "urgent"
- Bypasses aggressive battery optimization (Doze mode)
- Shows on lock screen immediately
- Produces audible + vibration alert

---

## 3. System Mind Map

### 3.1 Mermaid Diagram

```mermaid
graph TB
    subgraph "Phase 1: App Launch"
        A[App Startup] --> B[WelcomeSplash 2.4s]
        B --> C{Check SecureStore}
        C -->|No Consent| D[LegalConsentModal]
        C -->|Has Consent| E[Main App]
        D -->|Accept| F[Store legal_consent_v1]
        F --> E
    end
    
    subgraph "Phase 2: Core Engine"
        E --> G[House Management]
        G --> H[Wallet System]
        H --> I[Gem Engine]
        I --> J[Bar Deduction]
    end
    
    subgraph "Phase 3: Logging System"
        I --> K[LogEntryModal]
        K --> L[CalendarAudit]
        L --> M[FinancialAnalytics]
        K --> N[upsertGemLog]
        N --> O[handleGemLogged]
        O --> P[Alarm Suppression]
    end
    
    subgraph "Phase 4: Output"
        M --> Q[i18next 15 Languages]
        Q --> R[Export .glv Backup]
        Q --> S[Export PDF Reports]
    end
```

### 3.2 Text-Based System Map

```
GemsLogVault Architecture v1.0
================================

LAYER 0: SECURITY GATE
├── WelcomeSplash (2.4s animation)
└── LegalConsentModal
    └── SecureStore.setItemAsync('legal_consent_v1', 'true')

LAYER 1: PERSISTENCE
├── SQLite (expo-sqlite)
│   ├── wallet
│   ├── houses
│   ├── gems
│   ├── gem_logs
│   ├── audit_log
│   └── metadata (HMAC signatures)
├── SecureStore
│   ├── legal_consent_v1
│   └── app_language
└── HMAC Integrity (computeHMAC → signDB)

LAYER 2: STATE MANAGEMENT
└── AppContext (React Context)
    ├── wallet: { balance, reserved }
    ├── houses: House[]
    ├── gems: Record<houseId, Gem[]>
    ├── selectedHouseId: number
    ├── dbIntegrity: boolean
    └── pendingGemData: PendingGemData

LAYER 3: BUSINESS LOGIC
├── Financial Engine (/utils/currency.ts)
│   ├── multiplyAndRound(a, b)
│   ├── roundCurrency(n)
│   ├── maskAmountInput(text)
│   └── getCurrencySymbol()
├── Period Calculator (/utils/periodUtils.ts)
│   ├── getPeriodBounds(gem)
│   ├── getNextPeriodStart(gem)
│   └── formatDateWith12h(date)
└── Alarm Service (/services/alarmService.ts)
    ├── scheduleGemAlarm(params)
    ├── cancelGemAlarm(gemId)
    ├── handleGemLogged(gem)
    └── setupNotificationChannel()

LAYER 4: UI COMPONENTS
├── Tabs
│   ├── index.tsx (Dashboard + Quick-Log)
│   ├── settings.tsx (Language, Export, About)
│   └── about.tsx (Legal info)
├── Gem Screens
│   ├── [gemId].tsx (Detail view + 4 tabs)
│   ├── new.tsx (Create/Edit form)
│   └── review.tsx (Confirmation)
├── Modals
│   ├── LogEntryModal.tsx (Reusable log entry)
│   ├── CalendarAudit.tsx (Month view)
│   └── LegalConsentModal.tsx (First launch)
└── Charts
    ├── SparklineChart.tsx (7-day)
    └── TrendLineChart.tsx (30-day)

LAYER 5: LOCALIZATION
└── i18next (/i18n/)
    ├── index.ts (config + RTL support)
    └── locales/
        ├── en.ts (English)
        ├── hi.ts (Hindi)
        ├── zh.ts (Mandarin)
        ├── es.ts (Spanish)
        ├── ar.ts (Arabic - RTL)
        ├── fr.ts (French)
        ├── bn.ts (Bengali)
        ├── pt.ts (Portuguese)
        ├── ru.ts (Russian)
        ├── de.ts (German)
        ├── ja.ts (Japanese)
        ├── ko.ts (Korean)
        ├── te.ts (Telugu)
        ├── ta.ts (Tamil)
        └── mr.ts (Marathi)

LAYER 6: EXPORT
├── backup.ts (.glv encrypted backup)
├── pdfExport.ts (Full house report)
└── gemExport.ts
    ├── exportGemPDF(gemId)
    ├── exportMonthlyCalendarPDF(gemId, year, month)
    └── exportAnalyticsPDF(gemId, chartData, stats)
```

---

## 4. Future Payment Architecture (Injection Points)

### 4.1 Current Purchase Flow (SIMULATED)

```typescript
// Location: /frontend/store/AppContext.tsx (lines 133-142)

const purchaseBars = useCallback(async (amount: 100 | 200) => {
  // ──────────────────────────────────────────────────────────────
  // INJECTION POINT: Google Play Billing / Apple StoreKit
  // ──────────────────────────────────────────────────────────────
  // TODO v2: Replace simulation with native IAP
  //
  // Android: com.android.vending.billing (BillingClient)
  // iOS: StoreKit 2 (Product.purchase())
  //
  // SKU Mapping:
  //   amount: 100 → 'bars_100' → $0.99
  //   amount: 200 → 'bars_200' → $1.49
  // ──────────────────────────────────────────────────────────────
  
  const current = await getWallet();
  const total = current.balance + current.reserved + amount;
  
  if (total > 300) {
    return { success: false, message: 'Cannot exceed 300-bar limit' };
  }
  
  // SIMULATED: Instant credit (no real payment)
  await updateWallet(current.balance + amount, current.reserved);
  await refreshWallet();
  
  return { success: true, message: `${amount} Bars added!` };
}, [refreshWallet]);
```

### 4.2 Recommended Integration Points

**File:** `/frontend/store/AppContext.tsx`

```typescript
// ═══════════════════════════════════════════════════════════════════
// PAYMENT INTEGRATION HOOKS (v2.0)
// ═══════════════════════════════════════════════════════════════════

// 1. Import platform-specific billing SDK
// import { ... } from 'react-native-iap';  // or expo-in-app-purchases

// 2. Define product SKUs
const PRODUCT_SKUS = {
  BARS_100: Platform.select({
    ios: 'com.gemslogvault.bars100',
    android: 'bars_100_pack',
  }),
  BARS_200: Platform.select({
    ios: 'com.gemslogvault.bars200',
    android: 'bars_200_pack',
  }),
};

// 3. Initialize billing connection in AppProvider useEffect
useEffect(() => {
  const initBilling = async () => {
    // await IAP.initConnection();
    // await IAP.getProducts({ skus: Object.values(PRODUCT_SKUS) });
  };
  initBilling();
  return () => {
    // IAP.endConnection();
  };
}, []);

// 4. Replace purchaseBars() with native IAP flow
const purchaseBars = async (amount: 100 | 200) => {
  const sku = amount === 100 ? PRODUCT_SKUS.BARS_100 : PRODUCT_SKUS.BARS_200;
  
  try {
    // const purchase = await IAP.requestPurchase({ sku });
    // await IAP.finishTransaction({ purchase });
    
    // On success, credit bars to wallet
    const current = await getWallet();
    await updateWallet(current.balance + amount, current.reserved);
    
    return { success: true, message: `${amount} Bars purchased!` };
  } catch (error) {
    return { success: false, message: error.message };
  }
};
```

### 4.3 UI Integration Points

**File:** `/frontend/app/(tabs)/index.tsx` (Wallet Modal)

Current wallet UI at approximately lines 800-900 handles:
- Display of current balance
- "Buy 100 Bars" / "Buy 200 Bars" buttons
- Success/error toast messages

**Recommended Changes:**
1. Add loading state during IAP flow
2. Add price labels from store (fetched dynamically)
3. Add "Restore Purchases" button for iOS compliance

---

## 5. Zero-Cloud Verification

### 5.1 External Network Call Audit

**Scan Command:**
```bash
grep -rn "fetch\|axios\|http://\|https://\|api\." \
  --include="*.ts" --include="*.tsx" \
  /frontend/services/ /frontend/app/ /frontend/components/
```

**Result:** ✅ **ZERO MATCHES**

### 5.2 Data Storage Verification

| Data Type | Storage Location | Cloud Sync |
|-----------|------------------|------------|
| Gems, Logs, Audit | SQLite (`gemslogvault.db`) | ❌ None |
| Legal Consent | expo-secure-store | ❌ None |
| Language Preference | expo-secure-store | ❌ None |
| Backup Files | Device filesystem (`.glv`) | ❌ None |
| PDF Exports | Device filesystem | ❌ None |

### 5.3 Third-Party SDK Network Analysis

| Package | Purpose | Network Calls |
|---------|---------|---------------|
| expo-sqlite | Local database | ❌ None |
| expo-secure-store | Encrypted storage | ❌ None |
| expo-notifications | Local scheduling | ❌ None (local only) |
| expo-print | PDF generation | ❌ None |
| expo-sharing | Native share sheet | ❌ None |
| i18next | Localization | ❌ None (bundled) |
| date-fns | Date utilities | ❌ None |
| react-native-reanimated | Animations | ❌ None |

### 5.4 Explicit Confirmation

```
╔══════════════════════════════════════════════════════════════════════╗
║                                                                      ║
║   ZERO-CLOUD VERIFICATION CERTIFICATE                                ║
║   ────────────────────────────────────                               ║
║                                                                      ║
║   ✓ All user data stored locally in SQLite                          ║
║   ✓ No Firebase, Supabase, or cloud database integration            ║
║   ✓ No analytics SDKs (Google Analytics, Mixpanel, etc.)            ║
║   ✓ No crash reporting SDKs (Sentry, Crashlytics)                   ║
║   ✓ No remote configuration services                                ║
║   ✓ No user accounts or authentication servers                      ║
║   ✓ No telemetry or usage tracking                                  ║
║   ✓ Backup files (.glv) encrypted locally, never uploaded           ║
║                                                                      ║
║   DATA SOVEREIGNTY: 100% LOCAL                                       ║
║                                                                      ║
╚══════════════════════════════════════════════════════════════════════╝
```

---

## Appendix A: File Reference Index

| Category | File | Key Functions |
|----------|------|---------------|
| Database | `services/database.native.ts` | getDB, createActiveGem, upsertGemLog |
| Currency | `utils/currency.ts` | multiplyAndRound, maskAmountInput |
| Alarms | `services/alarmService.ts` | scheduleGemAlarm, handleGemLogged |
| Overdue | `services/overdueNotification.ts` | updateOverdueBadge |
| Export | `services/gemExport.ts` | exportGemPDF, exportMonthlyCalendarPDF |
| Backup | `services/backup.ts` | exportEncryptedBackup, importBackup |
| State | `store/AppContext.tsx` | AppProvider, purchaseBars |
| i18n | `i18n/index.ts` | SUPPORTED_LANGUAGES, applyRTL |
| Layout | `app/_layout.tsx` | Legal gate, RTL init, channel setup |

---

## Appendix B: Database Schema (Complete)

```sql
-- Wallet
CREATE TABLE wallet (
  id INTEGER PRIMARY KEY DEFAULT 1,
  balance INTEGER NOT NULL DEFAULT 50,
  reserved INTEGER NOT NULL DEFAULT 0
);

-- Houses
CREATE TABLE houses (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  theme_index INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Gems
CREATE TABLE gems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  house_id INTEGER NOT NULL,
  gem_index INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',  -- 'draft' | 'active' | 'stopped'
  amount REAL NOT NULL DEFAULT 0,
  frequency TEXT NOT NULL DEFAULT 'monthly',
  frequency_details TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  start_time TEXT NOT NULL DEFAULT '09:00',
  notes TEXT NOT NULL DEFAULT '',
  legacy_balance REAL NOT NULL DEFAULT 0,
  committed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  is_frequency_on INTEGER NOT NULL DEFAULT 1,
  frequency_type TEXT NOT NULL DEFAULT 'month',
  custom_interval_days INTEGER NOT NULL DEFAULT 14,
  is_alarm_on INTEGER NOT NULL DEFAULT 0,
  alarm_sound_index INTEGER NOT NULL DEFAULT 1,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  edit_count INTEGER NOT NULL DEFAULT 0,
  quantity REAL NOT NULL DEFAULT 1.0,
  unit_label TEXT NOT NULL DEFAULT '',
  penalty_amount REAL NOT NULL DEFAULT 0,
  penalty_quantity REAL NOT NULL DEFAULT 0,
  is_trend_on INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (house_id) REFERENCES houses(id)
);

-- Gem Logs
CREATE TABLE gem_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gem_id INTEGER NOT NULL,
  log_date TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  log_status TEXT NOT NULL DEFAULT 'completed',  -- 'completed' | 'missed' | 'system'
  quantity REAL NOT NULL DEFAULT 0,
  penalty_amount REAL NOT NULL DEFAULT 0,
  penalty_quantity REAL NOT NULL DEFAULT 0,
  adjustment REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (gem_id) REFERENCES gems(id) ON DELETE CASCADE
);

-- Audit Log
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gem_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  timestamp INTEGER NOT NULL
);

-- Metadata (HMAC, settings)
CREATE TABLE metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

---

**Document End**  
**Classification:** Internal Technical Reference  
**Distribution:** Development Team Only
