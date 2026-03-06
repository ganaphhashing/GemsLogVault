/**
 * Global currency / quantity precision utilities with locale support.
 * All monetary and quantity values MUST pass through these before display.
 */
import { Platform, NativeModules } from 'react-native';

export const CALC_LIMIT = 1_000_000_000; // 10^9
export const CALC_LIMIT_MSG = 'The values have crossed the calculations display limit of 10\u2079.';

// ── Locale Detection ──────────────────────────────────────────────────────────

/**
 * Get device locale string (e.g. 'en-IN', 'en-US', 'de-DE')
 */
function getDeviceLocale(): string {
  try {
    if (Platform.OS === 'ios') {
      const settings = NativeModules.SettingsManager?.settings;
      return settings?.AppleLocale || settings?.AppleLanguages?.[0] || 'en-IN';
    } else if (Platform.OS === 'android') {
      return NativeModules.I18nManager?.localeIdentifier || 'en-IN';
    }
    // Web: Use navigator.language
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language;
    }
  } catch {
    // Fallback
  }
  return 'en-IN';
}

/**
 * Get currency symbol and locale settings based on device locale
 */
interface CurrencyConfig {
  symbol: string;
  locale: string;
  code: string;
}

function getCurrencyConfig(): CurrencyConfig {
  const locale = getDeviceLocale();
  const country = locale.split('-')[1]?.toUpperCase() || locale.split('_')[1]?.toUpperCase() || '';
  
  // Map common countries to their currencies
  const currencyMap: Record<string, { symbol: string; code: string }> = {
    IN: { symbol: '₹', code: 'INR' },
    US: { symbol: '$', code: 'USD' },
    GB: { symbol: '£', code: 'GBP' },
    EU: { symbol: '€', code: 'EUR' },
    DE: { symbol: '€', code: 'EUR' },
    FR: { symbol: '€', code: 'EUR' },
    IT: { symbol: '€', code: 'EUR' },
    ES: { symbol: '€', code: 'EUR' },
    JP: { symbol: '¥', code: 'JPY' },
    CN: { symbol: '¥', code: 'CNY' },
    AU: { symbol: 'A$', code: 'AUD' },
    CA: { symbol: 'C$', code: 'CAD' },
    AE: { symbol: 'د.إ', code: 'AED' },
    SG: { symbol: 'S$', code: 'SGD' },
    BR: { symbol: 'R$', code: 'BRL' },
    MX: { symbol: 'MX$', code: 'MXN' },
    ZA: { symbol: 'R', code: 'ZAR' },
    RU: { symbol: '₽', code: 'RUB' },
    KR: { symbol: '₩', code: 'KRW' },
    TH: { symbol: '฿', code: 'THB' },
    ID: { symbol: 'Rp', code: 'IDR' },
    MY: { symbol: 'RM', code: 'MYR' },
    PH: { symbol: '₱', code: 'PHP' },
    PK: { symbol: '₨', code: 'PKR' },
    BD: { symbol: '৳', code: 'BDT' },
    NG: { symbol: '₦', code: 'NGN' },
    EG: { symbol: 'E£', code: 'EGP' },
    SA: { symbol: '﷼', code: 'SAR' },
    NZ: { symbol: 'NZ$', code: 'NZD' },
    CH: { symbol: 'CHF', code: 'CHF' },
    SE: { symbol: 'kr', code: 'SEK' },
    NO: { symbol: 'kr', code: 'NOK' },
    DK: { symbol: 'kr', code: 'DKK' },
    PL: { symbol: 'zł', code: 'PLN' },
    TR: { symbol: '₺', code: 'TRY' },
    IL: { symbol: '₪', code: 'ILS' },
  };
  
  const config = currencyMap[country] || { symbol: '₹', code: 'INR' };
  return { ...config, locale };
}

// Cache the config for performance
let _currencyConfig: CurrencyConfig | null = null;
export function getCurrency(): CurrencyConfig {
  if (!_currencyConfig) {
    _currencyConfig = getCurrencyConfig();
  }
  return _currencyConfig;
}

/** Get just the currency symbol */
export function getCurrencySymbol(): string {
  return getCurrency().symbol;
}

// ── Rounding & Validation ─────────────────────────────────────────────────────

/**
 * Round to exactly 2 decimal places using standardized formula.
 * This prevents floating-point errors (e.g., 0.12 * 2 = 0.24, not 0.06).
 * Formula: Math.round(n * 100) / 100
 */
