import { useState } from 'react';
import { Slider } from './Slider';

export const ZoomStrength = () => {
  const [value, setValue] = useState(1.5);
  return <Slider value={value} min={1} max={3} step={0.1} onChange={setValue} label="Zoom strength" formatValue={(v) => `${v.toFixed(1)}x`} />;
};

export const Smoothing = () => {
  const [value, setValue] = useState(0.6);
  return <Slider value={value} min={0} max={0.95} step={0.05} onChange={setValue} label="Smoothing" formatValue={(v) => `${Math.round(v * 100)}%`} />;
};
