import { formatWon, kstTimestamp, mean, round, sampleDeviation } from './math';
import { computeTiming, type Recommendation } from './timing';

const urgencyLabels = {
  immediate: '즉시 환전',
  urgent: '긴급',
  caution: '주의',
  relaxed: '여유',
};
type Urgency = keyof typeof urgencyLabels;

function getUrgency(days: number): Urgency {
  if (days < 7) return 'immediate';
  if (days < 14) return 'urgent';
  if (days < 30) return 'caution';
  return 'relaxed';
}

function adjustRecommendation(recommendation: Recommendation, urgency: Urgency): Recommendation {
  if (urgency === 'immediate' || (urgency === 'urgent' && recommendation === 'HOLD')) return 'BUY';
  if (urgency === 'caution' && recommendation === 'WAIT') return 'HOLD';
  return recommendation;
}

function targetRate(rates: readonly number[]): number | null {
  if (rates.length < 20) return null;
  const ordered = [...rates].sort((left, right) => left - right);
  const firstQuartile = ordered[Math.floor(ordered.length / 4)];
  const window = rates.slice(-20);
  const lowerBand = mean(window) - 2 * sampleDeviation(window);
  return round((firstQuartile + lowerBand) / 2, 2);
}

function buildMessage(
  currency: string, days: number, urgency: Urgency, recommendation: Recommendation,
  percentile: number, current: number, target: number | null,
): { message: string; tip: string } {
  const position = percentile < 50 ? '하위 ' + round(percentile, 0) : '상위 ' + round(100 - percentile, 0);
  const prefix = '출발까지 ' + days + '일 남았습니다. 현재 ' + currency + ' 환율 '
    + formatWon(current) + ' (90일 중 ' + position + '%)';
  const label = target ? formatWon(target) : null;

  if (urgency === 'immediate') {
    return {
      message: prefix + '. 출발이 임박하여 즉시 환전을 권장합니다.',
      tip: '남은 기간이 짧아 지금 전액 환전하는 것이 안전합니다.',
    };
  }
  if (urgency === 'urgent') {
    if (recommendation === 'WAIT') {
      return {
        message: prefix + '로 다소 높지만, 출발이 가까우니 분할 환전을 고려하세요.'
          + (label ? ' 약 ' + label + ' 이하를 기다려보되, 출발 1주 전까지는 환전하세요.' : ''),
        tip: '분할 환전 추천: 지금 50%, 출발 직전 나머지 50%',
      };
    }
    return {
      message: prefix + '. 환전 시기가 다가왔습니다. 빠른 환전을 추천합니다.',
      tip: '분할 환전 추천: 지금 70%, 출발 직전 나머지 30%',
    };
  }
  if (urgency === 'caution') {
    if (recommendation === 'BUY') {
      return {
        message: prefix + '로 매수 적기입니다. 지금 환전하면 유리한 가격에 확보할 수 있습니다.',
        tip: '분할 환전 추천: 지금 60%, 출발 2주 전 나머지 40%',
      };
    }
    return {
      message: prefix + '. 조금 더 관망 후 하락 시 환전하세요.'
        + (label ? ' 약 ' + label + ' 이하로 내려오면 환전 적기입니다.' : ''),
      tip: label ? '목표 환율 ' + label + ' 부근에서 환전 추천. 지금 50%, 목표 도달 시 나머지 50%'
        : '분할 환전 추천: 지금 50%, 출발 2주 전 나머지 50%',
    };
  }
  if (recommendation === 'BUY') {
    return {
      message: prefix + '로 매수 적기입니다. 지금 일부 환전해두면 유리합니다.',
      tip: '분할 환전 추천: 지금 50%, 출발 2주 전 나머지 50%',
    };
  }
  if (recommendation === 'WAIT') {
    return {
      message: prefix + '로 높은 편입니다. 시간 여유가 있으니 하락을 기다려보세요.'
        + (label ? ' 약 ' + label + ' 이하가 적정 환전 시점입니다.' : ''),
      tip: label ? '목표 환율 ' + label + ' 알림을 설정해두고 하락 시 환전하세요.'
        : '급하지 않습니다. 환율 알림을 설정해두고 하락 시 환전하세요.',
    };
  }
  return {
    message: prefix + '로 보통 수준입니다. 조금 더 지켜보다 하락 시 환전하세요.'
      + (label ? ' 약 ' + label + ' 이하로 떨어지면 환전 적기입니다.' : ''),
    tip: label ? '목표 환율 ' + label + ' 부근에서 환전 추천. 지금 30~50%, 목표 도달 시 나머지'
      : '분할 환전 추천: 지금 30~50%, 출발 2주 전 나머지',
  };
}

export function computeTravelTiming(
  currency: string, travelDate: string, rates: readonly number[], latest: number | undefined, now: Date,
) {
  const updatedAt = kstTimestamp(now);
  const days = (Date.parse(travelDate) - Date.parse(updatedAt.slice(0, 10))) / 86400000;
  const shared = { currency_code: currency, travel_date: travelDate, updated_at: updatedAt };
  if (days <= 0) {
    return {
      ...shared,
      days_remaining: 0,
      recommendation: 'BUY',
      urgency: 'immediate',
      urgency_label: urgencyLabels.immediate,
      confidence: 1,
      current_rate: latest ?? 0,
      signals: {},
      percentile_90d: 50,
      message: '출발일이 지났거나 당일입니다. 즉시 환전하세요.',
      tip: '지금 바로 환전하세요.',
    };
  }

  const timing = computeTiming(currency, rates, latest, now);
  const urgency = getUrgency(days);
  const recommendation = adjustRecommendation(timing.recommendation, urgency);
  const target = recommendation === 'BUY' ? null : targetRate(rates);
  const copy = buildMessage(currency, days, urgency, recommendation, timing.percentile_90d, timing.current_rate, target);

  return {
    ...timing,
    ...shared,
    ...copy,
    days_remaining: days,
    recommendation,
    urgency,
    urgency_label: urgencyLabels[urgency],
    target_rate: target,
  };
}
