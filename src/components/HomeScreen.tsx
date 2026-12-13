import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Heart,
  LayoutGrid,
  LogIn,
  Menu,
  Package,
  Search,
  ShoppingCart,
  Smartphone,
  Tag,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatINR } from '../lib/api';
import { AppScreen, NotificationItem, Offer, Product, User } from '../types';
import { NimoBagIcon, NimoWordmark } from './NimoBrand';

interface HomeScreenProps {
  user: User | null;
  products: Product[];
  offers: Offer[];
  wishlistIds: Set<number>;
  cartCount: number;
  notifications: NotificationItem[];
  onOpenProduct: (product: Product) => void;
  onToggleWishlist: (productId: number) => void;
  onNavigate: (screen: AppScreen) => void;
  onSelectCategory: (category: string) => void;
  onOpenLogin: () => void;
  onMarkNotificationsRead: () => void;
  onOpenInstallApp?: () => void;
}

const HOME_CATEGORIES = [
  {
    id: 'Men Fashion',
    label: 'Men Fashion',
    bg: 'bg-[#E5EEFF]',
    img: '/src/assets/images/product_black_shirt_1797169636483.jpg',
  },
  {
    id: 'Shoes',
    label: 'Shoes',
    bg: 'bg-[#FFF5D6]',
    img: '/src/assets/images/product_white_sneakers_1797169636683.jpg',
  },
  {
    id: 'Jeans',
    label: 'Jeans',
    bg: 'bg-[#E8F1FE]',
    img: '/src/assets/images/product_blue_jeans_1797169637707.jpg',
  },
  {
    id: 'T-Shirt',
    label: 'T-Shirt',
    bg: 'bg-[#EFF5FF]',
    img: '/src/assets/images/product_blue_tshirt_1797169636664.jpg',
  },
  {
    id: 'More',
    label: 'More',
    bg: 'bg-[#EBF2FF]',
    img: null,
  },
];

