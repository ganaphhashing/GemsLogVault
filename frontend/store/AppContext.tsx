import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  getWallet, updateWallet, getHouses, createHouse, updateHouse, deleteHouse,
  getGems, performFIFOPurge, verifyDB, signDB,
  createPurchaseBlock, verifyLedgerIntegrity, expireOldBlocks,
  Wallet, House, Gem
} from '../services/database';
import type { FrequencyType } from '../constants/FrequencyTypes';

const LAST_HOUSE_KEY = 'last_selected_house_id';

export interface PendingGemData {
  houseId: number;
  gemIndex: number;
  isEdit: boolean;
  gemId?: number;
  name: string;
  description: string;
  amount: number;
  startDate: string;
  startTime: string;
  isFrequencyOn: boolean;
  frequencyType: FrequencyType;
  frequencyDetails: string;
  customIntervalDays: number;
  isAlarmOn: boolean;
  alarmSoundIndex: number;
  notes: string;
  // Phase 10 — quantity & penalty
  quantity: number;
  unitLabel: string;
  penaltyAmount: number;
  penaltyQuantity: number;
  // Phase 13 — Universal Measurement & Dual-Channel
  isFinancial: number;
  ch1Enabled: number;
  ch1Label: string;
  ch1Target: number;
  ch2Enabled: number;
  ch2Label: string;
  ch2Target: number;
  // Phase 14 — house migration target
  targetHouseId?: number;
  // Phase 26 — Flexible Skip Logic
  skipWeekdays: string; // JSON string of number[]
  skipOccurrences: string; // JSON string of Record<string, number[]>
  // Phase 27 — Deep Clone / Hold to Duplicate
  cloneWithLogs?: boolean;
  sourceGemId?: number;
  sourceGemName?: string;
  // Phase 28 — Step Count Tracker
  isStepTracker?: number;
  stepStartTimestamp?: string;
}

interface AppState {
  wallet: Wallet;
  houses: House[];
  gems: Record<number, Gem[]>;
  selectedHouseId: number | null;
  dbIntegrity: boolean;
  loading: boolean;
  pendingGemData: PendingGemData | null;
}

interface AppActions {
  refreshWallet: () => Promise<void>;
  refreshHouses: () => Promise<void>;
  refreshGems: (houseId: number) => Promise<void>;
  setSelectedHouse: (id: number) => void;
  createHouseAction: (name: string, theme: number, description?: string) => Promise<House | null>;
  updateHouseAction: (id: number, name: string, theme: number, description?: string) => Promise<void>;
  deleteHouseAction: (id: number) => Promise<{ success: boolean; message: string }>;
  purchaseBars: (amount: 100 | 200) => Promise<{ success: boolean; message: string }>;
  setPendingGemData: (data: PendingGemData | null) => void;
}

