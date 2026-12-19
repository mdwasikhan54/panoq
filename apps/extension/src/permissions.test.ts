import { describe, expect, it, vi } from 'vitest';
import { HOST_ORIGINS, hasHostAccess, requestHostAccess, type PermissionsApi } from './permissions';

function fakeApi(granted: boolean, requestResult = true): PermissionsApi {
  return {
    contains: vi.fn(async () => granted),
    request: vi.fn(async () => requestResult),
  };
}

describe('HOST_ORIGINS', () => {
  it('covers every site', () => {
    expect([...HOST_ORIGINS]).toEqual(['*://*/*']);
  });
});

describe('hasHostAccess', () => {
  it('returns what chrome.permissions.contains reports', async () => {
    expect(await hasHostAccess(fakeApi(true))).toBe(true);
    expect(await hasHostAccess(fakeApi(false))).toBe(false);
  });

  it('fails closed when the API throws', async () => {
    const api: PermissionsApi = {
      contains: async () => {
        throw new Error('no api');
      },
      request: async () => false,
    };
    expect(await hasHostAccess(api)).toBe(false);
  });

  it('asks for exactly the host origins', async () => {
    const api = fakeApi(false);
    await hasHostAccess(api);
    expect(api.contains).toHaveBeenCalledWith({ origins: ['*://*/*'] });
  });
});

describe('requestHostAccess', () => {
  it('returns the grant result', async () => {
    expect(await requestHostAccess(fakeApi(false, true))).toBe(true);
    expect(await requestHostAccess(fakeApi(false, false))).toBe(false);
  });

  it('fails closed when the API throws', async () => {
    const api: PermissionsApi = {
      contains: async () => false,
      request: async () => {
        throw new Error('no gesture');
      },
    };
    expect(await requestHostAccess(api)).toBe(false);
  });
});