export function HomeScreen({
  user,
  products,
  offers,
  wishlistIds,
  cartCount,
  notifications,
  onOpenProduct,
  onToggleWishlist,
  onNavigate,
  onSelectCategory,
  onOpenLogin,
  onMarkNotificationsRead,
  onOpenInstallApp,
}: HomeScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [bannerIndex, setBannerIndex] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const banners = useMemo(() => {
    const offerBanners = offers.filter((o) => o.bannerTitle);
    if (offerBanners.length > 0) {
      return offerBanners.map((o) => ({
        title: o.bannerTitle || 'Big Saving Days',
        subtitle: o.bannerSubtitle || 'Up to 70% OFF',
        cta: o.bannerCta || 'Shop Now',
        code: o.code,
      }));
    }
    return [
      { title: 'Big Saving Days', subtitle: 'Up to 70% OFF', cta: 'Shop Now', code: 'NIMO50' },
      { title: 'Gold Member Fest', subtitle: 'Extra 30% OFF', cta: 'Shop Now', code: 'WELCOME20' },
      { title: 'Footwear & Denim', subtitle: 'Starts at ₹699', cta: 'Explore', code: 'SAVE100' },
      { title: 'New Arrivals', subtitle: 'Fresh Drops Daily', cta: 'Shop Now', code: 'NIMO50' },
    ];
  }, [offers]);

  const activeBanner = banners[bannerIndex % banners.length];

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, searchQuery]);

  const dealsProducts = useMemo(() => {
    const deals = products.filter((p) => p.isDeal);
    return (deals.length >= 3 ? deals : products).slice(0, 6);
  }, [products]);

  const trendingProducts = useMemo(() => {
    return products.filter((p) => !dealsProducts.slice(0, 3).some((d) => d.id === p.id));
  }, [products, dealsProducts]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex-1 flex flex-col bg-[#F5F7FB]">
      {/* Blue NIMO Top Header */}
      <header className="bg-[#0B53EB] px-3.5 pt-3 pb-3.5 sticky top-0 z-20 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="Open Menu"
            >
              <Menu className="w-6 h-6" />
            </button>
            <NimoWordmark className="text-[24px] tracking-tight" />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                onMarkNotificationsRead();
              }}
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-[22px] h-[22px]" />
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-[#FFD600] border-2 border-[#0B53EB]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="My Cart"
            >
              <ShoppingCart className="w-[22px] h-[22px]" />
              {cartCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* White Pill Search Bar */}
        <div className="relative">
          <div className="bg-white rounded-full h-10 px-3.5 flex items-center gap-2.5 shadow-xs">
            <Search className="w-[18px] h-[18px] text-slate-400 shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for products..."
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Instant Search Dropdown */}
          {searchQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-12 bg-white rounded-2xl shadow-xl border border-slate-200 max-h-72 overflow-y-auto z-40 divide-y divide-slate-100">
              {searchResults.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  No products matching &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                searchResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      onOpenProduct(p);
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <img
                      src={p.images[0]}
                      alt={p.title}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">{p.title}</div>
                      <div className="text-xs text-slate-500 truncate">{p.category}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold text-slate-900 tabular-nums">{formatINR(p.price)}</div>
                      <div className="text-[11px] font-semibold text-[#16A34A]">{p.discountPct}% off</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Scroll Content */}
      <div className="flex-1 pb-4">
        {/* Big Saving Days Promo Banner */}
        <section className="px-3 pt-3">
          <div className="relative rounded-2xl overflow-hidden bg-gradient-to-r from-[#0A3FD8] via-[#1051F2] to-[#0830A6] h-[162px] flex items-center shadow-sm">
            <img
              src="/src/assets/images/nimo_promo_hero_1797169636805.jpg"
              alt="Big Saving Days Promo"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-right opacity-95"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0A3FD8] via-[#0B4CE6]/90 to-transparent w-[68%]" />

            <div className="relative z-10 pl-4 pr-2 max-w-[64%]">
              <h2 className="text-white font-bold text-[17px] leading-tight">
                {activeBanner.title}
              </h2>
              <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
                <span className="text-white/95 text-xs font-medium">Up to</span>
                <span className="text-[#FFD600] font-extrabold text-[22px] leading-none tracking-tight">
                  {activeBanner.subtitle.replace(/^Up to\s+/i, '')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('categories')}
                className="mt-3 inline-flex items-center gap-1.5 bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-bold text-xs px-3.5 py-2 rounded-full shadow-sm active:scale-95 transition-transform cursor-pointer"
              >
                <span>{activeBanner.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Carousel Dots */}
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5">
              {banners.slice(0, 4).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setBannerIndex(idx)}
                  aria-label={`Banner ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    bannerIndex % banners.length === idx ? 'w-3.5 bg-white' : 'w-1.5 bg-white/45'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* 5 Circular Category Icons */}
        <section className="px-3 pt-4 pb-2 bg-white mt-3 border-y border-slate-100">
          <div className="grid grid-cols-5 gap-1.5">
            {HOME_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  if (cat.id === 'More') {
                    onSelectCategory('All');
                    onNavigate('categories');
                  } else {
                    onSelectCategory(cat.id);
                    onNavigate('categories');
                  }
                }}
                className="flex flex-col items-center gap-1.5 py-1 group cursor-pointer"
              >
                <div
                  className={`w-14 h-14 rounded-full ${cat.bg} flex items-center justify-center overflow-hidden border border-slate-100 shadow-2xs group-active:scale-95 transition-transform`}
                >
                  {cat.img ? (
                    <img
                      src={cat.img}
                      alt={cat.label}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 object-cover rounded-full"
                    />
                  ) : (
                    <LayoutGrid className="w-6 h-6 text-[#0B53EB]" />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-800 text-center leading-tight line-clamp-2">
                  {cat.label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Deals of the Day */}
        <section className="mt-3 bg-white px-3 pt-3.5 pb-4 border-y border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[17px] font-bold text-slate-900 tracking-tight">Deals of the Day</h2>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All');
                onNavigate('categories');
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0B53EB] hover:underline cursor-pointer"
            >
              <span>See All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 3-Column Exact Deal Cards Row */}
          <div className="grid grid-cols-3 gap-2.5">
            {dealsProducts.slice(0, 3).map((product) => {
              const liked = wishlistIds.has(product.id);
              return (
                <div
                  key={product.id}
                  className="relative bg-white rounded-xl border border-slate-200/90 p-2 shadow-2xs flex flex-col"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWishlist(product.id);
                    }}
                    aria-label={liked ? 'Remove from wishlist' : 'Add to wishlist'}
                    className="absolute top-1.5 right-1.5 z-10 w-7 h-7 rounded-full bg-white/95 border border-slate-200 flex items-center justify-center shadow-2xs cursor-pointer"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${liked ? 'fill-red-500 text-red-500' : 'text-slate-600'}`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenProduct(product)}
                    className="text-left flex-1 flex flex-col cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-lg bg-[#F7F8FA] overflow-hidden mb-2 flex items-center justify-center">
                      <img
                        src={product.images[0]}
                        alt={product.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex items-baseline gap-1 flex-wrap mt-auto">
                      <span className="text-[13px] font-extrabold text-slate-900 tabular-nums">
                        {formatINR(product.price)}
                      </span>
                      <span className="text-[10px] text-slate-400 line-through tabular-nums">
                        {formatINR(product.mrp)}
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-[#16A34A] mt-0.5">
                      {product.discountPct}% OFF
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Trending Collection below the fold */}
        {trendingProducts.length > 0 && (
          <section className="mt-3 bg-white px-3 pt-3.5 pb-4 border-y border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[16px] font-bold text-slate-900">Recommended for You</h2>
              <button
                type="button"
                onClick={() => onNavigate('reels')}
                className="text-xs font-bold text-[#0B53EB] cursor-pointer"
              >
                Watch Reels →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {trendingProducts.slice(0, 4).map((product) => {
                const liked = wishlistIds.has(product.id);
                return (
                  <div
                    key={product.id}
                    className="relative bg-white rounded-xl border border-slate-200/90 p-2.5 flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(product.id)}
                      className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-white/95 border border-slate-200 flex items-center justify-center shadow-2xs cursor-pointer"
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
                      <div className="w-full aspect-[4/3] rounded-lg bg-[#F7F8FA] overflow-hidden mb-2">
                        <img
                          src={product.images[0]}
                          alt={product.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="text-xs font-bold text-slate-900 line-clamp-1">{product.title}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{product.subtitle}</div>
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
              })}
            </div>
          </section>
        )}
      </div>

      {/* Hamburger Slide-Out Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex">
          <div className="w-[285px] bg-white h-full flex flex-col shadow-2xl">
            <div className="bg-[#0B53EB] p-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center">
                  <NimoBagIcon className="w-7 h-6" />
                </div>
                <div>
                  <div className="font-bold text-sm">{user ? user.name : 'Welcome Guest'}</div>
                  <div className="text-[11px] text-white/80">{user ? user.email : 'Sign in for rewards'}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 py-2 divide-y divide-slate-100 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('home');
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <LayoutGrid className="w-4 h-4 text-[#0B53EB]" />
                All Categories
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('reels');
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Tag className="w-4 h-4 text-[#0B53EB]" />
                Product Reels &amp; Offers
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('orders');
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Package className="w-4 h-4 text-[#0B53EB]" />
                My Orders
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('profile');
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <UserIcon className="w-4 h-4 text-[#0B53EB]" />
                My Profile &amp; Membership
              </button>
              {onOpenInstallApp && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenInstallApp();
                  }}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4 text-[#0B53EB]" />
                  Install Android App / APK
                </button>
              )}
              {!user && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenLogin();
                  }}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-sm font-bold text-[#0B53EB] hover:bg-blue-50 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In / Create Account
                </button>
              )}
            </div>
          </div>
          <div className="flex-1" onClick={() => setDrawerOpen(false)} />
        </div>
      )}

      {/* Notifications Sheet */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-4 max-h-[75dvh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Notifications</h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 py-1">
              {notifications.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="py-3">
                    <div className="text-sm font-bold text-slate-900">{n.title}</div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
