import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  MapPin,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  Tag,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { Address, MembershipPlan, Offer, Order, PaymentSettings, Product, User } from '../types';

interface BuyNowItem {
  product: Product;
  selectedColor: string;
  selectedSize: string;
  quantity: number;
}

interface CheckoutModalProps {
  user: User;
  addresses: Address[];
  offers: Offer[];
  cartSubtotal: number;
  buyNowItem: BuyNowItem | null;
  paymentSettings: PaymentSettings | null;
  activePlan: MembershipPlan | null;
  onClose: () => void;
  onAddressAdded: () => void;
  onOrderSuccess: (order: Order) => void;
}

type CheckoutMethod = 'QR' | 'Google Pay' | 'PhonePe' | 'Paytm' | 'UPI' | 'WALLET' | 'COD';

export function CheckoutModal({
  user,
  addresses,
  offers,
  cartSubtotal,
  buyNowItem,
  paymentSettings,
  activePlan,
  onClose,
  onAddressAdded,
  onOrderSuccess,
}: CheckoutModalProps) {
  const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
  const [selectedAddressId, setSelectedAddressId] = useState<number>(defaultAddr?.id || 0);
  const [addingAddress, setAddingAddress] = useState(addresses.length === 0);

  // Inline new address fields
  const [fullName, setFullName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');

  // Coupon & Payment
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Offer | null>(null);

  const enabledMethods = useMemo(() => {
    const list: Array<{ id: CheckoutMethod; label: string; sub: string }> = [];
    if (!paymentSettings || paymentSettings.qrEnabled) {
      list.push({ id: 'QR', label: 'Scan QR', sub: 'Any UPI App' });
    }
    if (!paymentSettings || paymentSettings.gpayEnabled) {
      list.push({ id: 'Google Pay', label: paymentSettings?.gpayDetails.label || 'Google Pay', sub: 'GPay UPI' });
    }
    if (!paymentSettings || paymentSettings.phonepeEnabled) {
      list.push({ id: 'PhonePe', label: paymentSettings?.phonepeDetails.label || 'PhonePe', sub: 'PhonePe UPI' });
    }
    if (!paymentSettings || paymentSettings.paytmEnabled) {
      list.push({ id: 'Paytm', label: paymentSettings?.paytmDetails.label || 'Paytm', sub: 'Paytm UPI' });
    }
    if (!paymentSettings || paymentSettings.upiEnabled) {
      list.push({ id: 'UPI', label: 'Other UPI', sub: 'UPI ID / Intent' });
    }
    if (!paymentSettings || paymentSettings.walletEnabled) {
      list.push({ id: 'WALLET', label: 'NIMO Wallet', sub: `₹${user.walletBalance}` });
    }
    if (!paymentSettings || paymentSettings.codEnabled) {
      list.push({ id: 'COD', label: 'Cash on Del.', sub: 'Pay at Door' });
    }
    return list;
  }, [paymentSettings, user.walletBalance]);

  const [paymentMethod, setPaymentMethod] = useState<CheckoutMethod>(enabledMethods[0]?.id || 'QR');
  const [upiId, setUpiId] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.some((m) => m.id === paymentMethod)) {
      setPaymentMethod(enabledMethods[0].id);
    }
  }, [enabledMethods, paymentMethod]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const subtotal = buyNowItem ? buyNowItem.product.price * buyNowItem.quantity : cartSubtotal;

  const membershipDiscount = useMemo(() => {
    if (!activePlan || subtotal <= 0) return 0;
    if (subtotal < activePlan.minOrder) return 0;
    return Math.min(activePlan.maxDiscount, Math.round((subtotal * activePlan.discountPct) / 100));
  }, [activePlan, subtotal]);

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (subtotal < appliedCoupon.minOrder) return 0;
    if (appliedCoupon.discountType === 'flat') return appliedCoupon.discountValue;
    return Math.min(appliedCoupon.maxDiscount, Math.round((subtotal * appliedCoupon.discountValue) / 100));
  }, [appliedCoupon, subtotal]);

  const totalAmount = Math.max(0, subtotal - Math.min(subtotal, membershipDiscount + couponDiscount));

  const isOnlineMethod = ['QR', 'Google Pay', 'PhonePe', 'Paytm', 'UPI'].includes(paymentMethod);

  const activeMerchantUpi = useMemo(() => {
    if (!paymentSettings) return 'nimo.store@icici';
    if (paymentMethod === 'Google Pay') return paymentSettings.gpayDetails.upiId || paymentSettings.upiId;
    if (paymentMethod === 'PhonePe') return paymentSettings.phonepeDetails.upiId || paymentSettings.upiId;
    if (paymentMethod === 'Paytm') return paymentSettings.paytmDetails.upiId || paymentSettings.upiId;
    return paymentSettings.upiId;
  }, [paymentSettings, paymentMethod]);

  const activeAppNote = useMemo(() => {
    if (!paymentSettings) return '';
    if (paymentMethod === 'Google Pay') return paymentSettings.gpayDetails.note;
    if (paymentMethod === 'PhonePe') return paymentSettings.phonepeDetails.note;
    if (paymentMethod === 'Paytm') return paymentSettings.paytmDetails.note;
    return '';
  }, [paymentSettings, paymentMethod]);

  const upiDeepLink = `upi://pay?pa=${encodeURIComponent(activeMerchantUpi)}&pn=${encodeURIComponent(
    paymentSettings?.merchantName || 'NIMO Shopping'
  )}&am=${totalAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('NIMO Order Payment')}`;

  const handleApplyCoupon = (overrideCode?: string) => {
    setError('');
    const code = (overrideCode ?? couponCode).trim().toUpperCase();
    if (overrideCode) setCouponCode(code);
    const match = offers.find((o) => o.code === code && o.isActive);
    if (!match) {
      setError('Invalid or inactive coupon code.');
      setAppliedCoupon(null);
      return;
    }
    if (match.memberOnly) {
      if (!activePlan) {
        setError(`Coupon ${match.code} is exclusive for active Membership Card holders.`);
        setAppliedCoupon(null);
        return;
      }
      if (match.requiredPlanId && match.requiredPlanId !== activePlan.id) {
        setError(`Coupon ${match.code} requires a specific membership tier.`);
        setAppliedCoupon(null);
        return;
      }
    }
    if (subtotal < match.minOrder) {
      setError(`Coupon ${match.code} requires minimum order of ${formatINR(match.minOrder)}.`);
      setAppliedCoupon(null);
      return;
    }
    setAppliedCoupon(match);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ id: number }>('/api/addresses', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phone,
          line1,
          city,
          state: stateName,
          pincode,
          label: 'Home',
          isDefault: true,
        }),
      });
      setSelectedAddressId(res.id);
      setAddingAddress(false);
      onAddressAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save address.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUpi = () => {
    navigator.clipboard?.writeText(activeMerchantUpi).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handlePlaceOrder = async (deferPayment = false) => {
    if (!selectedAddressId) {
      setError('Please select or save a delivery address first.');
      return;
    }
    const minLen = paymentSettings?.minUtrLength ?? 8;
    const reqUtr = paymentSettings?.requireUtr ?? true;
    if (isOnlineMethod && !deferPayment && reqUtr && utrNumber.trim().length < minLen) {
      setError(`Please enter your ${minLen}+ character UPI Transaction ID / UTR number after paying.`);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ order: Order }>('/api/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddressId,
          couponCode: appliedCoupon?.code || undefined,
          paymentMethod,
          upiApp: isOnlineMethod ? paymentMethod : undefined,
          upiId: isOnlineMethod ? upiId.trim() : undefined,
          utrNumber: isOnlineMethod && !deferPayment ? utrNumber.trim() : undefined,
          deferPayment,
          buyNowItem: buyNowItem
            ? {
                productId: buyNowItem.product.id,
                quantity: buyNowItem.quantity,
                selectedColor: buyNowItem.selectedColor,
                selectedSize: buyNowItem.selectedSize,
              }
            : undefined,
        }),
      });
      onOrderSuccess(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center">
      <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-5 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Checkout &amp; Payment</h2>
            <p className="text-xs text-slate-500">
              {buyNowItem ? `${buyNowItem.product.title} × ${buyNowItem.quantity}` : 'Selected Cart Items'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 flex items-start gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Step 1: Delivery Address */}
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#0B53EB]" />
              Delivery Address
            </span>
            {addresses.length > 0 && (
              <button
                type="button"
                onClick={() => setAddingAddress((v) => !v)}
                className="text-xs font-bold text-[#0B53EB] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {addingAddress ? 'Choose Saved' : 'Add New'}
              </button>
            )}
          </div>

          {addingAddress ? (
            <form onSubmit={handleSaveAddress} className="space-y-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit Mobile"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                />
              </div>
              <input
                type="text"
                required
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                placeholder="House No., Street, Landmark"
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="State"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="Pincode"
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-9 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer"
              >
                Save &amp; Use This Address
              </button>
            </form>
          ) : (
            <div className="space-y-2">
              {addresses.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAddressId(a.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    selectedAddressId === a.id ? 'border-[#0B53EB] bg-blue-50/50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      {a.fullName} · {a.label}
                    </span>
                    {selectedAddressId === a.id && <CheckCircle2 className="w-4 h-4 text-[#0B53EB]" />}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {a.line1}, {a.city}, {a.state} - {a.pincode}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Step 2: Coupon Code */}
        <div className="mt-4">
          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-1.5">
            <Tag className="w-4 h-4 text-[#16A34A]" />
            Apply Offer / Member Coupon
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Enter coupon (e.g. NIMO50 or GOLD150)"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs uppercase font-semibold"
            />
            <button
              type="button"
              onClick={() => handleApplyCoupon()}
              className="px-4 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
            >
              Apply
            </button>
          </div>
          {offers.length > 0 && (
            <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar">
              {offers.slice(0, 4).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => handleApplyCoupon(o.code)}
                  className="px-2.5 py-1 rounded-lg border border-dashed border-[#0B53EB]/40 bg-blue-50/40 text-[10px] font-bold text-[#0B53EB] whitespace-nowrap flex items-center gap-1 cursor-pointer"
                >
                  {o.memberOnly && <Crown className="w-3 h-3 text-[#D97706]" />}
                  {o.code}
                </button>
              ))}
            </div>
          )}
          {appliedCoupon && (
            <div className="mt-1.5 text-xs font-semibold text-[#16A34A]">
              Applied {appliedCoupon.code}: saving {formatINR(couponDiscount)}!
            </div>
          )}
        </div>

        {/* Step 3: Admin-Controlled Payment Methods */}
        <div className="mt-4">
          <div className="text-xs font-bold text-slate-800 mb-2">Select Payment Method</div>
          <div className="grid grid-cols-3 gap-2">
            {enabledMethods.map((m) => {
              const active = paymentMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`p-2 rounded-xl border text-center cursor-pointer transition-colors ${
                    active ? 'border-[#0B53EB] bg-blue-50 text-[#0B53EB]' : 'border-slate-200 text-slate-700'
                  }`}
                >
                  {m.id === 'QR' && <QrCode className="w-4 h-4 mx-auto mb-0.5" />}
                  {m.id === 'WALLET' && <Wallet className="w-4 h-4 mx-auto mb-0.5" />}
                  {m.id === 'COD' && <ShieldCheck className="w-4 h-4 mx-auto mb-0.5" />}
                  {['Google Pay', 'PhonePe', 'Paytm', 'UPI'].includes(m.id) && (
                    <Smartphone className="w-4 h-4 mx-auto mb-0.5" />
                  )}
                  <div className="text-[11px] font-extrabold leading-tight">{m.label}</div>
                  <div className="text-[10px] text-slate-500 truncate">{m.sub}</div>
                </button>
              );
            })}
          </div>

          {isOnlineMethod && (
            <div className="mt-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-3 space-y-2.5">
              {/* Admin QR Code Display */}
              {(!paymentSettings || paymentSettings.qrEnabled) && (
                <div className="bg-white rounded-xl p-3 flex flex-col items-center border border-slate-200">
                  {paymentSettings?.qrCodeImage ? (
                    <img
                      src={paymentSettings.qrCodeImage}
                      alt="Official NIMO UPI QR Code"
                      className="w-36 h-36 object-contain rounded-lg"
                    />
                  ) : (
                    <div className="w-32 h-32 bg-slate-100 rounded-lg flex items-center justify-center text-xs text-slate-500">
                      Loading QR...
                    </div>
                  )}
                  <div className="text-xs font-extrabold text-slate-900 mt-1.5">
                    Pay {formatINR(totalAmount)} to {paymentSettings?.merchantName || 'NIMO Store'}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[11px] font-mono font-bold text-[#0B53EB] bg-blue-50 px-2 py-0.5 rounded">
                      {activeMerchantUpi}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className="text-[10px] font-bold text-slate-600 hover:text-[#0B53EB] flex items-center gap-0.5 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  {activeAppNote && <p className="text-[11px] text-slate-600 mt-1 text-center">{activeAppNote}</p>}
                </div>
              )}

              {/* Payment Instructions from Admin */}
              {paymentSettings?.instructions && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900 font-medium">
                  {paymentSettings.instructions}
                </div>
              )}

              <div className="flex items-center justify-between">
                <a
                  href={upiDeepLink}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B53EB] underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open {paymentMethod === 'QR' ? 'UPI App' : paymentMethod} to Pay {formatINR(totalAmount)}
                </a>
              </div>

              {/* Customer UPI ID (optional) & Mandatory UTR / Transaction ID */}
              <div className="space-y-2 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    UPI Transaction ID / UTR Number *
                  </label>
                  <input
                    type="text"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                    placeholder={`Enter ${paymentSettings?.minUtrLength ?? 8}+ char UTR (e.g. 412398765432)`}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono uppercase"
                  />
                </div>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="Your UPI ID (optional, e.g. name@oksbi)"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                />
              </div>

              <p className="text-[10px] text-slate-600 leading-relaxed">
                Note: Your order will be placed as <strong>Payment Verification</strong> and becomes{' '}
                <strong>Confirmed</strong> only after payment verification.
              </p>
            </div>
          )}
        </div>

        {/* Final Bill Summary */}
        <div className="mt-4 pt-3 border-t border-slate-200 space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="tabular-nums font-semibold">{formatINR(subtotal)}</span>
          </div>
          {membershipDiscount > 0 && activePlan && (
            <div className="flex justify-between text-[#16A34A] font-semibold">
              <span>
                {activePlan.name} ({activePlan.discountPct}% Off)
              </span>
              <span className="tabular-nums">-{formatINR(membershipDiscount)}</span>
            </div>
          )}
          {activePlan && membershipDiscount === 0 && activePlan.minOrder > subtotal && (
            <div className="text-[11px] text-amber-700">
              Add {formatINR(activePlan.minOrder - subtotal)} more to unlock {activePlan.name} {activePlan.discountPct}% discount.
            </div>
          )}
          {couponDiscount > 0 && (
            <div className="flex justify-between text-[#16A34A] font-semibold">
              <span>Coupon ({appliedCoupon?.code})</span>
              <span className="tabular-nums">-{formatINR(couponDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-extrabold text-slate-900 pt-1">
            <span>Payable Total</span>
            <span className="tabular-nums">{formatINR(totalAmount)}</span>
          </div>
        </div>

        <button
          type="button"
          disabled={busy || addingAddress}
          onClick={() => handlePlaceOrder(false)}
          className="mt-4 w-full h-12 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-extrabold text-sm shadow-xs disabled:opacity-50 cursor-pointer"
        >
          {busy
            ? 'Submitting...'
            : isOnlineMethod
              ? `Submit Payment Confirmation · ${formatINR(totalAmount)}`
              : `Confirm Order · ${formatINR(totalAmount)}`}
        </button>

        {isOnlineMethod && (
          <button
            type="button"
            disabled={busy || addingAddress}
            onClick={() => handlePlaceOrder(true)}
            className="mt-2 w-full h-9 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
          >
            Place Order as Payment Pending (Submit UTR Later)
          </button>
        )}
      </div>
    </div>
  );
}
