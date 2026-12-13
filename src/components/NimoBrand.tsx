import React from 'react';

export function NimoBagIcon({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 110" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Three yellow speed lines */}
      <rect x="4" y="42" width="18" height="6" rx="3" fill="#FFD600" />
      <rect x="10" y="56" width="14" height="6" rx="3" fill="#FFD600" />
      <rect x="6" y="70" width="16" height="6" rx="3" fill="#FFD600" />

      {/* Handle */}
      <path
        d="M47 32 C47 16, 77 16, 77 32"
        stroke="#FFD600"
        strokeWidth="7.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Yellow shopping bag body */}
      <path
        d="M34 32 H90 C94 32 97 35 98 39 L104 88 C105 94 100 99 94 99 H30 C24 99 19 94 20 88 L26 39 C27 35 30 32 34 32 Z"
        fill="#FFD600"
      />
      <path
        d="M34 32 H90 C94 32 97 35 98 39 L99 44 H25 L26 39 C27 35 30 32 34 32 Z"
        fill="#FFC107"
        opacity="0.35"
      />

      {/* Bold Italic Blue N */}
      <path
        d="M44 82 L51 48 H60 L67 69 L72 48 H81 L74 82 H65 L58 61 L53 82 H44 Z"
        fill="#0B53EB"
      />
    </svg>
  );
}

export function NimoWordmark({ className = 'text-2xl' }: { className?: string }) {
  return (
    <span className={`font-brand font-black italic tracking-tight text-white select-none ${className}`}>
      NIMO
    </span>
  );
}

export function CitySkylineSvg({ className = 'w-full h-24' }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 90" preserveAspectRatio="none" className={className} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path
        d="M0 90 V55 H14 V38 H28 V55 H36 V26 H54 V46 H62 V20 H84 V52 H96 V34 H112 V56 H122 V16 H144 V48 H156 V32 H174 V56 H188 V22 H212 V50 H226 V30 H244 V56 H256 V14 H278 V44 H292 V28 H312 V54 H326 V36 H344 V56 H356 V20 H378 V48 H388 V34 H400 V90 Z"
        fill="#60A5FA"
        fillOpacity="0.45"
      />
      <path
        d="M0 90 V66 H20 V48 H38 V66 H50 V40 H70 V68 H88 V52 H108 V70 H130 V42 H152 V66 H176 V50 H198 V70 H218 V44 H240 V68 H266 V38 H290 V66 H314 V50 H336 V70 H358 V44 H382 V66 H400 V90 Z"
        fill="#3B82F6"
        fillOpacity="0.6"
      />
    </svg>
  );
}
