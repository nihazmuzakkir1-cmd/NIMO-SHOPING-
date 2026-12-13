import React from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { formatINR } from '../lib/api';
import { CartItem, CartSummary, MembershipPlan, User } from '../types';

interface CartScreenProps {
  user: User | null;
  items: CartItem[];
  summary: CartSummary;
  activePlan?: MembershipPlan | null;
  onBack: () => void;
  onUpdateQty: (itemId: number, quantity: number) => void;
  onToggleSelect: (itemId: number, selected: boolean) => void;
  onClearSelected: () => void;
  onProceedToBuy: () => void;
  onOpenLogin: () => void;
  onBrowseProducts: () => void;
}

export function CartScreen({
  user,
  items,
  summary,
  activePlan,
  onBack,
  onUpdateQty,
  onToggleSelect,
  onClearSelected,
  onProceedToBuy,
  onOpenLogin,
  onBrowseProducts,
}: CartScreenProps) {
  const hasSelected = items.some((i) => i.selected);

  return (
    <div className="flex-1 flex flex-col bg-[#F5F7FB] min-h-dvh">
      {/* Blue Top Header */}
      <header className="bg-[#0B53EB] text-white px-3.5 h-14 flex items-center justify-between sticky top-0 z-20 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 -ml-1 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold tracking-tight">My Cart</h1>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearSelected}
            className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Clear selected items"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        )}
      </header>

      {!user ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 rounded-full bg-blue-100 text-[#0B53EB] flex items-center justify-center mb-3">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Sign in to view your Cart</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            Your cart items and membership discounts stay saved across sessions when signed in.
          </p>
          <button
            type="button"
            onClick={onOpenLogin}
            className="mt-4 px-6 h-11 rounded-xl bg-[#0B53EB] text-white font-bold text-sm cursor-pointer"
          >
            Login / Create Account
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Your NIMO Cart is empty</h2>
          <p className="text-xs text-slate-500 mt-1">Explore Deals of the Day to add items to your cart.</p>
          <button
            type="button"
            onClick={onBrowseProducts}
            className="mt-4 px-6 h-11 rounded-xl bg-[#FFD600] text-slate-900 font-bold text-sm cursor-pointer"
          >
            Shop Now
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col">
          {/* Cart Item Rows */}
          <div className="bg-white divide-y divide-slate-100">
            {items.map((item) => (
              <div key={item.id} className="px-3.5 py-3.5 flex items-center gap-3">
                {/* Blue Checkbox matching reference */}
                <button
                  type="button"
                  onClick={() => onToggleSelect(item.id, !item.selected)}
                  aria-label={item.selected ? 'Deselect item' : 'Select item'}
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    item.selected
                      ? 'bg-[#0B53EB] border-[#0B53EB] text-white'
                      : 'bg-white border-slate-300'
                  }`}
                >
                  {item.selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </button>

                {/* Product Thumbnail */}
                <div className="w-20 h-20 rounded-xl bg-[#F7F8FA] border border-slate-100 overflow-hidden shrink-0">
                  <img
                    src={item.image}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Product Details + Stepper */}
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{item.title}</h3>
                  <div className="text-xs text-slate-500 mt-0.5">{item.selectedColor}</div>
                  <div className="text-xs text-slate-500">Size: {item.selectedSize}</div>

                  <div className="flex items-center justify-between mt-2">
                    <span className="text-base font-extrabold text-slate-900 tabular-nums">
                      {formatINR(item.price)}
                    </span>

                    <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white h-8">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="w-8 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2 text-xs font-bold text-slate-900 tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                        aria-label="Increase quantity"
                        className="w-8 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Green Savings Banner matching reference */}
          {summary.totalSavings > 0 && (
            <div className="bg-[#E8F8EE] border-y border-[#BBE9CB] px-4 py-2.5 flex items-center justify-center gap-2 mt-2">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span className="text-xs font-bold text-[#15803D]">
                You saved {formatINR(summary.totalSavings)} on this order!
              </span>
            </div>
          )}

          {/* Price Breakdown */}
          <div className="bg-white px-4 py-3.5 mt-2 space-y-2 border-y border-slate-100">
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900 tabular-nums">{formatINR(summary.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>
                Discount
                {summary.membershipDiscount > 0 && activePlan ? ` (${activePlan.name} ${activePlan.discountPct}%)` : ''}
              </span>
              <span className="font-bold text-[#16A34A] tabular-nums">
                -{formatINR(summary.membershipDiscount > 0 ? summary.membershipDiscount : summary.mrpSavings)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Delivery Fee</span>
              <span className="font-bold text-[#16A34A]">FREE</span>
            </div>

            <div className="border-t border-slate-200 pt-2.5 mt-2 flex items-center justify-between">
              <span className="text-base font-extrabold text-slate-900">Total Amount</span>
              <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatINR(summary.totalAmount)}
              </span>
            </div>
          </div>

          {/* Yellow Proceed to Buy CTA */}
          <div className="mt-auto bg-white p-3.5 border-t border-slate-200 sticky bottom-0">
            <button
              type="button"
              disabled={!hasSelected}
              onClick={onProceedToBuy}
              className="w-full h-12 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs active:scale-[0.99] transition-transform disabled:opacity-50 cursor-pointer"
            >
              <span>Proceed to Buy</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
