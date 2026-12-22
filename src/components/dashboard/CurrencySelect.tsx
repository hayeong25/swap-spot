import { currencyCodes, type Currency } from './model';

export function CurrencySelect({ id, value, onChange }: {
  id: string;
  value: Currency;
  onChange: (currency: Currency) => void;
}) {
  return (
    <select id={id} name={id} aria-label="통화" value={value} onChange={(event) => onChange(event.target.value as Currency)}>
      {currencyCodes.map((code) => (
        <option key={code} value={code}>{code}</option>
      ))}
    </select>
  );
}
