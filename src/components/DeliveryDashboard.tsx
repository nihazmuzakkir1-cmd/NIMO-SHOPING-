import React, { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, MapPin, Package, Phone, RefreshCw, Truck } from 'lucide-react';
import { apiFetch, formatDateShort, formatINR } from '../lib/api';
import { Order, User } from '../types';

interface DeliveryDashboardProps {
  user: User;
  onLogout: () => void;
}

export function DeliveryDashboard({ user, onLogout }: DeliveryDashboardProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(''), 2500);
  };

  const loadOrders = async () => {
    try {
      const res = await apiFetch<{ orders: Order[] }>('/api/delivery/orders');
      setOrders(res.orders);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to fetch orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadOrders();
      }
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleClaim = async (orderId: number) => {
    try {
      await apiFetch(`/api/delivery/orders/${orderId}/claim`, { method: 'POST' });
      await loadOrders();
      flash('Order claimed!');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not claim order.');
    }
  };

  const handleStatus = async (orderId: number, status: 'Out for Delivery' | 'Order Delivered') => {
    try {
      await apiFetch(`/api/delivery/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadOrders();
      flash(`Order marked as ${status}!`);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Update failed.');
    }
  };

  const myAssigned = orders.filter((o) => o.deliveryPartnerId === user.id);
  const openPool = orders.filter((o) => !o.deliveryPartnerId);

  return (
    <div className="min-h-dvh w-full max-w-[480px] mx-auto bg-[#F5F7FB] flex flex-col shadow-2xl">
      <header className="bg-gradient-to-r from-[#7C3AED] to-[#5B21B6] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold">NIMO Delivery Partner</h1>
            <p className="text-[11px] text-white/80">
              {user.name} · {user.phone}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadOrders}
            className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Refresh orders"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </header>

      {toast && (
        <div className="mx-3 mt-3 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs font-semibold">
          {toast}
        </div>
      )}

      <div className="flex-1 p-3 space-y-4 overflow-y-auto">
        <section>
          <h2 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider mb-2">
            My Active &amp; Completed Deliveries ({myAssigned.length})
          </h2>
          {loading ? (
            <div className="bg-white rounded-2xl p-6 text-center text-xs text-slate-500">Loading deliveries...</div>
          ) : myAssigned.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-xs text-slate-500">
              No assigned deliveries yet. Claim an order from the pool below!
            </div>
          ) : (
            <div className="space-y-2.5">
              {myAssigned.map((o) => (
                <div key={o.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">Order #{o.orderCode}</div>
                      <div className="text-[11px] text-slate-500">{formatDateShort(o.createdAt)}</div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        o.status === 'Order Delivered'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-purple-100 text-purple-700'
                      }`}
                    >
                      {o.status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-700 bg-slate-50 rounded-xl p-2.5 space-y-1">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#0B53EB] shrink-0 mt-0.5" />
                      <span>
                        <strong>{o.address.fullName}</strong>: {o.address.line1}, {o.address.city} - {o.address.pincode}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <a
                        href={`tel:${o.address.phone}`}
                        className="inline-flex items-center gap-1 text-[#0B53EB] font-bold underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        {o.address.phone}
                      </a>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatINR(o.totalAmount)} ({o.paymentStatus})
                      </span>
                    </div>
                  </div>

                  {o.status !== 'Order Delivered' && o.status !== 'Order Cancelled' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleStatus(o.id, 'Out for Delivery')}
                        className="py-2 rounded-xl bg-sky-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Out for Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatus(o.id, 'Order Delivered')}
                        className="py-2 rounded-xl bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Order Delivered
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider mb-2">
            Available Pool Orders ({openPool.length})
          </h2>
          {openPool.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-xs text-slate-500">
              All current orders are already claimed.
            </div>
          ) : (
            <div className="space-y-2.5">
              {openPool.map((o) => (
                <div key={o.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-purple-600" />
                      #{o.orderCode}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {o.address.city} ({o.address.pincode}) · {o.items.length} item(s) · {formatINR(o.totalAmount)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleClaim(o.id)}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Claim Order
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
