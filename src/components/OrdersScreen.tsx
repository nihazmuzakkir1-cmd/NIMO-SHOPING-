import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Package,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { apiFetch, formatDateShort, formatINR } from '../lib/api';
import { Order, OrderStatus, User } from '../types';

interface OrdersScreenProps {
  user: User | null;
  orders: Order[];
  onBack: () => void;
  onOpenLogin: () => void;
  onShopNow: () => void;
  onOrderUpdated?: (order: Order) => void;
}

const FILTERS: Array<'All' | OrderStatus> = [
  'All',
  'Order Pending',
  'Order Confirm',
  'Out for Delivery',
  'Order Delivered',
  'Order Cancelled',
];

export function OrdersScreen({
  user,
  orders,
  onBack,
  onOpenLogin,
  onShopNow,
  onOrderUpdated,
}: OrdersScreenProps) {
  const [filter, setFilter] = useState<'All' | OrderStatus>('All');
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [utrBusy, setUtrBusy] = useState(false);
  const [utrError, setUtrError] = useState('');
  const [utrSuccess, setUtrSuccess] = useState('');

  const liveSelectedOrder = useMemo(() => {
    if (!selectedOrder) return null;
    return orders.find((o) => o.id === selectedOrder.id) || selectedOrder;
  }, [orders, selectedOrder]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchesFilter = filter === 'All' || o.status === filter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        o.orderCode.toLowerCase().includes(q) ||
        o.items.some((it) => it.title.toLowerCase().includes(q));
      return matchesFilter && matchesQuery;
    });
  }, [orders, filter, searchQuery]);

  const statusBadgeClass = (status: Order['status']) => {
    switch (status) {
      case 'Order Delivered':
        return 'bg-emerald-100 text-emerald-700';
      case 'Order Confirm':
        return 'bg-blue-100 text-[#0B53EB]';
      case 'Out for Delivery':
        return 'bg-sky-100 text-sky-700';
      case 'Order Cancelled':
        return 'bg-red-100 text-red-700';
      default:
        return 'bg-amber-100 text-amber-700';
    }
  };

  const paymentBadgeClass = (payStatus: string) => {
    switch (payStatus) {
      case 'Payment Received':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Payment Verification':
        return 'bg-blue-50 text-[#0B53EB] border-blue-200';
      case 'Payment Not Received':
      case 'Payment Rejected':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'Refund Pending':
      case 'Refunded':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      default:
        return 'bg-amber-50 text-amber-800 border-amber-200';
    }
  };

  const openOrderModal = (order: Order) => {
    setSelectedOrder(order);
    setUtrInput(order.utrNumber || '');
    setUtrError('');
    setUtrSuccess('');
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveSelectedOrder) return;
    setUtrBusy(true);
    setUtrError('');
    setUtrSuccess('');
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${liveSelectedOrder.id}/submit-utr`, {
        method: 'POST',
        body: JSON.stringify({ utrNumber: utrInput }),
      });
      setSelectedOrder(res.order);
      onOrderUpdated?.(res.order);
      setUtrSuccess('UTR submitted! Payment is now under verification.');
    } catch (err) {
      setUtrError(err instanceof Error ? err.message : 'Failed to submit UTR.');
    } finally {
      setUtrBusy(false);
    }
  };

  const trackingSteps = ['Order Pending', 'Order Confirm', 'Out for Delivery', 'Order Delivered'] as const;

  return (
    <div className="flex-1 flex flex-col bg-[#F5F7FB]">
      {/* Blue Top Header */}
      <header className="bg-[#0B53EB] text-white px-3.5 h-14 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 -ml-1 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold tracking-tight">My Orders</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowSearch((v) => !v)}
          className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
          aria-label="Search orders"
        >
          <Search className="w-5 h-5" />
        </button>
      </header>

      {showSearch && (
        <div className="bg-[#0B53EB] px-3.5 pb-3">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Order #NIMO or product..."
            className="w-full h-9 px-3.5 rounded-full bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      )}

      {!user ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center py-12">
          <Package className="w-12 h-12 text-slate-300 mb-3" />
          <h2 className="text-base font-bold text-slate-900">Sign in to track your Orders</h2>
          <p className="text-xs text-slate-500 mt-1">View order history, UPI receipts, and live delivery status.</p>
          <button
            type="button"
            onClick={onOpenLogin}
            className="mt-4 px-6 h-11 rounded-xl bg-[#0B53EB] text-white font-bold text-sm cursor-pointer"
          >
            Login / Create Account
          </button>
        </div>
      ) : (
        <>
          {/* Filter Pills Row matching reference */}
          <div className="px-3 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  filter === f
                    ? 'bg-[#0B53EB] text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Orders List */}
          <div className="flex-1 px-3 pb-4 space-y-3">
            {filteredOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
                <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <div className="text-sm font-bold text-slate-800">No orders found</div>
                <p className="text-xs text-slate-500 mt-1">Place your first order from Deals of the Day!</p>
                <button
                  type="button"
                  onClick={onShopNow}
                  className="mt-4 px-5 h-10 rounded-xl bg-[#FFD600] text-slate-900 font-bold text-xs cursor-pointer"
                >
                  Browse Products
                </button>
              </div>
            ) : (
              filteredOrders.map((order) => (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        Order #{order.orderCode}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {formatDateShort(order.createdAt)}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold ${statusBadgeClass(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                  </div>

                  {/* Payment Verification Status Strip */}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${paymentBadgeClass(
                        order.paymentStatus
                      )}`}
                    >
                      {order.paymentStatus}
                    </span>
                    {order.utrNumber && (
                      <span className="text-[10px] font-mono text-slate-500">UTR: {order.utrNumber}</span>
                    )}
                  </div>

                  {/* Product Thumbnails */}
                  <div className="flex items-center gap-2.5 mt-3 overflow-x-auto no-scrollbar">
                    {order.items.map((it) => (
                      <div
                        key={it.id}
                        className="w-14 h-14 rounded-xl bg-[#F7F8FA] border border-slate-100 overflow-hidden shrink-0"
                      >
                        <img
                          src={it.image}
                          alt={it.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Bottom Bar with Total & View Details > */}
                  <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100">
                    <span className="text-xs font-bold text-slate-700 tabular-nums">
                      Total: {formatINR(order.totalAmount)} · {order.paymentMethod}
                    </span>
                    <button
                      type="button"
                      onClick={() => openOrderModal(order)}
                      className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0B53EB] hover:underline cursor-pointer"
                    >
                      <span>View Details</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* Order Tracking & Payment Verification Modal */}
      {liveSelectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-5 max-h-[88dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Order #{liveSelectedOrder.orderCode}</h3>
                <p className="text-xs text-slate-500">Placed on {formatDateShort(liveSelectedOrder.createdAt)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Unconfirmed / Payment / Cancelled Status Alert */}
            {(liveSelectedOrder.status === 'Order Pending' ||
              liveSelectedOrder.status === 'Order Cancelled' ||
              liveSelectedOrder.paymentStatus === 'Payment Not Received') && (
              <div
                className={`mt-3 rounded-2xl p-3 border text-xs ${
                  liveSelectedOrder.paymentStatus === 'Payment Not Received' ||
                  liveSelectedOrder.status === 'Order Cancelled'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-extrabold flex items-center gap-1.5">
                  {liveSelectedOrder.paymentStatus === 'Payment Not Received' ||
                  liveSelectedOrder.status === 'Order Cancelled' ? (
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-600" />
                  )}
                  {liveSelectedOrder.status === 'Order Cancelled'
                    ? 'Order Cancelled'
                    : liveSelectedOrder.paymentStatus}
                </div>
                <p className="mt-1 leading-relaxed">
                  {liveSelectedOrder.status === 'Order Cancelled'
                    ? 'This order has been cancelled.'
                    : liveSelectedOrder.paymentStatus === 'Payment Not Received'
                      ? 'Payment has not been received yet. Order is not confirmed. Please submit a valid UTR / Transaction ID below.'
                      : 'Your order is awaiting payment verification and will move to Order Confirm once payment is verified.'}
                </p>
                {liveSelectedOrder.paymentNote && (
                  <p className="mt-1 font-semibold">Note: {liveSelectedOrder.paymentNote}</p>
                )}
              </div>
            )}

            {/* Submit / Update UTR if Pending or Not Received */}
            {['Payment Pending', 'Payment Not Received'].includes(liveSelectedOrder.paymentStatus) &&
              liveSelectedOrder.paymentMethod !== 'COD' &&
              liveSelectedOrder.status !== 'Order Cancelled' && (
                <form onSubmit={handleSubmitUtr} className="mt-3 bg-blue-50/50 border border-blue-200 rounded-2xl p-3 space-y-2">
                  <label className="block text-xs font-bold text-slate-800">
                    Submit UPI Transaction ID / UTR Number
                  </label>
                  {utrError && <div className="text-xs font-semibold text-red-600">{utrError}</div>}
                  {utrSuccess && <div className="text-xs font-semibold text-emerald-700">{utrSuccess}</div>}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={utrInput}
                      onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                      placeholder="Enter UTR number"
                      className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono uppercase"
                    />
                    <button
                      type="submit"
                      disabled={utrBusy}
                      className="px-3.5 py-2 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer"
                    >
                      {utrBusy ? 'Saving...' : 'Submit UTR'}
                    </button>
                  </div>
                </form>
              )}

            {/* Live Tracking Steps */}
            <div className="mt-4 bg-slate-50 rounded-2xl p-3.5 border border-slate-100">
              <div className="text-xs font-bold text-slate-700 mb-3 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#0B53EB]" />
                Order &amp; Delivery Tracking
              </div>
              <div className="space-y-3">
                {trackingSteps.map((step, i) => {
                  const currentIdx = trackingSteps.indexOf(liveSelectedOrder.status as (typeof trackingSteps)[number]);
                  const reached = currentIdx >= i && currentIdx !== -1;
                  return (
                    <div key={step} className="flex items-center gap-3">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                          reached ? 'bg-[#16A34A] text-white' : 'bg-slate-200 text-slate-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1">
                        <div className={`text-xs font-bold ${reached ? 'text-slate-900' : 'text-slate-400'}`}>
                          {step}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {liveSelectedOrder.deliveryPartnerName && (
                <div className="mt-3 pt-2.5 border-t border-slate-200 text-xs text-slate-600">
                  Delivery Partner: <span className="font-bold text-slate-900">{liveSelectedOrder.deliveryPartnerName}</span>
                </div>
              )}
            </div>

            {/* Items */}
            <div className="mt-4 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-700">Items Ordered</h4>
              {liveSelectedOrder.items.map((it) => (
                <div key={it.id} className="flex items-center gap-3 bg-white border border-slate-100 rounded-xl p-2.5">
                  <img
                    src={it.image}
                    alt={it.title}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover bg-slate-50"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 truncate">{it.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {it.selectedColor} · Size {it.selectedSize} · Qty {it.quantity}
                    </div>
                  </div>
                  <div className="text-xs font-bold text-slate-900 tabular-nums">
                    {formatINR(it.price * it.quantity)}
                  </div>
                </div>
              ))}
            </div>

            {/* Address & Payment */}
            <div className="mt-4 rounded-2xl border border-slate-100 p-3.5 space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#0B53EB] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-slate-900">
                    {liveSelectedOrder.address.fullName} ({liveSelectedOrder.address.phone})
                  </div>
                  <div className="text-slate-600">
                    {liveSelectedOrder.address.line1}, {liveSelectedOrder.address.city}, {liveSelectedOrder.address.state} -{' '}
                    {liveSelectedOrder.address.pincode}
                  </div>
                </div>
              </div>
              <div className="border-t border-slate-100 pt-2 flex justify-between text-slate-600">
                <span>Payment ({liveSelectedOrder.paymentMethod})</span>
                <span className="font-bold text-slate-900">{liveSelectedOrder.paymentStatus}</span>
              </div>
              {(liveSelectedOrder.utrNumber || liveSelectedOrder.upiTxnRef) && (
                <div className="flex justify-between text-slate-500">
                  <span>UTR / Transaction ID</span>
                  <span className="font-mono">{liveSelectedOrder.utrNumber || liveSelectedOrder.upiTxnRef}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1 border-t border-slate-100">
                <span>Order Total</span>
                <span className="tabular-nums">{formatINR(liveSelectedOrder.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
