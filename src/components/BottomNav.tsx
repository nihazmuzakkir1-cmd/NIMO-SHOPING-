import React from 'react';
import { Home, LayoutGrid, PlaySquare, ShoppingCart, User } from 'lucide-react';
import { AppScreen } from '../types';

interface BottomNavProps {
  activeScreen: AppScreen;
  cartCount: number;
  onNavigate: (screen: AppScreen) => void;
}

export function BottomNav({ activeScreen, cartCount, onNavigate }: BottomNavProps) {
  const items: Array<{ id: AppScreen; label: string; icon: React.ReactNode }> = [
    {
      id: 'home',
      label: 'Home',
      icon: <Home className="w-[22px] h-[22px]" strokeWidth={activeScreen === 'home' ? 2.4 : 1.9} />,
    },
    {
      id: 'categories',
      label: 'Categories',
      icon: <LayoutGrid className="w-[22px] h-[22px]" strokeWidth={activeScreen === 'categories' ? 2.4 : 1.9} />,
    },
    {
      id: 'reels',
      label: 'Reels',
      icon: <PlaySquare className="w-[22px] h-[22px]" strokeWidth={activeScreen === 'reels' ? 2.4 : 1.9} />,
    },
    {
      id: 'cart',
      label: 'Cart',
      icon: <ShoppingCart className="w-[22px] h-[22px]" strokeWidth={activeScreen === 'cart' ? 2.4 : 1.9} />,
    },
    {
      id: 'profile',
      label: 'Account',
      icon: <User className="w-[22px] h-[22px]" strokeWidth={activeScreen === 'profile' || activeScreen === 'orders' ? 2.4 : 1.9} />,
    },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="sticky bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200/90 px-1 py-1.5 shadow-[0_-2px_10px_rgba(15,23,42,0.05)]"
    >
      <div className="grid grid-cols-5 items-center">
        {items.map((item) => {
          const isActive =
            activeScreen === item.id || (item.id === 'profile' && activeScreen === 'orders');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative flex flex-col items-center justify-center min-h-[46px] py-1 rounded-xl transition-colors cursor-pointer ${
                isActive ? 'text-[#0B53EB]' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <div className="relative">
                {item.icon}
                {item.id === 'cart' && cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] leading-tight mt-0.5 whitespace-nowrap ${
                  isActive ? 'font-bold text-[#0B53EB]' : 'font-medium text-slate-600'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
