export type FrequencyType =
  | 'day' | 'week' | 'fortnight' | 'month'
  | 'quarter' | 'half-year' | 'year' | 'two-years' | 'custom';

export interface FreqOption {
  key: FrequencyType;
  label: string;
  description: string;
  approxDays: number | null;
}

export const FREQ_OPTIONS: FreqOption[] = [
  { key: 'day',        label: 'Day',       description: 'Every Day',         approxDays: 1 },
  { key: 'week',       label: 'Week',      description: 'Every Week',        approxDays: 7 },
  { key: 'fortnight',  label: 'Fortnight', description: 'Every 2 Weeks',     approxDays: 14 },
  { key: 'month',      label: 'Month',     description: 'Every Month',       approxDays: 30 },
  { key: 'quarter',    label: 'Quarter',   description: 'Every 3 Months',    approxDays: 90 },
  { key: 'half-year',  label: 'Half-Year', description: 'Every 6 Months',    approxDays: 180 },
  { key: 'year',       label: 'Year',      description: 'Every Year',        approxDays: 365 },
  { key: 'two-years',  label: '2 Years',   description: 'Every 2 Years',     approxDays: 730 },
  { key: 'custom',     label: 'Custom',    description: 'Every N Days',      approxDays: null },
];

export function freqDescription(type: FrequencyType, customDays?: number): string {
  if (type === 'custom') return `Every ${customDays ?? '?'} Days`;
  return FREQ_OPTIONS.find(f => f.key === type)?.description ?? type;
}

export function mapFreqTypeToLegacy(type: FrequencyType): string {
  if (type === 'day') return 'daily';
  if (type === 'week' || type === 'fortnight') return 'weekly';
  return 'monthly';
}

export const ALARM_SOUNDS = [
  { id: 1,  name: 'Single Beep — Low',   type: 'single', freq: 440  },
  { id: 2,  name: 'Single Beep — Mid',   type: 'single', freq: 550  },
  { id: 3,  name: 'Single Beep — High',  type: 'single', freq: 660  },
  { id: 4,  name: 'Single Beep — Sharp', type: 'single', freq: 880  },
  { id: 5,  name: 'Single Beep — Ultra', type: 'single', freq: 1100 },
  { id: 6,  name: 'Double Beep — Low',   type: 'double', freq: 440  },
  { id: 7,  name: 'Double Beep — Mid',   type: 'double', freq: 550  },
  { id: 8,  name: 'Double Beep — High',  type: 'double', freq: 660  },
  { id: 9,  name: 'Double Beep — Sharp', type: 'double', freq: 880  },
  { id: 10, name: 'Double Beep — Ultra', type: 'double', freq: 1100 },
] as const;
