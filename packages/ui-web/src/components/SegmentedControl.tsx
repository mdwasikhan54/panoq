import { useRef } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}

/** Pill segmented control — enhancement presets (Off / Auto / Low-light / Crisp).
 *  Arrow keys move between options; the selected option is orange. */
export function SegmentedControl<T extends string>({ options, value, onChange, label }: SegmentedControlProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = index;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    else return;
    e.preventDefault();
    buttons.current[next]?.focus();
    onChange(options[next]!.value);
  };

  return (
    <div className="panoq-segmented" role="group" aria-label={label}>
      {options.map((option, i) => (
        <button
          key={option.value}
          type="button"
          ref={(el) => {
            buttons.current[i] = el;
          }}
          aria-pressed={option.value === value}
          tabIndex={i === selectedIndex ? 0 : -1}
          onClick={() => onChange(option.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
          className="panoq-segmented__option"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
