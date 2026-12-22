import { expect, test } from 'vitest';
import fixture from './fixtures/legacy/analysis.json';
import { computeForecast } from '../src/lib/analysis/forecast';
import { computeTiming } from '../src/lib/analysis/timing';
import { computeTravelTiming } from '../src/lib/analysis/travel';

const now = new Date(fixture.now);

test.each(fixture.cases)('$name matches the original Python engine', (entry) => {
  const latest = entry.latest ?? undefined;
  let samplesConsumed = 0;
  const sample = () => fixture.sampleFractions[samplesConsumed++ % fixture.sampleFractions.length];
  const result = entry.kind === 'timing'
    ? computeTiming('USD', entry.rates, latest, now)
    : entry.kind === 'travel'
      ? computeTravelTiming('USD', entry.travelDate!, entry.rates, latest, now)
      : computeForecast('USD', entry.rates, latest, now, sample);

  // Both implementations expose the same instant with different zero-fraction formatting.
  const { updated_at: actualTimestamp, ...body } = result;
  const { updated_at: expectedTimestamp, ...expected } = entry.expected;
  expect(new Date(actualTimestamp).toISOString()).toBe(new Date(expectedTimestamp).toISOString());
  expect(body).toEqual(expected);
  expect(samplesConsumed).toBe(entry.sampleCalls);
});
