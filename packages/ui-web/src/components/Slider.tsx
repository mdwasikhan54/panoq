import { useId } from 'react';

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label: string;
  formatValue?: (value: number) => string;
}

/** Labeled range slider — zoom strength, smoothing. Orange thumb and fill. */
export function Slider({ value, min, max, step = 0.01, onChange, label, formatValue }: SliderProps) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="panoq-slider">
      <div className="panoq-slider__head">
        <label htmlFor={id} className="panoq-slider__label">
          {label}
        </label>
        <output htmlFor={id} className="panoq-slider__value">
          {formatValue ? formatValue(value) : value.toFixed(2)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="panoq-slider__input"
        style={{ '--panoq-fill': `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}
