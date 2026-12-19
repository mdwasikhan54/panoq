// Host permissions: Chrome grants the manifest's host_permissions at
// install; Firefox treats them as optional and the user must grant
// them at runtime (permissions.request needs a user gesture, so the
// request lives behind a popup button, never in the background).
export const HOST_ORIGINS = ['*://*/*'] as const;

export interface PermissionsApi {
  contains: (permissions: chrome.permissions.Permissions) => Promise<boolean>;
  request: (permissions: chrome.permissions.Permissions) => Promise<boolean>;
}

export const chromePermissionsApi: PermissionsApi = {
  contains: (permissions) => chrome.permissions.contains(permissions),
  request: (permissions) => chrome.permissions.request(permissions),
};

/** True when the extension may run on every site. */
export async function hasHostAccess(api: PermissionsApi = chromePermissionsApi): Promise<boolean> {
  try {
    return await api.contains({ origins: [...HOST_ORIGINS] });
  } catch {
    return false;
  }
}

/** Ask the user to grant access to all sites. Call from a user gesture. */
export async function requestHostAccess(
  api: PermissionsApi = chromePermissionsApi,
): Promise<boolean> {
  try {
    return await api.request({ origins: [...HOST_ORIGINS] });
  } catch {
    return false;
  }
}

/** Firefox is the browser that needs the runtime grant. */
export function isFirefox(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent.includes('Firefox');
}
