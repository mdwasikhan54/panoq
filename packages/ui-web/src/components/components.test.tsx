// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { SegmentedControl } from './SegmentedControl';
import { Slider } from './Slider';
import { Toggle } from './Toggle';

function render(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    cleanup: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function setRangeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('Toggle', () => {
  it('renders the state and flips on click', () => {
    let checked = false;
    const { container, cleanup } = render(
      <Toggle checked={checked} onChange={(v) => (checked = v)} label="Auto-framing" />,
    );
    const button = container.querySelector('[role="switch"]')!;
    expect(button.getAttribute('aria-checked')).toBe('false');
    act(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(checked).toBe(true);
    cleanup();
  });
});

describe('Slider', () => {
  it('renders the value and reports changes', () => {
    let value = 1.5;
    const { container, cleanup } = render(
      <Slider value={value} min={1} max={3} step={0.1} onChange={(v) => (value = v)} label="Zoom strength" />,
    );
    const input = container.querySelector('input[type="range"]') as HTMLInputElement;
    expect(input.value).toBe('1.5');
    setRangeValue(input, '2.2');
    expect(value).toBeCloseTo(2.2, 4);
    cleanup();
  });
});

describe('Button', () => {
  it('renders the label and respects disabled', () => {
    const { container, cleanup } = render(
      <Button variant="primary" disabled>
        Turn framing on
      </Button>,
    );
    const button = container.querySelector('button')!;
    expect(button.textContent).toBe('Turn framing on');
    expect(button.disabled).toBe(true);
    expect(button.className).toContain('panoq-button--primary');
    cleanup();
  });
});

describe('SegmentedControl', () => {
  const options = [
    { value: 'off', label: 'Off' },
    { value: 'auto', label: 'Auto' },
    { value: 'crisp', label: 'Crisp' },
  ] as const;

  it('selects on click and moves with arrow keys', () => {
    let value: string = 'off';
    const { container, cleanup } = render(
      <SegmentedControl options={[...options]} value={value as 'off'} onChange={(v) => (value = v)} label="Preset" />,
    );
    const buttons = [...container.querySelectorAll('button')];
    expect(buttons[0]!.getAttribute('aria-pressed')).toBe('true');
    act(() => buttons[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(value).toBe('auto');
    act(() => buttons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    expect(value).toBe('crisp');
    cleanup();
  });
});
