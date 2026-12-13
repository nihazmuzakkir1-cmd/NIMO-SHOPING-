import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Edit3,
  Heart,
  Lock,
  LogOut,
  MapPin,
  Plus,
  ReceiptText,
  Settings,
  Smartphone,
  Ticket,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatDateShort, formatINR } from '../lib/api';
import {
  Address,
  MembershipPlan,
  MembershipPurchase,
  Offer,
  PaymentSettings,
  Product,
  User,
} from '../types';
import { NimoBagIcon } from './NimoBrand';

interface ProfileScreenProps {
  user: User | null;
  addresses: Address[];
  wishlistProducts: Product[];
  offers: Offer[];
  membershipPlans: MembershipPlan[];
  activePlan: MembershipPlan | null;
  pendingPurchase: MembershipPurchase | null;
  paymentSettings: PaymentSettings | null;
  onBack: () => void;
  onOpenOrders: () => void;
  onOpenProduct: (product: Product) => void;
  onToggleWishlist: (productId: number) => void;
  onOpenLogin: () => void;
  onUserUpdated: (user: User) => void;
  onMembershipChanged: () => void;
  onAddressesChanged: () => void;
  onLogout: () => void;
  onOpenInstallApp?: () => void;
}

type ProfileModal = null | 'membership' | 'wallet' | 'likes' | 'coupons' | 'addresses' | 'settings';

