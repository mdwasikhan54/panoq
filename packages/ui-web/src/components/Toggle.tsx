import { useId } from 'react';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** Pill switch — the master on/off and per-feature toggles. Orange when on. */
export function Toggle({ checked, onChange, label, disabled = false }: ToggleProps) {
  const labelId = useId();
  return (
    <div className="panoq-toggle">
      <span id={labelId} className="panoq-toggle__label">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="panoq-toggle__switch"
      >
        <span className="panoq-toggle__thumb" />
      </button>
    </div>
  );
}
