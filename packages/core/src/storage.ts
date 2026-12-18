// Versioned settings storage: the shape Panoq saves to disk (extension
// storage / mobile storage) and how older saves migrate forward.
// The rule: a stored payload can never crash a load — unknown, corrupt
// or future-version data falls back to the defaults.
import { DEFAULT_SETTINGS, validateSettings, type PanoqSettings } from './types';

export const STORAGE_SCHEMA_VERSION = 1;

/** Migrate any stored payload to the current settings schema. */
export function migrateSettings(data: unknown): PanoqSettings {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { ...DEFAULT_SETTINGS };
  }
  const raw = data as Record<string, unknown>;
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version > STORAGE_SCHEMA_VERSION) return { ...DEFAULT_SETTINGS };

  if (version === 0) {
    // v0: flat shape { zoom, smoothing, framing (boolean), preset }.
    const partial: Record<string, unknown> = {};
    if (typeof raw.zoom === 'number' || typeof raw.smoothing === 'number' || typeof raw.framing === 'boolean') {
      partial.framing = {
        enabled: raw.framing,
        zoom: raw.zoom,
        smoothing: raw.smoothing,
      };
    }
    if (typeof raw.preset === 'string') partial.enhancement = raw.preset;
    return validateSettings(partial as Partial<PanoqSettings>);
  }

  const { version: _v, ...rest } = raw;
  return validateSettings(rest as Partial<PanoqSettings>);
}

/** Serialise settings for storage (always stamps the schema version). */
export function serializeSettings(settings: PanoqSettings): string {
  return JSON.stringify({ version: STORAGE_SCHEMA_VERSION, ...settings });
}

/** Parse stored JSON, migrating or falling back to defaults as needed. */
export function parseSettings(json: string): PanoqSettings {
  try {
    return migrateSettings(JSON.parse(json) as unknown);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