export function ProfileScreen({
  user,
  addresses,
  wishlistProducts,
  offers,
  membershipPlans,
  activePlan,
  pendingPurchase,
  paymentSettings,
  onBack,
  onOpenOrders,
  onOpenProduct,
  onToggleWishlist,
  onOpenLogin,
  onUserUpdated,
  onMembershipChanged,
  onAddressesChanged,
  onLogout,
  onOpenInstallApp,
}: ProfileScreenProps) {
  const [modal, setModal] = useState<ProfileModal>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Membership purchase UTR state
  const [selectedPlanToBuy, setSelectedPlanToBuy] = useState<MembershipPlan | null>(null);
  const [memPayMethod, setMemPayMethod] = useState<'UPI' | 'WALLET'>('UPI');
  const [memUtr, setMemUtr] = useState('');

  // Wallet top-up
  const [topupAmount, setTopupAmount] = useState(500);

  // Address form
  const [addrName, setAddrName] = useState(user?.name || '');
  const [addrPhone, setAddrPhone] = useState(user?.phone || '');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPin, setAddrPin] = useState('');
  const [addrLabel, setAddrLabel] = useState('Home');

  // Settings form
  const [editName, setEditName] = useState(user?.name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');

  // Membership card holder name edit
  const [editingCardName, setEditingCardName] = useState(false);
  const [cardNameInput, setCardNameInput] = useState(user?.membershipCardName || user?.name || '');

  const openModal = (m: ProfileModal) => {
    setMsg('');
    setErrMsg('');
    setSelectedPlanToBuy(null);
    setMemUtr('');
    setEditingCardName(false);
    if (user) {
      setEditName(user.name);
      setEditPhone(user.phone);
      setAddrName(user.name);
      setAddrPhone(user.phone);
      setCardNameInput(user.membershipCardName || user.name);
    }
    setModal(m);
  };

  const handleSaveCardName = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg('');
    setMsg('');
    try {
      const res = await apiFetch<{ user: User }>('/api/membership/card-name', {
        method: 'PATCH',
        body: JSON.stringify({ cardName: cardNameInput }),
      });
      onUserUpdated(res.user);
      setEditingCardName(false);
      setMsg('Membership card holder name updated!');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update card name.');
    } finally {
      setBusy(false);
    }
  };

  const handleWalletTopup = async () => {
    setBusy(true);
    setErrMsg('');
    try {
      const res = await apiFetch<{ user: User }>('/api/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({ amount: topupAmount }),
      });
      onUserUpdated(res.user);
      setMsg(`Added ${formatINR(topupAmount)} to your NIMO Wallet!`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Top-up failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBuyMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlanToBuy) return;
    setBusy(true);
    setErrMsg('');
    setMsg('');
    try {
      const res = await apiFetch<{ user: User; verified?: boolean; message?: string }>('/api/membership/upgrade', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlanToBuy.id,
          paymentMethod: memPayMethod,
          upiApp: memPayMethod === 'UPI' ? 'UPI / QR' : undefined,
          utrNumber: memPayMethod === 'UPI' ? memUtr.trim() : undefined,
        }),
      });
      onUserUpdated(res.user);
      onMembershipChanged();
      setSelectedPlanToBuy(null);
      setMemUtr('');
      setMsg(
        res.verified
          ? `${selectedPlanToBuy.name} activated!`
          : res.message || 'Payment submitted for verification. Card activates once verified.'
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Membership purchase failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg('');
    try {
      await apiFetch('/api/addresses', {
        method: 'POST',
        body: JSON.stringify({
          fullName: addrName,
          phone: addrPhone,
          line1: addrLine1,
          city: addrCity,
          state: addrState,
          pincode: addrPin,
          label: addrLabel,
          isDefault: true,
        }),
      });
      setAddrLine1('');
      setAddrCity('');
      setAddrState('');
      setAddrPin('');
      onAddressesChanged();
      setMsg('Delivery address saved!');
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to save address.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAddress = async (id: number) => {
    await apiFetch(`/api/addresses/${id}`, { method: 'DELETE' });
    onAddressesChanged();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg('');
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: editName, phone: editPhone }),
      });
      onUserUpdated(res.user);
      setMsg('Profile updated!');
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const tierLabel = activePlan ? activePlan.badgeLabel : 'NIMO Member';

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
          <h1 className="text-lg font-bold tracking-tight">My Profile</h1>
        </div>
        <button
          type="button"
          onClick={() => (user ? openModal('settings') : onOpenLogin())}
          className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
          aria-label="Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      {!user ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center py-12">
          <div className="w-20 h-20 rounded-full bg-[#0B53EB] flex items-center justify-center shadow-md mb-4">
            <NimoBagIcon className="w-12 h-10" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Sign in to NIMO</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            Access your orders, NIMO Wallet, Membership Card, saved addresses, and liked products.
          </p>
          <button
            type="button"
            onClick={onOpenLogin}
            className="mt-5 w-full max-w-[260px] h-12 rounded-xl bg-[#0B53EB] hover:bg-[#0945C6] text-white font-bold text-sm shadow-sm cursor-pointer"
          >
            Login / Create Account
          </button>
        </div>
      ) : (
        <div className="flex-1 pb-4">
          {/* User Identity Header matching reference */}
          <div className="bg-white px-4 pt-4 pb-3 flex items-center gap-3.5">
            <div className="w-16 h-16 rounded-full bg-[#0B53EB] flex items-center justify-center shrink-0 shadow-sm">
              <NimoBagIcon className="w-10 h-9" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-extrabold text-slate-900 truncate">{user.name}</h2>
              <div className="text-xs text-slate-500 truncate">{user.email}</div>
              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FDE68A] text-[#92400E] text-[11px] font-bold">
                <Crown className="w-3 h-3 fill-[#D97706] text-[#D97706]" />
                <span>{tierLabel}</span>
              </div>
            </div>
          </div>

          {/* Dark Membership Card Banner matching reference */}
          <div className="bg-white px-4 pb-4 border-b border-slate-100">
            <div
              className="rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 shadow-sm"
              style={{
                backgroundColor: activePlan?.cardBgColor || '#18181B',
                color: activePlan?.cardTextColor || '#FFFFFF',
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#FFD600]/15 flex items-center justify-center shrink-0">
                  <Crown
                    className="w-5 h-5"
                    style={{
                      color: activePlan?.cardAccentColor || '#FFD600',
                      fill: activePlan?.cardAccentColor || '#FFD600',
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold">{activePlan ? activePlan.name : 'Membership Card'}</div>
                  <div className="text-xs opacity-80 truncate">
                    {activePlan
                      ? `Active · ${activePlan.discountPct}% Discount Unlocked`
                      : pendingPurchase
                        ? `${pendingPurchase.planName} · ${pendingPurchase.paymentStatus}`
                        : membershipPlans[0]
                          ? membershipPlans[membershipPlans.length - 1].tagline
                          : 'Get Exclusive Discounts'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openModal('membership')}
                className="px-3.5 py-2 rounded-lg font-extrabold text-xs shrink-0 cursor-pointer text-slate-900"
                style={{ backgroundColor: activePlan?.cardAccentColor || '#FFD600' }}
              >
                View Card
              </button>
            </div>
          </div>

          {/* 6 Menu List Rows matching reference */}
          <div className="bg-white mt-2 divide-y divide-slate-100 border-y border-slate-100">
            <button
              type="button"
              onClick={onOpenOrders}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <ReceiptText className="w-5 h-5 text-[#0B53EB]" />
                <span className="text-sm font-semibold text-slate-900">My Orders</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => openModal('wallet')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <Wallet className="w-5 h-5 text-[#0B53EB]" />
                <span className="text-sm font-semibold text-slate-900">My Wallet</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-slate-700 tabular-nums">
                  {formatINR(user.walletBalance)}
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal('likes')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <Heart className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B]" />
                <span className="text-sm font-semibold text-slate-900">My Likes</span>
              </div>
              <div className="flex items-center gap-1.5">
                {wishlistProducts.length > 0 && (
                  <span className="text-xs font-bold text-slate-500">{wishlistProducts.length}</span>
                )}
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal('coupons')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <Ticket className="w-5 h-5 text-[#EAB308]" />
                <span className="text-sm font-semibold text-slate-900">My Coupons</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => openModal('addresses')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <MapPin className="w-5 h-5 text-[#0B53EB]" />
                <span className="text-sm font-semibold text-slate-900">Delivery Address</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => openModal('settings')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <Settings className="w-5 h-5 text-slate-600" />
                <span className="text-sm font-semibold text-slate-900">Settings</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
      )}

      {/* Profile Action Modals */}
      {modal && user && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-5 max-h-[88dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {modal === 'membership' && 'NIMO Membership Card'}
                {modal === 'wallet' && 'My NIMO Wallet'}
                {modal === 'likes' && 'My Likes (Wishlist)'}
                {modal === 'coupons' && 'My Coupons & Offers'}
                {modal === 'addresses' && 'Delivery Addresses'}
                {modal === 'settings' && 'Account Settings'}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {msg && (
              <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700">
                {msg}
              </div>
            )}
            {errMsg && (
              <div className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                {errMsg}
              </div>
            )}

            {modal === 'membership' && (
              <div className="mt-4 space-y-4">
                {/* Active Card Preview using Admin-controlled colors & details */}
                <div
                  className="rounded-2xl p-5 shadow-lg"
                  style={{
                    backgroundColor: activePlan?.cardBgColor || '#18181B',
                    color: activePlan?.cardTextColor || '#FFFFFF',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-brand italic font-black text-xl"
                      style={{ color: activePlan?.cardAccentColor || '#FFD600' }}
                    >
                      NIMO
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-slate-900 text-[11px] font-extrabold"
                      style={{ backgroundColor: activePlan?.cardAccentColor || '#FFD600' }}
                    >
                      {tierLabel}
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="text-[10px] uppercase tracking-wider opacity-70">Card Holder Name</div>
                    {editingCardName ? (
                      <form onSubmit={handleSaveCardName} className="mt-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={40}
                          value={cardNameInput}
                          onChange={(e) => setCardNameInput(e.target.value)}
                          placeholder="Name on card"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-2.5 py-1.5 rounded-lg bg-[#FFD600] text-slate-900 text-[11px] font-extrabold cursor-pointer"
                        >
                          {busy ? '...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCardName(false);
                            setCardNameInput(user.membershipCardName || user.name);
                          }}
                          className="px-2 py-1.5 rounded-lg bg-white/15 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <div className="text-base font-extrabold truncate">
                          {user.membershipCardName || user.name}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCardNameInput(user.membershipCardName || user.name);
                            setEditingCardName(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit Name
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="text-xs opacity-75 font-mono mt-1">
                    CARD ID: NIMO-{String(user.id).padStart(6, '0')}
                  </div>

                  {/* Automatic Issue & Validity Dates */}
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-black/20 p-2.5 text-[11px]">
                    <div>
                      <div className="text-[10px] opacity-70 uppercase">Issued On (Auto)</div>
                      <div className="font-bold mt-0.5 flex items-center gap-1">
                        <Calendar className="w-3 h-3 shrink-0" />
                        {activePlan && user.membershipIssuedAt
                          ? formatDateShort(user.membershipIssuedAt)
                          : 'Auto on Activation'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] opacity-70 uppercase">Valid Until (Auto)</div>
                      <div className="font-bold mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        {activePlan && user.membershipExpiresAt
                          ? formatDateShort(user.membershipExpiresAt)
                          : 'Auto Validity'}
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 text-[10px] opacity-70">
                    Issue &amp; validity dates are generated automatically and cannot be edited.
                  </div>

                  <div className="mt-3 pt-3 border-t border-white/15 text-xs opacity-90">
                    {activePlan ? (
                      <div className="space-y-1">
                        <div className="font-bold">
                          {activePlan.discountPct}% Extra Discount (Up to {formatINR(activePlan.maxDiscount)}/order
                          {activePlan.minOrder > 0 ? ` · Min order ${formatINR(activePlan.minOrder)}` : ''})
                        </div>
                        {activePlan.benefits.map((b, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 text-[11px] opacity-85">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{b}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      'Choose a NIMO Membership Card below to unlock member discounts and exclusive coupons!'
                    )}
                  </div>
                </div>

                {/* Pending Verification Status Banner */}
                {pendingPurchase && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-slate-800">
                    <div className="font-extrabold text-[#0B53EB] flex items-center gap-1.5">
                      <Clock className="w-4 h-4" />
                      {pendingPurchase.planName} · {pendingPurchase.paymentStatus}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Amount: {formatINR(pendingPurchase.amount)} · UTR: {pendingPurchase.utrNumber || 'N/A'}. Your card
                      activates once Admin verifies your payment.
                    </p>
                  </div>
                )}

                {/* Purchase Plan Form (UPI/QR + UTR or Wallet) */}
                {selectedPlanToBuy ? (
                  <form
                    onSubmit={handleBuyMembership}
                    className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          Activate {selectedPlanToBuy.name}
                        </div>
                        <div className="text-xs text-slate-600">
                          {formatINR(selectedPlanToBuy.price)} · Valid {selectedPlanToBuy.validityDays} days
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedPlanToBuy(null)}
                        className="text-xs font-bold text-slate-500 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMemPayMethod('UPI')}
                        className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          memPayMethod === 'UPI' ? 'border-[#0B53EB] bg-[#0B53EB] text-white' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Pay via UPI / QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setMemPayMethod('WALLET')}
                        className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          memPayMethod === 'WALLET' ? 'border-[#0B53EB] bg-[#0B53EB] text-white' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Wallet ({formatINR(user.walletBalance)})
                      </button>
                    </div>

                    {memPayMethod === 'UPI' && (
                      <div className="space-y-2.5 bg-white rounded-xl p-3 border border-slate-200">
                        {paymentSettings?.qrCodeImage && (
                          <img
                            src={paymentSettings.qrCodeImage}
                            alt="NIMO UPI QR"
                            className="w-32 h-32 mx-auto object-contain"
                          />
                        )}
                        <div className="text-center text-[11px] font-mono font-bold text-[#0B53EB]">
                          UPI ID: {paymentSettings?.upiId || 'nimo.store@icici'}
                        </div>
                        <input
                          type="text"
                          required
                          value={memUtr}
                          onChange={(e) => setMemUtr(e.target.value.toUpperCase())}
                          placeholder={`Enter ${paymentSettings?.minUtrLength ?? 8}+ char UTR / Transaction ID`}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono uppercase"
                        />
                        <p className="text-[10px] text-slate-500">
                          Membership activates after Admin verifies your UTR payment.
                        </p>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-10 rounded-xl bg-[#FFD600] text-slate-900 font-extrabold text-xs cursor-pointer"
                    >
                      {busy
                        ? 'Submitting...'
                        : memPayMethod === 'WALLET'
                          ? `Pay ${formatINR(selectedPlanToBuy.price)} from Wallet`
                          : `Submit UTR for Verification (${formatINR(selectedPlanToBuy.price)})`}
                    </button>
                  </form>
                ) : (
                  /* Available Admin-Controlled Membership Cards */
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-700">Available Membership Plans</div>
                    {membershipPlans.map((plan) => {
                      const isCurrent = activePlan?.id === plan.id;
                      return (
                        <div
                          key={plan.id}
                          className="rounded-xl border border-slate-200 p-3.5 space-y-2 bg-white"
                          style={{ borderLeftWidth: 4, borderLeftColor: plan.cardAccentColor }}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <span className="text-sm font-extrabold text-slate-900">{plan.name}</span>
                              <span className="ml-2 text-[11px] font-bold text-[#0B53EB]">
                                {plan.discountPct}% OFF
                              </span>
                            </div>
                            <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                              {formatINR(plan.price)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {plan.tagline} · Valid {plan.validityDays} days
                            {plan.minOrder > 0 ? ` · Min purchase ${formatINR(plan.minOrder)}` : ''}
                          </div>
                          <ul className="space-y-0.5 text-[11px] text-slate-500">
                            {plan.benefits.map((b, i) => (
                              <li key={i}>• {b}</li>
                            ))}
                          </ul>
                          {!isCurrent ? (
                            <button
                              type="button"
                              onClick={() => setSelectedPlanToBuy(plan)}
                              className="w-full h-9 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-extrabold text-xs cursor-pointer"
                            >
                              Get {plan.name} ({formatINR(plan.price)})
                            </button>
                          ) : (
                            <div className="text-center text-xs font-bold text-emerald-700 py-1 bg-emerald-50 rounded-lg">
                              Currently Active Plan
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {modal === 'wallet' && (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl bg-[#0B53EB] p-5 text-white">
                  <div className="text-xs text-white/80">Available Wallet Balance</div>
                  <div className="text-3xl font-extrabold mt-1 tabular-nums">{formatINR(user.walletBalance)}</div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">Quick Top-up via UPI</label>
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    {[200, 500, 1000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTopupAmount(amt)}
                        className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                          topupAmount === amt
                            ? 'border-[#0B53EB] bg-blue-50 text-[#0B53EB]'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        +{formatINR(amt)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleWalletTopup}
                    className="w-full h-11 rounded-xl bg-[#FFD600] text-slate-900 font-bold text-sm cursor-pointer"
                  >
                    {busy ? 'Processing...' : `Add ${formatINR(topupAmount)} to Wallet`}
                  </button>
                </div>
              </div>
            )}

            {modal === 'likes' && (
              <div className="mt-3 space-y-2.5">
                {wishlistProducts.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No liked products yet.</p>
                ) : (
                  wishlistProducts.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-100">
                      <img
                        src={p.images[0]}
                        alt={p.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg object-cover bg-slate-50 cursor-pointer"
                        onClick={() => {
                          setModal(null);
                          onOpenProduct(p);
                        }}
                      />
                      <div
                        className="flex-1 min-w-0 cursor-pointer"
                        onClick={() => {
                          setModal(null);
                          onOpenProduct(p);
                        }}
                      >
                        <div className="text-xs font-bold text-slate-900 truncate">{p.title}</div>
                        <div className="text-xs font-extrabold text-[#0B53EB] mt-0.5 tabular-nums">
                          {formatINR(p.price)}{' '}
                          <span className="text-slate-400 line-through font-normal">{formatINR(p.mrp)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(p.id)}
                        className="p-2 text-red-500 cursor-pointer"
                        aria-label="Remove like"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {modal === 'coupons' && (
              <div className="mt-3 space-y-2.5">
                {offers.map((o) => {
                  const locked = Boolean(o.memberOnly && !activePlan);
                  return (
                    <div
                      key={o.id}
                      className={`rounded-xl border border-dashed p-3.5 ${
                        o.memberOnly ? 'border-amber-400 bg-amber-50/50' : 'border-[#0B53EB]/40 bg-blue-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-extrabold text-xs bg-[#0B53EB] text-white px-2.5 py-0.5 rounded">
                            {o.code}
                          </span>
                          {o.memberOnly && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-extrabold">
                              {locked ? <Lock className="w-3 h-3" /> : <Crown className="w-3 h-3" />}
                              Member Only
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">Min ₹{o.minOrder}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-1.5">{o.title}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{o.description}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {modal === 'addresses' && (
              <div className="mt-3 space-y-4">
                {addresses.map((a) => (
                  <div key={a.id} className="rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">
                        {a.fullName} · <span className="text-[#0B53EB]">{a.label}</span>
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        {a.line1}, {a.city}, {a.state} - {a.pincode}
                      </div>
                      <div className="text-slate-500 mt-0.5">Phone: {a.phone}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(a.id)}
                      className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                      aria-label="Delete address"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                <form onSubmit={handleAddAddress} className="space-y-2.5 pt-3 border-t border-slate-100">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5 text-[#0B53EB]" />
                    Add New Delivery Address
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={addrName}
                      onChange={(e) => setAddrName(e.target.value)}
                      placeholder="Full Name"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <input
                      type="tel"
                      required
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      placeholder="Mobile (10 digits)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={addrLine1}
                    onChange={(e) => setAddrLine1(e.target.value)}
                    placeholder="House / Street / Area"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      placeholder="City"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={addrState}
                      onChange={(e) => setAddrState(e.target.value)}
                      placeholder="State"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={addrPin}
                      onChange={(e) => setAddrPin(e.target.value)}
                      placeholder="Pincode"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    {['Home', 'Work', 'Other'].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setAddrLabel(lbl)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                          addrLabel === lbl
                            ? 'bg-[#0B53EB] text-white border-[#0B53EB]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-10 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer"
                  >
                    Save Delivery Address
                  </button>
                </form>
              </div>
            )}

            {modal === 'settings' && (
              <div className="mt-4 space-y-4">
                <form onSubmit={handleSaveProfile} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                    <input
                      type="tel"
                      required
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-xl bg-[#0B53EB] text-white font-bold text-sm cursor-pointer"
                  >
                    Save Changes
                  </button>
                </form>

                {onOpenInstallApp && (
                  <button
                    type="button"
                    onClick={() => {
                      setModal(null);
                      onOpenInstallApp();
                    }}
                    className="w-full h-11 rounded-xl border border-blue-200 bg-blue-50 text-[#0B53EB] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    Install Android App / APK Guide
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setModal(null);
                    onLogout();
                  }}
                  className="w-full h-11 rounded-xl border border-red-200 bg-red-50 text-red-700 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
