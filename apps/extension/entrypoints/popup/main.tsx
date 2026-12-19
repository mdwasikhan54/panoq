import { createRoot } from 'react-dom/client';
import { PANOQ_VERSION } from '@panoq/core';
import { Button, SegmentedControl, Slider, Toggle } from '@panoq/ui-web';
import '@panoq/ui-web/ui.css';
import './popup.css';
import { useSettings } from '../../src/settings-store';

const FEATURE_LABELS = [
  ['clapToggle', 'Clap toggle'],
  ['snapVanish', 'Snap vanish'],
  ['wavePan', 'Wave to pan'],
  ['thumbsUp', 'Thumbs-up'],
  ['lookAwayMute', 'Look-away mute'],
  ['spotlight', 'Spotlight'],
] as const;

function Popup() {
  const [settings, patch] = useSettings();
  const host = location.hostname;
  const siteOn = settings.sites[host] ?? true;

  const copyDiagnostics = async () => {
    const diagnostics = {
      version: PANOQ_VERSION,
      settings,
      browser: navigator.userAgent,
      webgl2: (() => {
        try {
          return !!document.createElement('canvas').getContext('webgl2');
        } catch {
          return false;
        }
      })(),
    };
    await navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
  };

  return (
    <div className="panoq-popup">
      <header className="panoq-popup__header">
        <span className="panoq-popup__wordmark">
          Panoq<span className="panoq-popup__dot">.</span>
        </span>
        <span className="panoq-popup__version">v{PANOQ_VERSION}</span>
      </header>

      <section className="panoq-popup__row">
        <Toggle
          label="Auto-framing"
          checked={settings.framing.enabled}
          onChange={(v) => void patch({ framing: { ...settings.framing, enabled: v } })}
        />
      </section>

      <section className="panoq-popup__row">
        <Toggle
          label={`This site (${host})`}
          checked={siteOn}
          onChange={(v) => void patch({ sites: { ...settings.sites, [host]: v } })}
        />
      </section>

      <section className="panoq-popup__row">
        <Slider
          label="Zoom strength"
          min={1}
          max={3}
          step={0.1}
          value={settings.framing.zoom}
          onChange={(v) => void patch({ framing: { ...settings.framing, zoom: v } })}
        />
      </section>

      <section className="panoq-popup__row">
        <Slider
          label="Smoothing"
          min={0}
          max={0.95}
          step={0.05}
          value={settings.framing.smoothing}
          onChange={(v) => void patch({ framing: { ...settings.framing, smoothing: v } })}
        />
      </section>

      <section className="panoq-popup__row">
        <SegmentedControl
          label="Enhancement"
          options={[
            { value: 'off', label: 'Off' },
            { value: 'auto', label: 'Auto' },
            { value: 'low-light', label: 'Low-light' },
            { value: 'crisp', label: 'Crisp' },
          ]}
          value={settings.enhancement}
          onChange={(v) => void patch({ enhancement: v })}
        />
      </section>

      <section className="panoq-popup__features">
        <h2>Quick toggles</h2>
        {FEATURE_LABELS.map(([key, label]) => (
          <Toggle
            key={key}
            label={label}
            checked={settings.features[key]}
            onChange={(v) => void patch({ features: { ...settings.features, [key]: v } })}
          />
        ))}
      </section>

      <section className="panoq-popup__row">
        <Button variant="secondary" onClick={() => void copyDiagnostics()}>
          Copy diagnostics
        </Button>
        <Button variant="ghost" onClick={() => chrome.runtime.openOptionsPage()}>
          All settings
        </Button>
      </section>

      <footer className="panoq-popup__footer">
        100% on-device. Your video never leaves this machine.
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Popup />);
