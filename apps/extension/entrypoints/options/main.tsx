import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DEFAULT_SETTINGS, PANOQ_VERSION } from '@panoq/core';
import { Button, SegmentedControl, Slider, Toggle } from '@panoq/ui-web';
import '@panoq/ui-web/ui.css';
import './options.css';
import { saveSettings, useSettings } from '../../src/settings-store';

const FEATURE_LABELS = [
  ['clapToggle', 'Clap toggle — clap once to turn the camera off, again to come back'],
  ['snapVanish', 'Snap vanish — snap your fingers and dissolve out of frame'],
  ['wavePan', 'Wave to pan — wave to re-centre the frame on you'],
  ['thumbsUp', 'Thumbs-up reaction'],
  ['lookAwayMute', 'Look-away mute — turn away and the camera pauses'],
  ['palmShield', 'Palm shield — hold your palm up to hide the video'],
  ['photoBooth', 'Photo booth — capture the framed video as a PNG'],
  ['spotlight', 'Spotlight — point the frame where you want it'],
] as const;

function Options() {
  const [settings, patch] = useSettings();
  const [cameras, setCameras] = useState<string[]>([]);
  const [panicCapture, setPanicCapture] = useState(false);

  useEffect(() => {
    let alive = true;
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((devices) => {
        if (!alive) return;
        setCameras(devices.filter((d) => d.kind === 'videoinput').map((d) => d.label || 'Camera'));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const resetDefaults = async () => {
    // A reset wipes per-site overrides too — ask first, so one stray
    // click cannot throw away a whole setup.
    if (!window.confirm('Reset every Panoq setting, including per-site overrides?')) return;
    // Reset EVERYTHING to the true defaults — the old version only
    // overwrote framing/enhancement/sites and silently kept the rest.
    await saveSettings({ ...DEFAULT_SETTINGS });
  };

  // 'KeyP' reads as jargon in the UI — show the key itself.
  const displayKeyCode = (code: string) => code.replace(/^(Key|Digit)/, '');

  return (
    <div className="panoq-options">
      <header className="panoq-options__header">
        <span className="panoq-options__wordmark">
          Panoq<span className="panoq-options__dot">.</span>
        </span>
        <span className="panoq-options__version">v{PANOQ_VERSION} — settings</span>
      </header>

      <section>
        <h2>Framing</h2>
        <Toggle
          label="Auto-framing"
          checked={settings.framing.enabled}
          onChange={(v) => void patch({ framing: { ...settings.framing, enabled: v } })}
        />
        <Slider
          label="Max pan — how far the frame may follow you (10% = up to a tenth of the frame each way)"
          min={0}
          max={0.2}
          step={0.01}
          value={settings.framing.panRange}
          onChange={(v) => void patch({ framing: { ...settings.framing, panRange: v } })}
        />
        <Slider
          label="Zoom strength"
          min={1}
          max={3}
          step={0.1}
          value={settings.framing.zoom}
          onChange={(v) => void patch({ framing: { ...settings.framing, zoom: v } })}
        />
        <Slider
          label="Smoothing"
          min={0}
          max={0.95}
          step={0.05}
          value={settings.framing.smoothing}
          onChange={(v) => void patch({ framing: { ...settings.framing, smoothing: v } })}
        />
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
        <SegmentedControl
          label="Background — blur, dim or replace the background behind you"
          options={[
            { value: 'off', label: 'Off' },
            { value: 'blur', label: 'Blur' },
            { value: 'dim', label: 'Dim' },
            { value: 'replace', label: 'Replace' },
          ]}
          value={settings.backgroundEffect}
          onChange={(v) => void patch({ backgroundEffect: v })}
        />
        <Toggle
          label="Low-power mode — face-only, no hand gestures, 480p output"
          checked={settings.lowPower}
          onChange={(v) => void patch({ lowPower: v })}
        />
        <Toggle
          label="Reduce motion — no particle burst or animation"
          checked={settings.reduceMotion}
          onChange={(v) => void patch({ reduceMotion: v })}
        />
      </section>

      <section>
        <h2>Features</h2>
        {FEATURE_LABELS.map(([key, label]) => (
          <Toggle
            key={key}
            label={label}
            checked={settings.features[key]}
            onChange={(v) => void patch({ features: { ...settings.features, [key]: v } })}
          />
        ))}
      </section>

      <section>
        <h2>Per-site</h2>
        {Object.keys(settings.sites).length === 0 ? (
          <p className="panoq-options__note">No per-site overrides yet — turn framing off for a site from the popup.</p>
        ) : (
          Object.entries(settings.sites).map(([host, on]) => (
            <div key={host} className="panoq-options__site">
              <span>{host}</span>
              <Toggle
                label={on ? 'On' : 'Off'}
                checked={on}
                onChange={(v) => void patch({ sites: { ...settings.sites, [host]: v } })}
              />
            </div>
          ))
        )}
      </section>

      <section>
        <h2>Camera</h2>
        {cameras.length === 0 ? (
          <p className="panoq-options__note">No camera found, or permission not granted yet. Panoq frames whichever camera your call app picks — choose the camera in the call app itself.</p>
        ) : (
          <ul className="panoq-options__cameras">
            {cameras.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Keyboard</h2>
        <p className="panoq-options__note">
          Panic key — one press, instantly raw camera. Current key: <strong>{displayKeyCode(settings.panicKey)}</strong>
        </p>
        <Button
          variant="secondary"
          onClick={() => setPanicCapture(true)}
        >
          {panicCapture ? 'Press a key…' : 'Change panic key'}
        </Button>
        {panicCapture && (
          <input
            autoFocus
            className="panoq-options__keycapture"
            placeholder="Press a key — Esc to cancel"
            onBlur={() => setPanicCapture(false)}
            onKeyDown={(e) => {
              // Escape cancels; Tab moves focus away (and ends the
              // capture); a lone modifier is not a usable panic key.
              // The old handler swallowed every key, so there was no
              // way out of the capture without pressing a key.
              if (e.key === 'Escape' || e.key === 'Tab') {
                setPanicCapture(false);
                return;
              }
              if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') {
                return;
              }
              e.preventDefault();
              void patch({ panicKey: e.code });
              setPanicCapture(false);
            }}
          />
        )}
      </section>

      <section>
        <h2>Privacy</h2>
        <p className="panoq-options__note">
          Face tracking, enhancement and effects all run on this device. No backend, no telemetry, no video
          leaving your machine — ever. The model file and the WebAssembly runtime are bundled inside the
          extension; nothing is downloaded at runtime.
        </p>
      </section>

      <section className="panoq-options__actions">
        <Button variant="secondary" onClick={() => window.open('https://github.com/mdwasikhan54/panoq/releases', '_blank')}>
          Check releases
        </Button>
        <Button variant="ghost" onClick={() => void resetDefaults()}>
          Reset to defaults
        </Button>
      </section>

      <footer className="panoq-options__footer">
        <a href="https://panoq.pages.dev" target="_blank" rel="noreferrer">
          Website
        </a>
        {' · '}
        <a href="https://github.com/mdwasikhan54/panoq" target="_blank" rel="noreferrer">
          GitHub
        </a>
        <span className="panoq-options__credit">Made by Md Wasi Khan — open-source (MIT)</span>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Options />);
