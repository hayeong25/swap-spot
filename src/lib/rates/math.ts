export function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function sampleDeviation(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  const squaredDifferences = values.reduce((sum, value) => sum + (value - average) ** 2, 0);
  return Math.sqrt(squaredDifferences / (values.length - 1));
}

export function round(value: number, places: number): number {
  const scaled = value * 10 ** places;
  const lower = Math.floor(scaled);
  // A true decimal midpoint is also an exact multiple of 2^-(places + 1).
  // Other apparent midpoints can be artifacts of multiplying the binary float.
  if (scaled - lower === 0.5 && Number.isInteger(value * 2 ** (places + 1))) {
    return (lower + Math.abs(lower % 2)) / 10 ** places;
  }
  return Number(value.toFixed(places));
}

const rateFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatWon(value: number): string {
  return rateFormat.format(round(value, 2)) + '원';
}

export function kstTimestamp(now: Date): string {
  const shifted = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return shifted.toISOString().replace('Z', '+09:00');
}