export function roundCurrency(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Multiply two numbers and round to 2 decimal places.
 * Use this for all amount * quantity calculations.
 * Formula: Math.round((a * b) * 100) / 100
 */
export function multiplyAndRound(a: number, b: number): number {
  return Math.round((a * b) * 100) / 100;
}

/** Round a quantity to 2 decimal places */
export function roundQty(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Returns true if the absolute value exceeds 10^9 */
export function isOverLimit(n: number): boolean {
  return Math.abs(n) > CALC_LIMIT;
}

/** Clamp to the calc limit if exceeded */
export function safeCalc(n: number): number {
  if (isOverLimit(n)) return n < 0 ? -CALC_LIMIT : CALC_LIMIT;
  return roundCurrency(n);
}

/**
 * Mask input to allow only valid decimal values with max 2 decimal places.
 * Supports negative numbers (minus sign).
 * @param text - Raw input string
 * @returns Sanitized string
 */
export function maskDecimalInput(text: string): string {
  // Allow empty
  if (!text) return '';
  
  // Allow starting with minus
  const isNegative = text.startsWith('-');
  let sanitized = text.replace(/[^0-9.]/g, '');
  
  // Handle multiple dots
  const parts = sanitized.split('.');
  if (parts.length > 2) {
    sanitized = parts[0] + '.' + parts.slice(1).join('');
  }
  
  // Enforce max 2 decimal places
  if (parts.length === 2 && parts[1].length > 2) {
    sanitized = parts[0] + '.' + parts[1].slice(0, 2);
  }
  
  // Re-add minus sign if present
  if (isNegative && sanitized) {
    sanitized = '-' + sanitized;
  }
  
  return sanitized;
}

/**
 * Mask input for amounts (supports negative for refunds/credits)
 * - Only one optional "-" at start
 * - Only digits and one decimal point
 * - Max 2 decimal places
 */
export function maskAmountInput(text: string): string {
  if (!text) return '';
  
  let result = '';
  let hasDecimal = false;
  let decimalDigits = 0;
  let hasMinus = false;
  
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    
    // Handle minus sign - only at very start (result must be empty)
    if (char === '-') {
      if (result.length === 0 && !hasMinus) {
        result += char;
        hasMinus = true;
      }
      // Skip additional minus signs anywhere else
      continue;
    }
    
    // Handle decimal point - only one allowed
    if (char === '.') {
      if (!hasDecimal) {
        result += char;
        hasDecimal = true;
      }
      // Skip additional decimal points
      continue;
    }
    
    // Handle digits
    if (char >= '0' && char <= '9') {
      if (hasDecimal) {
        // Only allow 2 digits after decimal
        if (decimalDigits < 2) {
          result += char;
          decimalDigits++;
        }
        // Skip additional digits after 2 decimal places
      } else {
        result += char;
      }
      continue;
    }
    
    // Skip all other characters (letters, special chars)
  }
  
  return result;
}

// ── Formatting ────────────────────────────────────────────────────────────────

/**
 * Format currency with locale-appropriate symbol, always 2 decimal places.
 * e.g. ₹20.10, $20.10, €20,10
 */
export function formatCurrency(n: number): string {
  const { symbol, locale } = getCurrency();
  const r = roundCurrency(n);
  
  try {
    // Use Intl.NumberFormat for proper locale formatting
    const formatted = r.toLocaleString(locale, { 
      minimumFractionDigits: 2, 
      maximumFractionDigits: 2 
    });
    return `${symbol}${formatted}`;
  } catch {
    // Fallback
    return `${symbol}${r.toFixed(2)}`;
  }
}

/** Legacy: Format as Indian Rupees for backwards compatibility */
export function formatINR(n: number): string {
  const r = roundCurrency(n);
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Format a quantity — 2 decimal places with optional unit */
export function formatQty(n: number, unit?: string): string {
  const r = roundQty(n);
  const str = r.toLocaleString(getCurrency().locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return unit ? `${str} ${unit}` : str;
}

/**
 * Format amount with currency symbol, always 2 decimals.
 * Shorthand that uses the device's detected currency.
 */
export function fmtAmt(n: number): string {
  return formatCurrency(n);
}

/**
 * Calculate and format unit price: amount / quantity
 */
export function formatUnitPrice(amount: number, quantity: number): string {
  if (quantity === 0) return formatCurrency(0);
  const unitPrice = roundCurrency(amount / quantity);
  return formatCurrency(unitPrice);
}
