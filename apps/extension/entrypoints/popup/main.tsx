import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PANOQ_VERSION } from '@panoq/core';
import { Button, SegmentedControl, Slider, Toggle } from '@panoq/ui-web';
import '@panoq/ui-web/ui.css';
import './popup.css';
import { useSettings } from '../../src/settings-store';
import { hasHostAccess, requestHostAccess } from '../../src/permissions';

const FEATURE_LABELS = [
  ['clapToggle', 'Clap toggle'],
  ['snapVanish', 'Snap vanish'],
  ['wavePan', 'Wave to pan'],
  ['thumbsUp', 'Thumbs-up'],
  ['lookAwayMute', 'Look-away mute'],
  ['palmShield', 'Palm shield'],
  ['photoBooth', 'Photo booth'],
  ['spotlight', 'Spotlight'],
] as const;

function Popup() {
  const [settings, patch] = useSettings();
  const [photoState, setPhotoState] = useState<'idle' | 'saved'>('idle');
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [hostAccess, setHostAccess] = useState<boolean | null>(null);
  // The popup's own location is chrome-extension://<id>/… — its
  // hostname is the extension id, not the site. The per-site toggle
  // used to read/write settings.sites[<extension-id>], a key nothing
  // ever reads, so it did nothing. Read the active tab instead.
  const [host, setHost] = useState('');

  useEffect(() => {
    void hasHostAccess().then(setHostAccess);
    chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([tab]) => {
        try {
          if (tab?.url) setHost(new URL(tab.url).hostname);
        } catch {
          // Non-web tab — leave the site toggle on the default.
        }
      })
      .catch(() => undefined);
  }, []);

  const grantHostAccess = async () => {
    setHostAccess(await requestHostAccess());
  };
  const siteOn = settings.sites[host] ?? true;

  const takePhoto = async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'panoq-photo' });
      if (res?.ok) {
        setPhotoState('saved');
        setTimeout(() => setPhotoState('idle'), 2000);
      }
    } catch {
      // No content script on this tab — nothing to capture.
    }
  };

  const copyDiagnostics = async () => {
    // Page diagnostics: the content-script bridge answers with the
    // MAIN-world pipeline's live health (tracker ready? last error?
    // faces seen?) — the one thing that tells a dead tracker apart
    // from a working one. Fail-open: null when the tab has no script.
    let page: unknown = null;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) page = await chrome.tabs.sendMessage(tab.id, { type: 'panoq-diag' });
    } catch {
      // No content script on this tab — page diagnostics stay null.
    }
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
      page,
    };
    // Copying can reject (no clipboard permission) — that used to be
    // an unhandled rejection with no feedback at all.
    try {
      await navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
      setCopyState('ok');
    } catch {
      setCopyState('fail');
    }
    setTimeout(() => setCopyState('idle'), 2000);
  };

  return (
    <div className="panoq-popup">
      <header className="panoq-popup__header">
        <span className="panoq-popup__wordmark">
          Panoq<span className="panoq-popup__dot">.</span>
        </span>
        <span className="panoq-popup__version">v{PANOQ_VERSION}</span>
      </header>

      {hostAccess === false && (
        <section className="panoq-popup__row panoq-popup__permission">
          <p>Panoq needs permission to run on video-call sites.</p>
          <Button variant="secondary" onClick={() => void grantHostAccess()}>
            Allow on all sites
          </Button>
        </section>
      )}

      <section className="panoq-popup__row">
        <Toggle
          label="Auto-framing"
          checked={settings.framing.enabled}
          onChange={(v) => void patch({ framing: { ...settings.framing, enabled: v } })}
        />
      </section>

      {host !== '' && (
        <section className="panoq-popup__row">
          <Toggle
            label={`This site (${host})`}
            checked={siteOn}
            onChange={(v) => void patch({ sites: { ...settings.sites, [host]: v } })}
          />
        </section>
      )}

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

      <section className="panoq-popup__row">
        <SegmentedControl
          label="Background"
          options={[
            { value: 'off', label: 'Off' },
            { value: 'blur', label: 'Blur' },
            { value: 'dim', label: 'Dim' },
            { value: 'replace', label: 'Replace' },
          ]}
          value={settings.backgroundEffect}
          onChange={(v) => void patch({ backgroundEffect: v })}
        />
      </section>

      <section className="panoq-popup__row">
        <Toggle
          label="Low-power mode — face-only, no hand gestures, 480p"
          checked={settings.lowPower}
          onChange={(v) => void patch({ lowPower: v })}
        />
      </section>

      <section className="panoq-popup__row">
        <Toggle
          label="Reduce motion — no particle burst or animation"
          checked={settings.reduceMotion}
          onChange={(v) => void patch({ reduceMotion: v })}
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

      {settings.features.photoBooth && (
        <section className="panoq-popup__row">
          <Button variant="secondary" onClick={() => void takePhoto()}>
            {photoState === 'saved' ? 'Photo saved ✓' : '📸 Take photo'}
          </Button>
        </section>
      )}

      <section className="panoq-popup__row">
        <Button variant="secondary" onClick={() => void copyDiagnostics()}>
          {copyState === 'ok' ? 'Copied ✓' : copyState === 'fail' ? 'Copy failed' : 'Copy diagnostics'}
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
