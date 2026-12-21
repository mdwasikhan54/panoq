import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './types';
import { migrateSettings, parseSettings, serializeSettings } from './storage';

describe('storage migrations', () => {
  it('round-trips the current schema', () => {
    const parsed = parseSettings(serializeSettings(DEFAULT_SETTINGS));
    expect(parsed).toEqual(DEFAULT_SETTINGS);
  });

  it('migrates a v0 flat payload', () => {
    const migrated = migrateSettings({ zoom: 2, smoothing: 0.5, framing: false, preset: 'crisp' });
    expect(migrated.framing).toEqual({ enabled: false, panRange: 0.1, zoom: 2, smoothing: 0.5 });
    expect(migrated.enhancement).toBe('crisp');
    expect(migrated.panicKey).toBe(DEFAULT_SETTINGS.panicKey);
  });

  it('clamps out-of-range values from storage', () => {
    const migrated = migrateSettings({ version: 1, framing: { zoom: 9, panRange: -1, smoothing: 2 } });
    expect(migrated.framing.zoom).toBe(3);
    expect(migrated.framing.panRange).toBe(0);
    expect(migrated.framing.smoothing).toBe(0.95);
  });

  it('rejects an unknown preset and falls back to auto', () => {
    expect(migrateSettings({ version: 1, enhancement: 'ultra' }).enhancement).toBe('auto');
  });

  it('falls back to defaults for corrupt, null or future-version data', () => {
    expect(parseSettings('not json at all')).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings('a string')).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings({ version: 99, framing: { zoom: 2 } })).toEqual(DEFAULT_SETTINGS);
  });
});
