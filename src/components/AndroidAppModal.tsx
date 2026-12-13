import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Download, ExternalLink, Info, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { NimoBagIcon } from './NimoBrand';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Cached store data active</span>
    </div>
  );
};

interface AndroidAppModalProps {
  open: boolean;
  onClose: () => void;
}

export const AndroidAppModal: React.FC<AndroidAppModalProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installDone, setInstallDone] = useState(false);

  if (!open) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleInstall = async () => {
    const ok = await install();
    if (ok) {
      setInstallDone(true);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-5 max-h-[90dvh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0B53EB] flex items-center justify-center shadow-xs">
              <NimoBagIcon className="w-6 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 leading-tight">Install NIMO Android App</h3>
              <p className="text-[11px] text-slate-500">Live updates without reinstalling</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Option 1: Direct Android Install (WebAPK / Home Screen) */}
          <div className="rounded-2xl bg-gradient-to-br from-[#0E57F5] to-[#0744C8] text-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#FFD600]">
                  Recommended · Instant Install
                </div>
                <h4 className="text-sm font-extrabold mt-0.5">Install NIMO directly on Android</h4>
                <p className="text-xs text-white/85 mt-1 leading-relaxed">
                  Adds NIMO to your Android home screen and app drawer with full-screen standalone launch and automatic live updates.
                </p>
              </div>
              <Smartphone className="w-8 h-8 text-[#FFD600] shrink-0" />
            </div>

            {isInstalled || installDone ? (
              <div className="mt-3.5 rounded-xl bg-white/15 px-3 py-2.5 flex items-center gap-2 text-xs font-bold text-[#FFD600]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>NIMO is installed as an app on this device!</span>
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={handleInstall}
                className="mt-3.5 w-full h-11 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Install NIMO App Now
              </button>
            ) : (
              <div className="mt-3.5 rounded-xl bg-white/10 p-3 text-xs text-white/95 space-y-1.5">
                {isIOS ? (
                  <>
                    <div className="font-bold text-[#FFD600]">On iPhone / iPad (Safari):</div>
                    <p>1. Tap the <strong>Share</strong> icon in Safari.</p>
                    <p>2. Tap <strong>Add to Home Screen</strong> to install NIMO.</p>
                  </>
                ) : (
                  <>
                    <div className="font-bold text-[#FFD600]">On Android Chrome:</div>
                    <p>1. Open this live URL directly in <strong>Chrome</strong> (outside preview frames).</p>
                    <p>2. Tap the <strong>⋮ Menu</strong> in the top-right corner.</p>
                    <p>3. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Live App URL Copy */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-bold text-slate-800 mb-1.5">NIMO Live App URL</div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={appUrl}
                className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-mono truncate"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-3 py-2 rounded-xl bg-[#0B53EB] hover:bg-[#0945C6] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Option 2: Native Capacitor Android APK Project */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center gap-2 text-slate-900">
              <Info className="w-4 h-4 text-[#0B53EB] shrink-0" />
              <h4 className="text-xs font-extrabold">Native Android APK Project Configured</h4>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Capacitor Android is configured for package <code>com.nimo.shopping</code> (App Name: <strong>NIMO</strong>) with native icons, splash screen, status bar, back navigation, and live backend sync. To compile an installable <code>.apk</code> on your build machine:
            </p>
            <ol className="text-xs text-slate-700 space-y-1 list-decimal list-inside leading-relaxed">
              <li>Download or clone this project and run <code>npm install &amp;&amp; npm run cap:sync</code>.</li>
              <li>Open <code>android/</code> in Android Studio (<strong>Build → Build APK(s)</strong>) or run <code>cd android &amp;&amp; ./gradlew assembleDebug</code>.</li>
              <li>Alternatively, paste your published HTTPS URL into <strong>pwabuilder.com</strong> to package a signed APK online.</li>
            </ol>
            <div className="pt-1 flex items-center gap-2 text-[11px] text-[#0B53EB] font-semibold">
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Package ID: com.nimo.shopping · PWA &amp; Capacitor Ready</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
