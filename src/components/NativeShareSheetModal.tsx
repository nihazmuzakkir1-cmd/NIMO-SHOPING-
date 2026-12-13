import React, { useState } from 'react';
import { Check, Copy, MessageCircle, Send, Share2, X } from 'lucide-react';
import { ShareSheetPayload } from '../types';

interface NativeShareSheetModalProps {
  payload: ShareSheetPayload;
  onClose: () => void;
}

export function NativeShareSheetModal({ payload, onClose }: NativeShareSheetModalProps) {
  const [copied, setCopied] = useState(false);

  const shareText = encodeURIComponent(`${payload.title} — ${payload.text} ${payload.url}`);
  const whatsappUrl = `https://wa.me/?text=${shareText}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(payload.url)}&text=${encodeURIComponent(
    `${payload.title} — ${payload.text}`
  )}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${payload.title}\n${payload.text}\n${payload.url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end justify-center">
      <div className="w-full max-w-[440px] bg-white rounded-t-3xl p-5 shadow-2xl">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-3" />
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#0B53EB]" />
            <h3 className="text-sm font-bold text-slate-900">Share via</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
          <div className="text-xs font-bold text-slate-900 truncate">{payload.title}</div>
          <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{payload.text}</div>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-4">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
          >
            <MessageCircle className="w-6 h-6" />
            <span className="text-xs font-bold">WhatsApp</span>
          </a>

          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-sky-50 hover:bg-sky-100 text-sky-700"
          >
            <Send className="w-6 h-6" />
            <span className="text-xs font-bold">Telegram</span>
          </a>

          <button
            type="button"
            onClick={handleCopy}
            className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
          >
            {copied ? <Check className="w-6 h-6 text-emerald-600" /> : <Copy className="w-6 h-6" />}
            <span className="text-xs font-bold">{copied ? 'Copied!' : 'Copy Link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
