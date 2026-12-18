import { useState } from 'react';
import { SegmentedControl } from './SegmentedControl';

const OPTIONS = [
  { value: 'off', label: 'Off' },
  { value: 'auto', label: 'Auto' },
  { value: 'low-light', label: 'Low-light' },
  { value: 'crisp', label: 'Crisp' },
] as const;

export const EnhancementPreset = () => {
  const [value, setValue] = useState<'off' | 'auto' | 'low-light' | 'crisp'>('auto');
  return <SegmentedControl options={[...OPTIONS]} value={value} onChange={setValue} label="Enhancement preset" />;
};
