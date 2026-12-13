import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export async function configureNativeAndroidBars(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: '#0B53EB' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // ignore if unavailable on web or older OEM skins
  }
}

export async function hideNativeSplashScreen(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // ignore
  }
}

export function registerAndroidHardwareBack(onBackPressed: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }
  const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBackPressed();
    if (handled) return;
    if (canGoBack) {
      window.history.back();
      return;
    }
    CapacitorApp.exitApp();
  });

  return () => {
    listenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}