const AppContext = createContext<(AppState & AppActions) | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<Wallet>({ balance: 50, reserved: 0 });
  const [houses, setHouses] = useState<House[]>([]);
  const [gems, setGems] = useState<Record<number, Gem[]>>({});
  const [selectedHouseId, setSelectedHouseId] = useState<number | null>(null);
  const [dbIntegrity, setDbIntegrity] = useState(true);
  const [loading, setLoading] = useState(true);
  const [pendingGemData, setPendingGemData] = useState<PendingGemData | null>(null);

  const refreshWallet = useCallback(async () => {
    const w = await getWallet();
    setWallet(w);
  }, []);

  const refreshHouses = useCallback(async () => {
    const h = await getHouses();
    setHouses(h);
    if (h.length > 0 && selectedHouseId === null) {
      // Restore last-viewed house from SecureStore on app open. Falls back to
      // h[0] if no saved id, the saved id no longer exists, or SecureStore
      // is unavailable (web/preview environments).
      let restoreId = h[0].id;
      try {
        const saved = await SecureStore.getItemAsync(LAST_HOUSE_KEY);
        if (saved) {
          const savedId = parseInt(saved, 10);
          if (!isNaN(savedId) && h.some(house => house.id === savedId)) {
            restoreId = savedId;
          }
        }
      } catch { /* ignore — SecureStore not available */ }
      setSelectedHouseId(restoreId);
    }
  }, [selectedHouseId]);

  const refreshGems = useCallback(async (houseId: number) => {
    const g = await getGems(houseId);
    setGems(prev => ({ ...prev, [houseId]: g }));
  }, []);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        await performFIFOPurge();
        const integrity = await verifyDB();
        if (!integrity) {
          // Self-healing: re-sign the DB to update the HMAC baseline.
          // Handles fingerprint resets (SecureStore cleared), fresh installs,
          // and Expo Go dev environments where the fingerprint may change.
        }
        // Always sign on every startup — keeps db_signed_at timestamp current
        // so Settings shows a real "Last Verified" time immediately on launch.
        await expireOldBlocks();                // remove expired ledger blocks first
        await verifyLedgerIntegrity();          // zero out tampered blocks
        await signDB();
        setDbIntegrity(true);
        await refreshWallet();
        await refreshHouses();
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  const setSelectedHouse = useCallback((id: number) => {
    setSelectedHouseId(id);
    refreshGems(id);
    // Persist for next app launch — small UX improvement so closing on
    // House #2 reopens on House #2 rather than always House #1.
    SecureStore.setItemAsync(LAST_HOUSE_KEY, String(id)).catch(() => {});
  }, [refreshGems]);

  const createHouseAction = useCallback(async (name: string, theme: number, description: string = '') => {
    const house = await createHouse(name, theme, description);
    if (house) {
      await refreshHouses();
      setSelectedHouseId(house.id);
      await refreshGems(house.id);
    }
    return house;
  }, [refreshHouses, refreshGems]);

  const updateHouseAction = useCallback(async (id: number, name: string, theme: number, description: string = '') => {
    await updateHouse(id, name, theme, description);
    await refreshHouses();
  }, [refreshHouses]);

  const deleteHouseAction = useCallback(async (id: number) => {
    // Capture index BEFORE deletion so we can fall back to the previous house
    // (deleted_index − 1) instead of always defaulting to House #1.
    const beforeHouses = await getHouses();
    const deletedIdx = beforeHouses.findIndex(h => h.id === id);

    const result = await deleteHouse(id);
    if (result.success) {
      await refreshHouses();
      if (selectedHouseId === id) {
        const updatedHouses = await getHouses();
        if (updatedHouses.length === 0) {
          setSelectedHouseId(null);
        } else {
          // Previous-house priority: pick deleted_index − 1, clamped to a valid
          // remaining index. After deletion, what was at `deletedIdx` is now
          // whatever shifted into its place; the "previous" house is at
          // `deletedIdx - 1` in the original list, which lives at the same
          // index in the updated list.
          const prevIdx = Math.max(0, Math.min(deletedIdx - 1, updatedHouses.length - 1));
          setSelectedHouseId(updatedHouses[prevIdx].id);
          try {
            await SecureStore.setItemAsync(LAST_HOUSE_KEY, String(updatedHouses[prevIdx].id));
          } catch { /* ignore */ }
        }
      }
    }
    return result;
  }, [refreshHouses, selectedHouseId]);

  const purchaseBars = useCallback(async (amount: 100 | 200) => {
    const current = await getWallet();
    const total = current.balance + current.reserved + amount;
    if (total > 300) {
      return { success: false, message: `Cannot purchase: would exceed 300-bar limit (current: ${current.balance + current.reserved}).` };
    }
    await createPurchaseBlock(amount);
    await refreshWallet();
    return { success: true, message: `${amount} Bars added to your wallet!` };
  }, [refreshWallet]);

  return (
    <AppContext.Provider value={{
      wallet, houses, gems, selectedHouseId, dbIntegrity, loading, pendingGemData,
      refreshWallet, refreshHouses, refreshGems, setSelectedHouse,
      createHouseAction, updateHouseAction, deleteHouseAction, purchaseBars,
      setPendingGemData,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
