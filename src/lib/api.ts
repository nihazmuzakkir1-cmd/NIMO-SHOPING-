import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { ShareSheetPayload } from '../types';

const NATIVE_SESSION_PREF_KEY = 'nimo_native_session';

let nativeSessionToken: string | null = null;
let sessionHydrated = false;

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!configured) {
    return '';
  }
  const normalized = configured.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalized)) {
    return '';
  }
  return normalized;
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = getApiBaseUrl();
  if (!base) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${normalizedPath}`;
}

export async function hydrateNativeSession(): Promise<void> {
  if (sessionHydrated || !Capacitor.isNativePlatform()) {
    sessionHydrated = true;
    return;
  }
  try {
    const { value } = await Preferences.get({ key: NATIVE_SESSION_PREF_KEY });
    nativeSessionToken = value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    nativeSessionToken = null;
  } finally {
    sessionHydrated = true;
  }
}

async function persistNativeSession(token: string | null): Promise<void> {
  nativeSessionToken = token;
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (token) {
      await Preferences.set({ key: NATIVE_SESSION_PREF_KEY, value: token });
    } else {
      await Preferences.remove({ key: NATIVE_SESSION_PREF_KEY });
    }
  } catch {
    // ignore preference write failure
  }
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const isNative = Capacitor.isNativePlatform();
  if (isNative && !sessionHydrated) {
    await hydrateNativeSession();
  }

  const base = getApiBaseUrl();
  if (isNative && !base && !/^https?:\/\//i.test(url)) {
    throw new Error(
      'Backend API URL (VITE_API_BASE_URL) is not configured in this APK build. Deploy the Express server and rebuild with VITE_API_BASE_URL set to your live HTTPS URL.'
    );
  }

  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'NIMO-App');
  if (isNative) {
    headers.set('X-Nimo-Client', 'capacitor');
    if (nativeSessionToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${nativeSessionToken}`);
    }
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const targetUrl = resolveApiUrl(url);
  let res: Response;
  try {
    res = await fetch(targetUrl, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new Error(
      `Unable to reach the NIMO backend (${targetUrl}). Ensure the Express server is deployed over HTTPS and allows Capacitor CORS.`
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      `Backend returned an unexpected response (HTTP ${res.status}) at ${targetUrl}. Verify VITE_API_BASE_URL points directly to your public NIMO Express API.`
    );
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (url === '/api/auth/logout' && res.ok) {
    await persistNativeSession(null);
  } else if (res.status === 401 && isNative) {
    await persistNativeSession(null);
  } else if (
    res.ok &&
    isNative &&
    typeof data.sessionToken === 'string' &&
    data.sessionToken.length > 0
  ) {
    await persistNativeSession(data.sessionToken);
  }

  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function triggerNativeShare(
  payload: ShareSheetPayload,
  onFallbackOpen: (payload: ShareSheetPayload) => void
): Promise<'native' | 'fallback' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
        dialogTitle: 'Share via NIMO',
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && /cancel/i.test(err.message)) {
        return 'cancelled';
      }
      onFallbackOpen(payload);
      return 'fallback';
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      onFallbackOpen(payload);
      return 'fallback';
    }
  }
  onFallbackOpen(payload);
  return 'fallback';
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}
