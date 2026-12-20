import { formatNumber, parseFormattedNumber } from '@/lib/api';

interface MoneyInputProps {
  value: number;
  onChange: (val: number) => void;
  suffix?: string;
  placeholder?: string;
  required?: boolean;
  className?: string;
  max?: number;
}

export default function MoneyInput({
  value,
  onChange,
  suffix = 'đ',
  placeholder = '0',
  required = false,
  className = '',
  max,
}: MoneyInputProps) {
  const display = value > 0 ? formatNumber(value) : value === 0 ? '0' : '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let parsed = parseFormattedNumber(e.target.value);
    if (typeof max === 'number' && parsed > max) {
      parsed = max;
    }
    onChange(parsed);
  };

  return (
    <div className="relative flex items-center">
      <input
        type="text"
        inputMode="numeric"
        required={required}
        value={display}
        onChange={handleChange}
        placeholder={placeholder}
        className={`w-full rounded-xl border border-[#DFD4C5] bg-white py-3 pl-4 text-right text-base font-bold tabular-nums outline-none focus:border-[#DC531F] ${
          suffix ? 'pr-14' : 'pr-4'
        } ${className}`}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#8A796E]">
          {suffix}
        </span>
      )}
    </div>
  );
}
