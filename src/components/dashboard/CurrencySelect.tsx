import { currencies, currencyCodes, type Currency } from './model';

const destinations: Record<Currency, string> = {
  USD: '🇺🇸 미국', EUR: '🇪🇺 유럽', JPY: '🇯🇵 일본', GBP: '🇬🇧 영국',
  CNH: '🇨🇳 중국', CHF: '🇨🇭 스위스', CAD: '🇨🇦 캐나다', AUD: '🇦🇺 호주',
  HKD: '🇭🇰 홍콩', SGD: '🇸🇬 싱가포르', THB: '🇹🇭 태국',
};
const travelOrder: Currency[] = ['JPY', 'USD', 'EUR', 'GBP', 'CNH', 'THB', 'AUD', 'CAD', 'CHF', 'SGD', 'HKD'];

export function CurrencySelect({ id, value, onChange, compact = false, travel = false }: {
  id: string;
  value: Currency;
  onChange: (currency: Currency) => void;
  compact?: boolean;
  travel?: boolean;
}) {
  return (
    <select id={id} name={id} aria-label={travel ? '여행지 통화' : '통화'} value={value} onChange={(event) => onChange(event.target.value as Currency)}>
      {(travel ? travelOrder : currencyCodes).map((code) => (
        <option key={code} value={code}>{travel ? destinations[code] + ' (' + code + ')' : compact ? code : code + ' ' + currencies[code].name}</option>
      ))}
    </select>
  );
}
