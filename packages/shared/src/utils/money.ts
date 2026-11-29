/**
 * Pesos as the database gives them, with their centavos: 63 -> "₱63.00", 63.4 -> "₱63.40".
 *
 * This only DISPLAYS an amount. It never rounds one: every fare is worked out in the database (public.calculate_fare), which decides
 * what is charged (Rule 6.1.2), so an amount shown here is always an amount that came from there.
 */
export function formatPeso(amount: number | null | undefined): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return `₱${amount.toFixed(2)}`;
}

/** A total or report figure with thousands separators and its centavos: 12345.6 -> "₱12,345.60". Never rounds to the peso. */
export function formatPesoTotal(amount: number | null | undefined): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A sentence from the database with its amounts written the app's way: "PHP 60.00" / "PHP60" becomes "₱60.00" / "₱60". Nothing else changes. */
export function pesoSigns(text: string): string {
  return text.replace(/\bPHP\s?(?=\d)/g, '₱');
}
