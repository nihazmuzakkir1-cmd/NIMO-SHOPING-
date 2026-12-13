import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Heart,
  Pause,
  Play,
  Share2,
  ShoppingBag,
  ShoppingCart,
} from 'lucide-react';
import { formatINR } from '../lib/api';
import { Product, Reel } from '../types';

interface ReelsScreenProps {
  reels: Reel[];
  products: Product[];
  onToggleLike: (reelId: number) => void;
  onShareReel: (reel: Reel) => void;
  onOpenProduct: (product: Product) => void;
  onQuickAddCart: (product: Product) => void;
}

export function ReelsScreen({
  reels,
  products,
  onToggleLike,
  onShareReel,
  onOpenProduct,
  onQuickAddCart,
}: ReelsScreenProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  if (reels.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-950 text-white text-sm">
        No product reels available yet.
      </div>
    );
  }

  const reel = reels[activeIdx % reels.length];
  const fullProduct = products.find((p) => p.id === reel.productId);

  return (
    <div className="flex-1 relative bg-black text-white overflow-hidden flex flex-col min-h-[calc(100dvh-64px)]">
      {/* Reel Visual Stage */}
      <div
        className="relative flex-1 flex items-center justify-center overflow-hidden select-none"
        onClick={() => setPlaying((p) => !p)}
      >
        <img
          src={reel.thumbnailUrl}
          alt={reel.title}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover transition-transform duration-[4000ms] ease-out ${
            playing ? 'scale-105' : 'scale-100'
          }`}
        />

        {/* Scrims for readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/45 pointer-events-none" />

        {/* Top Reel Header */}
        <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-2">
            <span className="font-brand italic font-black text-xl text-white">NIMO</span>
            <span className="text-xs font-bold bg-[#FFD600] text-slate-900 px-2.5 py-0.5 rounded-full">
              Reels
            </span>
          </div>
          <div className="text-xs font-semibold bg-black/45 px-2.5 py-1 rounded-full tabular-nums">
            {(activeIdx % reels.length) + 1} / {reels.length}
          </div>
        </div>

        {/* Play/Pause Center Indicator when paused */}
        {!playing && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-16 h-16 rounded-full bg-black/55 flex items-center justify-center backdrop-blur-xs">
              <Play className="w-8 h-8 text-white fill-white ml-1" />
            </div>
          </div>
        )}

        {/* Right Side Vertical Controls: Prev/Next + Like + Share */}
        <div
          className="absolute right-3 bottom-28 z-20 flex flex-col items-center gap-4"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setActiveIdx((i) => (i - 1 + reels.length) % reels.length)}
            aria-label="Previous reel"
            className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 flex items-center justify-center cursor-pointer"
          >
            <ChevronUp className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onToggleLike(reel.id)}
            aria-label="Like reel"
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-black/45 flex items-center justify-center">
              <Heart
                className={`w-6 h-6 transition-transform active:scale-125 ${
                  reel.likedByMe ? 'fill-red-500 text-red-500' : 'text-white'
                }`}
              />
            </div>
            <span className="text-[11px] font-bold tabular-nums">{reel.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onShareReel(reel)}
            aria-label="Share reel"
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-black/45 flex items-center justify-center">
              <Share2 className="w-5 h-5 text-white" />
            </div>
            <span className="text-[11px] font-bold tabular-nums">{reel.sharesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pause' : 'Play'}
            className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center cursor-pointer"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveIdx((i) => (i + 1) % reels.length)}
            aria-label="Next reel"
            className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 flex items-center justify-center cursor-pointer"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>

        {/* Bottom Caption & Shoppable Product Card */}
        <div
          className="absolute left-3.5 right-16 bottom-4 z-20 space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#FFD600]">{reel.creatorName}</span>
              <span className="text-[10px] font-bold bg-[#0B53EB] px-2 py-0.5 rounded-full">
                {reel.badgeText}
              </span>
            </div>
            <h3 className="text-sm font-bold mt-1">{reel.title}</h3>
            <p className="text-xs text-white/85 line-clamp-2 mt-0.5">{reel.caption}</p>
          </div>

          {/* Shoppable Mini Card */}
          <div className="bg-white/95 backdrop-blur-md text-slate-900 rounded-2xl p-2.5 flex items-center gap-2.5 shadow-lg">
            <img
              src={reel.product.images[0]}
              alt={reel.product.title}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl object-cover bg-slate-100 shrink-0 cursor-pointer"
              onClick={() => fullProduct && onOpenProduct(fullProduct)}
            />
            <div
              className="min-w-0 flex-1 cursor-pointer"
              onClick={() => fullProduct && onOpenProduct(fullProduct)}
            >
              <div className="text-xs font-bold truncate">{reel.product.title}</div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-sm font-extrabold tabular-nums">{formatINR(reel.product.price)}</span>
                <span className="text-[10px] text-slate-400 line-through tabular-nums">
                  {formatINR(reel.product.mrp)}
                </span>
                <span className="text-[10px] font-bold text-[#16A34A]">{reel.product.discountPct}% off</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fullProduct && onQuickAddCart(fullProduct)}
              className="h-9 px-3 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-extrabold text-xs flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => fullProduct && onOpenProduct(fullProduct)}
              className="h-9 w-9 rounded-xl bg-[#0B53EB] text-white flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="View product"
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
