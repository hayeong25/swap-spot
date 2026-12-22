export const alertCooldownMs = 60 * 60_000;

export function mayTrigger(alert: { is_active: boolean; last_triggered_at: string | null }, now: Date): boolean {
  return alert.is_active && (!alert.last_triggered_at || now.getTime() - Date.parse(alert.last_triggered_at) >= alertCooldownMs);
}

export function meetsCondition(
  condition: 'below' | 'above' | 'percent_change',
  threshold: number,
  current: number,
  previous?: number,
): boolean {
  if (condition === 'below') return current <= threshold;
  if (condition === 'above') return current >= threshold;
  return previous !== undefined && previous > 0 && Math.abs(current - previous) / previous * 100 >= threshold;
}
