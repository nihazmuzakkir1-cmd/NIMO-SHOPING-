import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { formatINR } from '../lib/api';
import { Offer, Product } from '../types';

interface ProductDetailScreenProps {
  product: Product;
  offers: Offer[];
  liked: boolean;
  onBack: () => void;
  onToggleWishlist: (productId: number) => void;
  onShare: (product: Product) => void;
  onAddToCart: (product: Product, color: string, size: string) => Promise<void>;
  onBuyNow: (product: Product, color: string, size: string) => void;
}

export function ProductDetailScreen({
  product,
  offers,
  liked,
  onBack,
  onToggleWishlist,
  onShare,
  onAddToCart,
  onBuyNow,
}: ProductDetailScreenProps) {
  const images = product.images.length > 0 ? product.images : ['/src/assets/images/product_model_shirt_1797169636382.jpg'];
  const [imgIdx, setImgIdx] = useState(0);
  const [selectedColor, setSelectedColor] = useState(product.colors[0] || 'Default');
  const [selectedSize, setSelectedSize] = useState(product.sizes[2] || product.sizes[0] || 'M');
  const [adding, setAdding] = useState(false);
  const [offersModalOpen, setOffersModalOpen] = useState(false);

  const primaryOffer = offers[0] || {
    id: 1,
    code: 'NIMO50',
    title: '₹50 Off on Orders above ₹999',
    description: 'Apply NIMO50 at checkout',
  };

  const handleAdd = async () => {
    setAdding(true);
    try {
      await onAddToCart(product, selectedColor, selectedSize);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#F5F7FB] min-h-dvh">
      {/* Main Scrollable Area */}
      <div className="flex-1 pb-24">
        {/* Top Photo Gallery */}
        <div className="relative w-full aspect-[4/4.2] bg-slate-100 overflow-hidden">
          <img
            src={images[imgIdx % images.length]}
            alt={product.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-opacity duration-200"
          />

          {/* Floating Back Button */}
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="absolute top-3.5 left-3.5 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow-md cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          {/* Floating Heart + Share Buttons */}
          <div className="absolute top-3.5 right-3.5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className="w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow-md cursor-pointer"
            >
              <Heart className={`w-5 h-5 ${liked ? 'fill-red-500 text-red-500' : 'text-slate-800'}`} />
            </button>
            <button
              type="button"
              onClick={() => onShare(product)}
              aria-label="Share product"
              className="w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow-md cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
            </button>
          </div>

          {/* Left/Right Gallery Arrows when multiple images */}
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setImgIdx((i) => (i - 1 + images.length) % images.length)}
                aria-label="Previous image"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-black/55 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setImgIdx((i) => (i + 1) % images.length)}
                aria-label="Next image"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-black/55 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Bottom-Center 1/5 Pill */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/55 text-white text-xs font-semibold px-3 py-0.5 rounded-full tabular-nums">
            {(imgIdx % images.length) + 1}/{images.length}
          </div>
        </div>

        {/* Thumbnail Strip if > 1 image */}
        {images.length > 1 && (
          <div className="bg-white px-4 pt-2.5 pb-1 flex gap-2 overflow-x-auto no-scrollbar">
            {images.map((src, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setImgIdx(idx)}
                className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                  imgIdx === idx ? 'border-[#0B53EB]' : 'border-slate-200 opacity-75'
                }`}
              >
                <img src={src} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* Product Info Section */}
        <div className="bg-white px-4 pt-3 pb-4 border-b border-slate-100">
          <h1 className="text-[18px] font-bold text-slate-900 leading-snug">{product.title}</h1>
          <p className="text-[15px] font-medium text-slate-700 mt-0.5">{product.subtitle}</p>

          {/* Rating & Assured Row */}
          <div className="flex items-center gap-2.5 mt-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1 bg-[#16A34A] text-white text-xs font-bold px-2 py-0.5 rounded-md tabular-nums">
              {product.rating.toFixed(1)}
              <Star className="w-3 h-3 fill-white" />
            </span>
            <span className="text-xs font-medium text-slate-500">({product.ratingsCount})</span>
            {product.assured && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B53EB]">
                <ShieldCheck className="w-4 h-4 fill-[#0B53EB] text-white" />
                Assured
              </span>
            )}
          </div>

          {/* Price Row */}
          <div className="flex items-baseline gap-2.5 mt-3">
            <span className="text-[28px] font-extrabold text-slate-900 leading-none tabular-nums">
              {formatINR(product.price)}
            </span>
            <span className="text-base text-slate-400 line-through tabular-nums">
              {formatINR(product.mrp)}
            </span>
            <span className="text-base font-bold text-[#16A34A]">
              {product.discountPct}% off
            </span>
          </div>

          {/* Color & Size Pickers */}
          <div className="mt-4 space-y-3 pt-3 border-t border-slate-100">
            <div>
              <div className="text-xs font-semibold text-slate-600 mb-1.5">
                Color: <span className="text-slate-900 font-bold">{selectedColor}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedColor(c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      selectedColor === c
                        ? 'border-[#0B53EB] bg-[#EBF2FF] text-[#0B53EB]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-600 mb-1.5">
                Size: <span className="text-slate-900 font-bold">{selectedSize}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSelectedSize(s)}
                    className={`min-w-[40px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      selectedSize === s
                        ? 'border-[#0B53EB] bg-[#0B53EB] text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Offers Section matching reference */}
        <div className="bg-white px-4 py-3.5 mt-2 border-y border-slate-100">
          <div className="flex items-center gap-2 mb-2.5">
            <Tag className="w-4 h-4 text-[#16A34A] fill-[#16A34A]" />
            <h2 className="text-[15px] font-bold text-slate-900">Offers</h2>
          </div>
          <button
            type="button"
            onClick={() => setOffersModalOpen(true)}
            className="w-full flex items-center justify-between gap-2 text-left py-1 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Tag className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span className="text-[13px] font-medium text-slate-800 truncate">
                {primaryOffer.title}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>

        {/* Description Card */}
        <div className="bg-white px-4 py-3.5 mt-2 border-y border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 mb-1.5">Product Details</h3>
          <p className="text-xs text-slate-600 leading-relaxed">{product.description}</p>
          <div className="mt-2.5 text-xs text-slate-500">
            Category: <span className="font-semibold text-slate-700">{product.category}</span> ·{' '}
            <span>{product.stock > 0 ? `In Stock (${product.stock} left)` : 'Out of Stock'}</span>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Buy Bar */}
      <div className="sticky bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-3.5 py-2.5 flex items-center gap-3 shadow-[0_-4px_14px_rgba(15,23,42,0.06)]">
        <button
          type="button"
          onClick={handleAdd}
          disabled={adding || product.stock < 1}
          className="flex-1 h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-50 cursor-pointer"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>{adding ? 'Adding...' : 'Add to Cart'}</span>
        </button>

        <button
          type="button"
          onClick={() => onBuyNow(product, selectedColor, selectedSize)}
          disabled={product.stock < 1}
          className="flex-1 h-12 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-extrabold text-sm flex items-center justify-center shadow-xs active:scale-[0.98] transition-transform disabled:opacity-50 cursor-pointer"
        >
          Buy Now
        </button>
      </div>

      {/* All Offers Modal */}
      {offersModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-5 max-h-[75dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Available NIMO Offers</h3>
              <button
                type="button"
                onClick={() => setOffersModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 mt-3">
              {offers.map((o) => (
                <div key={o.id} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#047857] bg-emerald-100 px-2 py-0.5 rounded-md">
                      {o.code}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">Min order ₹{o.minOrder}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-1.5">{o.title}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{o.description}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
