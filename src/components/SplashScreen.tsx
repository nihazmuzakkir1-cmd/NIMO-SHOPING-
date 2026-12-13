import React from 'react';
import { NimoBagIcon, NimoWordmark } from './NimoBrand';

export function SplashScreen() {
  return (
    <div className="relative min-h-dvh w-full bg-gradient-to-b from-[#0E57F5] via-[#0B53EB] to-[#0437BE] flex flex-col items-center justify-center overflow-hidden select-none">
      {/* Center Brand */}
      <div className="relative z-10 flex flex-col items-center -mt-10 animate-[fadeIn_0.4s_ease-out]">
        <NimoBagIcon className="w-28 h-24 drop-shadow-lg" />
        <NimoWordmark className="text-[46px] leading-none mt-2 tracking-tight drop-shadow-sm" />
        <p className="text-white/95 italic font-medium text-base mt-1.5 tracking-wide">
          Shop Smart, Live Better
        </p>
      </div>

      {/* Swooping Yellow Wave matching reference */}
      <svg
        viewBox="0 0 400 180"
        preserveAspectRatio="none"
        className="absolute bottom-20 left-0 right-0 w-full h-44 pointer-events-none"
        aria-hidden="true"
      >
        <path
          d="M-20 135 C 90 128, 260 95, 420 0 L 420 28 C 260 120, 95 148, -20 155 Z"
          fill="#FFD600"
        />
      </svg>

      {/* Bottom Loading Spinner */}
      <div className="absolute bottom-12 z-10 flex flex-col items-center gap-2.5">
        <div className="w-8 h-8 rounded-full border-[3px] border-white/30 border-t-white animate-spin" />
        <span className="text-white text-sm font-medium tracking-wide">Loading...</span>
      </div>
    </div>
  );
}
