import { useState } from 'react';
import { Toggle } from './Toggle';

export const Default = () => {
  const [checked, setChecked] = useState(true);
  return <Toggle checked={checked} onChange={setChecked} label="Auto-framing" />;
};

export const Off = () => {
  const [checked, setChecked] = useState(false);
  return <Toggle checked={checked} onChange={setChecked} label="Clap toggle" />;
};

export const Disabled = () => <Toggle checked={false} onChange={() => {}} label="Snap vanish" disabled />;
