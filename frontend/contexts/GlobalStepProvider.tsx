/**
 * GlobalStepProvider — Runs the step-tracker subscription at the ROOT level
 * so steps accumulate regardless of which House is currently open (or which
 * tab is mounted). Previously, subscriptions were created inside the Home
 * screen's `useEffect` on `localGems` (the currently-selected house only)
 * — gems in other houses silently stopped counting.
 *
 * Responsibilities:
 *   1. Load every `is_step_tracker && status=='active'` gem across ALL houses.
 *   2. Start a foreground `Pedometer.watchStepCount` subscription per gem.
 *   3. Maintain a Map<gemId, {steps, timeMin}> exposed via `useGlobalSteps()`.
 *   4. Show/hide the sticky Android foreground notification automatically
 *      based on the live active-step-gem count.
 *   5. Auto-refresh (query `getTodaySteps`) when the app returns to the
 *      foreground, so users see accurate numbers after long background gaps.
 */

import React, {
  createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import {
  getTodaySteps, startStepSubscription, stopStepSubscription,
} from '../services/stepTrackerService';
import {
  refreshPersistentStepNotification, registerBackgroundStepTask,
} from '../services/backgroundStepTask';
import type { Gem } from '../services/database';

type StepInfo = { steps: number; timeMin: number };
type GemLite = Pick<Gem, 'id' | 'ch1_target' | 'is_step_tracker' | 'status' | 'step_start_timestamp'>;

interface Ctx {
  stepsByGemId: Record<number, StepInfo>;
  refresh: () => Promise<void>;
}

const StepContext = createContext<Ctx>({ stepsByGemId: {}, refresh: async () => {} });

export function useGlobalSteps(): Ctx {
  return useContext(StepContext);
}

export function GlobalStepProvider({ children }: { children: ReactNode }) {
  const [stepsByGemId, setStepsByGemId] = useState<Record<number, StepInfo>>({});
  const activeRef = useRef<Set<number>>(new Set()); // gemIds currently subscribed

  const syncActiveGems = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const { getActiveGems } = await import('../services/database');
      const allGems = await getActiveGems();
      const now = new Date();
      const stepGems = (allGems as GemLite[]).filter(
        g => g.is_step_tracker === 1
          && g.status === 'active'
          && g.step_start_timestamp
          && new Date(g.step_start_timestamp) <= now,
      );
      const desiredIds = new Set(stepGems.map(g => g.id));

      // Stop subscriptions for gems no longer active
      for (const oldId of Array.from(activeRef.current)) {
        if (!desiredIds.has(oldId)) {
          stopStepSubscription(oldId);
          activeRef.current.delete(oldId);
          setStepsByGemId(prev => {
            const next = { ...prev };
            delete next[oldId];
            return next;
          });
        }
      }

      // Start subscriptions + initial load for newly-active gems
      for (const gem of stepGems) {
        if (activeRef.current.has(gem.id)) continue;
        activeRef.current.add(gem.id);
        try {
          const initial = await getTodaySteps(gem.id);
          setStepsByGemId(prev => ({ ...prev, [gem.id]: initial }));
        } catch { /* ignore */ }
        startStepSubscription(gem as any, (steps, timeMin) => {
          setStepsByGemId(prev => ({ ...prev, [gem.id]: { steps, timeMin } }));
        });
      }

      // Refresh every already-subscribed gem's count (cheap DB read; catches
      // steps that accumulated while the app was backgrounded or on another
      // tab and the in-memory counter fell behind).
      for (const gem of stepGems) {
        try {
          const fresh = await getTodaySteps(gem.id);
          setStepsByGemId(prev => ({ ...prev, [gem.id]: fresh }));
        } catch { /* ignore */ }
      }

      // Keep the sticky foreground notification + background task in sync
      // with the true live step-gem count (0 → hide).
      await refreshPersistentStepNotification(stepGems.length);
      if (stepGems.length > 0) {
        await registerBackgroundStepTask();
      }
    } catch {
      // Silent — DB may not be ready on very first mount
    }
  }, []);

  // Initial mount + re-sync whenever app returns to foreground.
  useEffect(() => {
    syncActiveGems();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') syncActiveGems();
    });
    return () => {
      sub.remove();
      // Tear down all subscriptions on unmount (app is closing)
      for (const id of Array.from(activeRef.current)) stopStepSubscription(id);
      activeRef.current.clear();
    };
  }, [syncActiveGems]);

  return (
    <StepContext.Provider value={{ stepsByGemId, refresh: syncActiveGems }}>
      {children}
    </StepContext.Provider>
  );
}
