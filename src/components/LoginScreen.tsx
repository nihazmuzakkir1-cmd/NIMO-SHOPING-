import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, Phone, RefreshCw, ShieldCheck, Smartphone, Truck, User as UserIcon, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { User } from '../types';
import { CitySkylineSvg, NimoBagIcon, NimoWordmark } from './NimoBrand';

type AuthModalMode = null | 'customer-login' | 'customer-register' | 'admin-login' | 'delivery-login';

interface SetupStatus {
  adminEnvConfigured: boolean;
  adminClaimed: boolean;
  deliveryEnvConfigured: boolean;
  deliveryClaimed: boolean;
}

interface LoginScreenProps {
  onSuccess: (user: User) => void;
  onBack?: () => void;
  initialMode?: AuthModalMode;
  onOpenInstallApp?: () => void;
}

export function LoginScreen({ onSuccess, onBack, initialMode = null, onOpenInstallApp }: LoginScreenProps) {
  const [modalMode, setModalMode] = useState<AuthModalMode>(initialMode);
  const [setupStatus, setSetupStatus] = useState<SetupStatus>({
    adminEnvConfigured: false,
    adminClaimed: true,
    deliveryEnvConfigured: false,
    deliveryClaimed: true,
  });
  const [setupLoaded, setSetupLoaded] = useState(false);
  const [setupLoading, setSetupLoading] = useState(false);
  const [connectionError, setConnectionError] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadSetupStatus = useCallback(async () => {
    setSetupLoading(true);
    setConnectionError('');
    try {
      const res = await apiFetch<SetupStatus>('/api/auth/setup-status');
      setSetupStatus(res);
      setSetupLoaded(true);
    } catch (err) {
      setSetupLoaded(false);
      setConnectionError(err instanceof Error ? err.message : 'Unable to reach NIMO backend server.');
    } finally {
      setSetupLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSetupStatus();
  }, [loadSetupStatus]);

  const resetForm = (nextMode: AuthModalMode) => {
    setError('');
    setPassword('');
    setPasscode('');
    setShowPass(false);
    setModalMode(nextMode);
    if (nextMode && !setupLoaded && !setupLoading) {
      loadSetupStatus();
    }
  };

  const handleCustomerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCustomerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone, password }),
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const isFirstRunClaim = !setupStatus.adminEnvConfigured && !setupStatus.adminClaimed;
      const endpoint = isFirstRunClaim ? '/api/auth/admin-setup' : '/api/auth/admin-login';
      const payload = isFirstRunClaim
        ? { name: name || 'NIMO Admin', email, phone: phone || '9999999999', password }
        : { identifier, password };
      const res = await apiFetch<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeliverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const isFirstRunSetup = !setupStatus.deliveryClaimed;
      const endpoint = isFirstRunSetup ? '/api/auth/delivery-setup' : '/api/auth/delivery-login';
      const payload = isFirstRunSetup
        ? { name, email, phone, password, passcode }
        : { identifier, password };
      const res = await apiFetch<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delivery login failed.');
    } finally {
      setLoading(false);
    }
  };

  const isAdminFirstRun = !setupStatus.adminEnvConfigured && !setupStatus.adminClaimed;
  const isDeliveryFirstRun = !setupStatus.deliveryClaimed;

  return (
    <div className="relative min-h-dvh w-full bg-gradient-to-b from-[#0E57F5] via-[#0B53EB] to-[#0744C8] flex flex-col justify-between overflow-hidden">
      {/* Top Back Action if browsing */}
      <div className="px-4 pt-4 flex items-center justify-between relative z-10">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Back to store"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-10 h-10" />
        )}
        <span className="text-xs font-medium text-white/80">NIMO Portal</span>
      </div>

      {/* Brand Hero */}
      <div className="relative z-10 flex flex-col items-center px-6 pt-2 pb-4">
        <NimoBagIcon className="w-24 h-20 drop-shadow-md" />
        <NimoWordmark className="text-4xl mt-1 drop-shadow-xs" />
        <p className="text-white/95 italic text-sm font-medium mt-1">
          Shop Smart, Live Better
        </p>

        {/* Three Stacked Login Role Buttons matching reference */}
        <div className="w-full space-y-3.5 mt-7">
          <button
            type="button"
            onClick={() => resetForm('customer-login')}
            className="w-full rounded-full bg-gradient-to-r from-[#2D75FF] to-[#1A56DB] border border-white/30 px-5 py-3.5 flex items-center gap-4 text-left shadow-lg shadow-blue-950/25 active:scale-[0.99] transition-transform cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <UserIcon className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-white font-bold text-base leading-tight">Customer Login</div>
              <div className="text-white/85 text-xs mt-0.5">(Gmail / Mobile + Password)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => resetForm('admin-login')}
            className="w-full rounded-full bg-gradient-to-r from-[#22C55E] to-[#15803D] border border-white/30 px-5 py-3.5 flex items-center gap-4 text-left shadow-lg shadow-emerald-950/20 active:scale-[0.99] transition-transform cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-white font-bold text-base leading-tight">Admin Login</div>
              <div className="text-white/85 text-xs mt-0.5">(Only for Admin)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => resetForm('delivery-login')}
            className="w-full rounded-full bg-gradient-to-r from-[#9333EA] to-[#6D28D9] border border-white/30 px-5 py-3.5 flex items-center gap-4 text-left shadow-lg shadow-purple-950/20 active:scale-[0.99] transition-transform cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-white font-bold text-base leading-tight">Delivery Boy Login</div>
              <div className="text-white/85 text-xs mt-0.5">(For Delivery Partner)</div>
            </div>
          </button>
        </div>
      </div>

      {/* Bottom White Create Account Banner + Skyline */}
      <div className="relative mt-auto bg-white pt-5 pb-0 text-center rounded-t-[28px] shadow-[0_-8px_24px_rgba(0,0,0,0.12)]">
        <p className="text-sm font-medium text-slate-800 px-4">
          New User?{' '}
          <button
            type="button"
            onClick={() => resetForm('customer-register')}
            className="text-[#0B53EB] font-bold underline underline-offset-2 cursor-pointer"
          >
            Create Account
          </button>
        </p>
        {onOpenInstallApp && (
          <button
            type="button"
            onClick={onOpenInstallApp}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0B53EB] cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#0B53EB]" />
            <span>Install Android App / APK Guide</span>
          </button>
        )}
        <CitySkylineSvg className="w-full h-24 mt-2" />
      </div>

      {/* Auth Sheet Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-[440px] bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modalMode === 'customer-login' && 'Customer Login'}
                  {modalMode === 'customer-register' && 'Create NIMO Account'}
                  {modalMode === 'admin-login' && (isAdminFirstRun ? 'First-Run Admin Setup' : 'Private Admin Login')}
                  {modalMode === 'delivery-login' && (isDeliveryFirstRun ? 'Partner Onboarding' : 'Delivery Partner Login')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {modalMode === 'customer-login' && 'Sign in with your Gmail or 10-digit mobile number'}
                  {modalMode === 'customer-register' && 'Register once — stay signed in securely'}
                  {modalMode === 'admin-login' &&
                    (isAdminFirstRun
                      ? 'Set your private Admin email & password to claim store control'
                      : 'Authorized NIMO store administrators only')}
                  {modalMode === 'delivery-login' &&
                    (isDeliveryFirstRun
                      ? 'Register your first Delivery Partner account'
                      : 'Sign in to view and deliver assigned NIMO orders')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {connectionError && (
              <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 space-y-1.5">
                <div className="font-bold">Server Connection Issue</div>
                <p className="leading-relaxed">{connectionError}</p>
                <button
                  type="button"
                  onClick={loadSetupStatus}
                  disabled={setupLoading}
                  className="inline-flex items-center gap-1.5 font-bold text-[#0B53EB] underline cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${setupLoading ? 'animate-spin' : ''}`} />
                  {setupLoading ? 'Checking server...' : 'Retry Connection'}
                </button>
              </div>
            )}

            {error && (
              <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {modalMode === 'customer-login' && (
              <form onSubmit={handleCustomerLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gmail or Mobile Number</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="you@gmail.com or 9876543210"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B53EB]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B53EB]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#0B53EB] hover:bg-[#0945C6] text-white font-bold text-sm disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Sign In as Customer'}
                </button>
                <p className="text-center text-xs text-slate-600">
                  New to NIMO?{' '}
                  <button
                    type="button"
                    onClick={() => resetForm('customer-register')}
                    className="text-[#0B53EB] font-bold underline cursor-pointer"
                  >
                    Create Account
                  </button>
                </p>
              </form>
            )}

            {modalMode === 'customer-register' && (
              <form onSubmit={handleCustomerRegister} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nihaz Muzakkir"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B53EB]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gmail Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B53EB]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B53EB]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 6 chars)</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B53EB]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-3 text-slate-400 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-bold text-sm disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Creating Account...' : 'Create Customer Account'}
                </button>
                <p className="text-center text-xs text-slate-600">
                  Already registered?{' '}
                  <button
                    type="button"
                    onClick={() => resetForm('customer-login')}
                    className="text-[#0B53EB] font-bold underline cursor-pointer"
                  >
                    Customer Login
                  </button>
                </p>
              </form>
            )}

            {modalMode === 'admin-login' && (
              <form onSubmit={handleAdminSubmit} className="space-y-3">
                {isAdminFirstRun ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Name</label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Store Administrator"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Email</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@yourdomain.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Password (8+ chars)</label>
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Choose private admin password"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    {!setupStatus.adminEnvConfigured && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Email</label>
                        <input
                          type="text"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="admin@yourdomain.com"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {setupStatus.adminEnvConfigured ? 'Admin Passcode' : 'Admin Password'}
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter private admin credentials"
                          className="w-full px-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          className="absolute right-3 top-3 text-slate-400 cursor-pointer"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm disabled:opacity-60 cursor-pointer"
                >
                  {loading
                    ? 'Verifying...'
                    : isAdminFirstRun
                      ? 'Claim & Open Admin Dashboard'
                      : 'Sign In to Admin Portal'}
                </button>
              </form>
            )}

            {modalMode === 'delivery-login' && (
              <form onSubmit={handleDeliverySubmit} className="space-y-3">
                {isDeliveryFirstRun ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Partner Full Name</label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Delivery Partner Name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="partner@nimo.delivery"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Password (6+ chars)</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create partner password"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    {setupStatus.deliveryEnvConfigured && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Onboarding Passcode</label>
                        <input
                          type="password"
                          required
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="Delivery onboarding passcode"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Email or Mobile Number</label>
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Partner email or mobile"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-purple-600"
                      />
                    </div>
                  </>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm disabled:opacity-60 cursor-pointer"
                >
                  {loading
                    ? 'Signing in...'
                    : isDeliveryFirstRun
                      ? 'Create & Open Partner Dashboard'
                      : 'Sign In to Delivery Portal'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
