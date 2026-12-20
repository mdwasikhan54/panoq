import { describe, expect, it } from 'vitest';
import { getInferenceHostUrl } from '../entrypoints/wrap.content';

function fakeDoc(url?: string): Document {
  return {
    documentElement: { dataset: url ? { panoqInferenceHostUrl: url } : {} },
  } as unknown as Document;
}

describe('getInferenceHostUrl', () => {
  it('reads the inference-host URL the bridge published', () => {
    expect(getInferenceHostUrl(fakeDoc('chrome-extension://abc/inference-host.html'))).toBe(
      'chrome-extension://abc/inference-host.html',
    );
  });

  it('throws a clear error when the bridge has not published it yet', () => {
    expect(() => getInferenceHostUrl(fakeDoc())).toThrow(
      'inference host URL not published by the bridge',
    );
  });
});
