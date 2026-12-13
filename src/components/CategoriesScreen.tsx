import React, { useMemo, useState } from 'react';
import { ArrowLeft, Heart, Search, ShoppingCart, Star, X } from 'lucide-react';
import { formatINR } from '../lib/api';
import { AppScreen, Product } from '../types';

interface CategoriesScreenProps {
  products: Product[];
  selectedCategory: string;
  wishlistIds: Set<number>;
  cartCount: number;
  onSelectCategory: (category: string) => void;
  onOpenProduct: (product: Product) => void;
  onToggleWishlist: (productId: number) => void;
  onNavigate: (screen: AppScreen) => void;
}

export function CategoriesScreen({
  products,
  selectedCategory,
  wishlistIds,
  cartCount,
  onSelectCategory,
  onOpenProduct,
  onToggleWishlist,
  onNavigate,
}: CategoriesScreenProps) {
  const [search, setSearch] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>(['All', 'Men Fashion', 'Shoes', 'Jeans', 'T-Shirt', 'Watches', 'Electronics']);
    for (const p of products) set.add(p.category);
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = selectedCategory === 'All' || p.category === selectedCategory;
      const searchOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [products, selectedCategory, search]);

  return (
    <div className="flex-1 flex flex-col bg-[#F5F7FB]">
      <header className="bg-[#0B53EB] text-white px-3.5 pt-3 pb-3 sticky top-0 z-20">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="w-9 h-9 -ml-1 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-bold">Categories</h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cart')}
            className="relative w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Cart"
          >
            <ShoppingCart className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </button>
        </div>

        <div className="bg-white rounded-full h-9 px-3.5 flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter in categories..."
            className="w-full text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} className="text-slate-400 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Category Filter Strip */}
      <div className="bg-white border-b border-slate-200 px-3 py-2.5 flex gap-2 overflow-x-auto no-scrollbar">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => onSelectCategory(cat)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedCategory === cat
                ? 'bg-[#0B53EB] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      <div className="p-3 grid grid-cols-2 gap-2.5">
        {filtered.length === 0 ? (
          <div className="col-span-2 bg-white rounded-2xl p-8 text-center text-xs text-slate-500">
            No products found in {selectedCategory}.
          </div>
        ) : (
          filtered.map((product) => {
            const liked = wishlistIds.has(product.id);
            return (
              <div
                key={product.id}
                className="relative bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-white/95 border border-slate-200 flex items-center justify-center cursor-pointer"
                  aria-label="Toggle wishlist"
                >
                  <Heart
                    className={`w-4 h-4 ${liked ? 'fill-red-500 text-red-500' : 'text-slate-600'}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProduct(product)}
                  className="text-left flex-1 flex flex-col cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-lg bg-[#F7F8FA] overflow-hidden mb-2">
                    <img
                      src={product.images[0]}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">{product.category}</div>
                  <div className="text-xs font-bold text-slate-900 line-clamp-1 mt-0.5">{product.title}</div>
                  <div className="flex items-center gap-1 mt-1">
                    <span className="inline-flex items-center gap-0.5 bg-[#16A34A] text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                      {product.rating.toFixed(1)}
                      <Star className="w-2.5 h-2.5 fill-white" />
                    </span>
                    <span className="text-[10px] text-slate-500">({product.ratingsCount})</span>
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-1.5">
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatINR(product.price)}
                    </span>
                    <span className="text-[11px] text-slate-400 line-through tabular-nums">
                      {formatINR(product.mrp)}
                    </span>
                    <span className="text-[11px] font-bold text-[#16A34A]">{product.discountPct}% off</span>
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
