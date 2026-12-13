import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Calendar,
  CheckCircle2,
  CreditCard,
  Crown,
  Edit3,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatDateShort, formatINR } from '../lib/api';
import {
  AdminActivityLog,
  MembershipPlan,
  MembershipPurchase,
  Offer,
  Order,
  OrderStatus,
  OrderStatusCounts,
  PaymentSettings,
  PaymentStatus,
  Product,
  User,
} from '../types';

interface AdminOverview {
  totalRevenue: number;
  totalOrders: number;
  pendingOrders: number;
  pendingPayments: number;
  totalCustomers: number;
  totalProducts: number;
  activeOffers: number;
  activeMembers: number;
}

interface AdminCustomer {
  id: number;
  name: string;
  email: string;
  phone: string;
  membershipTier: string;
  membershipPlanId: number | null;
  membershipExpiresAt: string | null;
  walletBalance: number;
  createdAt: string;
  ordersCount: number;
  totalSpent: number;
}

interface DeliveryPartner {
  id: number;
  name: string;
  email: string;
  phone: string;
  assignedCount: number;
}

interface AdminDashboardProps {
  user: User;
  onLogout: () => void;
  onCatalogChanged: () => void;
}

type AdminTab =
  | 'overview'
  | 'verify_payments'
  | 'payment_settings'
  | 'qr_code'
  | 'orders'
  | 'memberships'
  | 'offers'
  | 'products'
  | 'customers'
  | 'partners'
  | 'activity';

const ALL_PAYMENT_STATUSES: PaymentStatus[] = [
  'Payment Pending',
  'Payment Verification',
  'Payment Received',
  'Payment Not Received',
  'Payment Rejected',
  'Refund Pending',
  'Refunded',
];

const ALL_ORDER_STATUSES: OrderStatus[] = [
  'Order Pending',
  'Order Confirm',
  'Out for Delivery',
  'Order Delivered',
  'Order Cancelled',
];

const DEFAULT_ORDER_COUNTS: OrderStatusCounts = {
  all: 0,
  'Order Pending': 0,
  'Order Confirm': 0,
  'Out for Delivery': 0,
  'Order Delivered': 0,
  'Order Cancelled': 0,
  archived: 0,
};

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function AdminDashboard({ user, onLogout, onCatalogChanged }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminOverview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [filteredOrders, setFilteredOrders] = useState<Order[]>([]);
  const [orderCounts, setOrderCounts] = useState<OrderStatusCounts>(DEFAULT_ORDER_COUNTS);
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [paySettings, setPaySettings] = useState<PaymentSettings | null>(null);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [membershipPurchases, setMembershipPurchases] = useState<MembershipPurchase[]>([]);
  const [activityLogs, setActivityLogs] = useState<AdminActivityLog[]>([]);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('All');
  const [toast, setToast] = useState('');

  // Flipkart-style Orders Management state
  const [orderTab, setOrderTab] = useState<'All' | OrderStatus | 'Archived'>('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderPayFilter, setOrderPayFilter] = useState('All');
  const [orderDatePreset, setOrderDatePreset] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [orderDateFrom, setOrderDateFrom] = useState('');
  const [orderDateTo, setOrderDateTo] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [expandedOrderIds, setExpandedOrderIds] = useState<number[]>([]);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    open: boolean;
    mode: 'single' | 'bulk';
    orders: Order[];
  }>({ open: false, mode: 'single', orders: [] });
  const [bulkStatusTarget, setBulkStatusTarget] = useState<string>('');

  // Create Product Modal
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pSub, setPSub] = useState('');
  const [pCat, setPCat] = useState('Men Fashion');
  const [pPrice, setPPrice] = useState('499');
  const [pMrp, setPMrp] = useState('1299');
  const [pStock, setPStock] = useState('50');
  const [pDeal, setPDeal] = useState(true);

  // Create Offer Modal
  const [showAddOffer, setShowAddOffer] = useState(false);
  const [oCode, setOCode] = useState('');
  const [oTitle, setOTitle] = useState('');
  const [oType, setOType] = useState<'flat' | 'percent'>('flat');
  const [oVal, setOVal] = useState('100');
  const [oMin, setOMin] = useState('799');
  const [oMemberOnly, setOMemberOnly] = useState(false);
  const [oPlanId, setOPlanId] = useState<string>('');

  // Create Partner Modal
  const [showAddPartner, setShowAddPartner] = useState(false);
  const [dName, setDName] = useState('');
  const [dEmail, setDEmail] = useState('');
  const [dPhone, setDPhone] = useState('');
  const [dPass, setDPass] = useState('');

  // Membership Plan Create/Edit Modal
  const [editingPlan, setEditingPlan] = useState<Partial<MembershipPlan> | null>(null);
  const [planBenefitsText, setPlanBenefitsText] = useState('');

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }, []);

  const loadFilteredOrders = useCallback(async () => {
    const params = new URLSearchParams();
    if (orderTab === 'Archived') {
      params.set('archived', '1');
    } else {
      params.set('archived', '0');
      if (orderTab !== 'All') {
        params.set('status', orderTab);
      }
    }
    if (orderPayFilter !== 'All') {
      params.set('paymentStatus', orderPayFilter);
    }
    if (orderSearch.trim()) {
      params.set('search', orderSearch.trim());
    }
    if (orderDatePreset === 'today') {
      const today = isoDateDaysAgo(0);
      params.set('dateFrom', today);
      params.set('dateTo', today);
    } else if (orderDatePreset === '7d') {
      params.set('dateFrom', isoDateDaysAgo(6));
      params.set('dateTo', isoDateDaysAgo(0));
    } else if (orderDatePreset === '30d') {
      params.set('dateFrom', isoDateDaysAgo(29));
      params.set('dateTo', isoDateDaysAgo(0));
    } else if (orderDatePreset === 'custom') {
      if (orderDateFrom) params.set('dateFrom', orderDateFrom);
      if (orderDateTo) params.set('dateTo', orderDateTo);
    }
    const res = await apiFetch<{ orders: Order[]; counts: OrderStatusCounts }>(
      `/api/admin/orders?${params.toString()}`
    );
    setFilteredOrders(res.orders);
    if (res.counts) setOrderCounts(res.counts);
  }, [orderTab, orderPayFilter, orderSearch, orderDatePreset, orderDateFrom, orderDateTo]);

  const loadAll = useCallback(async () => {
    try {
      const [ov, pr, or, cu, of, dp, ps, mp, payQ, logs] = await Promise.all([
        apiFetch<{ stats: AdminOverview }>('/api/admin/overview'),
        apiFetch<{ products: Product[] }>('/api/products'),
        apiFetch<{ orders: Order[]; counts?: OrderStatusCounts }>('/api/admin/orders?archived=all'),
        apiFetch<{ customers: AdminCustomer[] }>('/api/admin/customers'),
        apiFetch<{ offers: Offer[] }>('/api/admin/offers'),
        apiFetch<{ partners: DeliveryPartner[] }>('/api/admin/delivery-partners'),
        apiFetch<{ settings: PaymentSettings }>('/api/admin/payment-settings'),
        apiFetch<{ plans: MembershipPlan[] }>('/api/admin/membership-plans'),
        apiFetch<{ orders: Order[]; membershipPurchases: MembershipPurchase[] }>('/api/admin/payments'),
        apiFetch<{ logs: AdminActivityLog[] }>('/api/admin/activity-logs'),
      ]);
      setStats(ov.stats);
      setProducts(pr.products);
      setOrders(or.orders);
      if (or.counts) setOrderCounts(or.counts);
      setCustomers(cu.customers);
      setOffers(of.offers);
      setPartners(dp.partners);
      setPaySettings(ps.settings);
      setMembershipPlans(mp.plans);
      setMembershipPurchases(payQ.membershipPurchases);
      setActivityLogs(logs.logs);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to load admin data.');
    }
  }, [flash]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadFilteredOrders().catch(() => {});
  }, [loadFilteredOrders]);

  // Real-time synchronization polling every 5s when Admin tab is visible
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadAll();
        loadFilteredOrders().catch(() => {});
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [loadAll, loadFilteredOrders]);

  const handleSavePaymentSettings = async (override?: Partial<PaymentSettings>) => {
    if (!paySettings) return;
    const payload = { ...paySettings, ...override };
    try {
      const res = await apiFetch<{ settings: PaymentSettings }>('/api/admin/payment-settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setPaySettings(res.settings);
      onCatalogChanged();
      await loadAll();
      flash('Payment settings saved & live for customers!');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to update payment settings.');
    }
  };

  const handleQrFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 600 * 1024) {
      flash('QR image must be under 600KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && paySettings) {
        setPaySettings({ ...paySettings, qrCodeImage: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVerifyOrderPayment = async (orderId: number, paymentStatus: PaymentStatus, paymentNote?: string) => {
    try {
      await apiFetch(`/api/admin/orders/${orderId}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus, paymentNote }),
      });
      await loadAll();
      flash(`Order payment updated to ${paymentStatus}`);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Payment update failed.');
    }
  };

  const handleVerifyMembershipPayment = async (purchaseId: number, paymentStatus: PaymentStatus) => {
    try {
      await apiFetch(`/api/admin/membership-purchases/${purchaseId}`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus }),
      });
      await loadAll();
      flash(`Membership payment updated to ${paymentStatus}`);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Verification failed.');
    }
  };

  const openPlanModal = (plan?: MembershipPlan) => {
    if (plan) {
      setEditingPlan({ ...plan });
      setPlanBenefitsText(plan.benefits.join('\n'));
    } else {
      setEditingPlan({
        name: '',
        tagline: 'Get 20% Extra Discount',
        price: 199,
        discountPct: 20,
        minOrder: 499,
        maxDiscount: 350,
        validityDays: 365,
        cardBgColor: '#0B53EB',
        cardAccentColor: '#FFD600',
        cardTextColor: '#FFFFFF',
        badgeLabel: 'VIP Member',
        isActive: true,
      });
      setPlanBenefitsText('20% discount on orders above ₹499\nAccess to Member-Only coupons');
    }
  };

  const handleSaveMembershipPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    const benefits = planBenefitsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (editingPlan.id) {
        await apiFetch(`/api/admin/membership-plans/${editingPlan.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...editingPlan, benefits }),
        });
        flash('Membership plan updated!');
      } else {
        await apiFetch('/api/admin/membership-plans', {
          method: 'POST',
          body: JSON.stringify({ ...editingPlan, benefits }),
        });
        flash('New membership plan created!');
      }
      setEditingPlan(null);
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to save membership plan.');
    }
  };

  const handleTogglePlanActive = async (plan: MembershipPlan) => {
    await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !plan.isActive }),
    });
    await loadAll();
    onCatalogChanged();
    flash(`${plan.name} ${plan.isActive ? 'deactivated' : 'activated'}.`);
  };

  const handleDeletePlan = async (id: number) => {
    await apiFetch(`/api/admin/membership-plans/${id}`, { method: 'DELETE' });
    await loadAll();
    onCatalogChanged();
    flash('Membership plan deleted.');
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          title: pTitle,
          subtitle: pSub,
          category: pCat,
          price: Number(pPrice),
          mrp: Number(pMrp),
          stock: Number(pStock),
          isDeal: pDeal,
        }),
      });
      setShowAddProduct(false);
      setPTitle('');
      setPSub('');
      await loadAll();
      onCatalogChanged();
      flash('Product added!');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to create product.');
    }
  };

  const handleToggleDeal = async (p: Product) => {
    await apiFetch(`/api/admin/products/${p.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isDeal: !p.isDeal }),
    });
    await loadAll();
    onCatalogChanged();
  };

  const handleDeleteProduct = async (id: number) => {
    await apiFetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    await loadAll();
    onCatalogChanged();
    flash('Product deleted.');
  };

  const handleUpdateOrder = async (
    orderId: number,
    status?: string,
    deliveryPartnerId?: string,
    archived?: boolean
  ) => {
    try {
      await apiFetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(status ? { status } : {}),
          ...(deliveryPartnerId !== undefined
            ? { deliveryPartnerId: deliveryPartnerId === '' ? null : Number(deliveryPartnerId) }
            : {}),
          ...(archived !== undefined ? { archived } : {}),
        }),
      });
      await Promise.all([loadAll(), loadFilteredOrders()]);
      flash(archived !== undefined ? (archived ? 'Order archived.' : 'Order restored from archive.') : 'Order updated.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Update failed.');
    }
  };

  const isOrderActiveProtected = (o: Order) =>
    !o.archived && ['Order Pending', 'Order Confirm', 'Out for Delivery'].includes(o.status);

  const toggleSelectOrder = (id: number) => {
    setSelectedOrderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredOrders.map((o) => o.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedOrderIds.includes(id));
    setSelectedOrderIds(allSelected ? [] : visibleIds);
  };

  const toggleExpandOrder = (id: number) => {
    setExpandedOrderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkAction = async (action: 'archive' | 'unarchive' | 'delete' | 'status', status?: OrderStatus) => {
    if (selectedOrderIds.length === 0) return;
    try {
      const res = await apiFetch<{ affected: number }>('/api/admin/orders/bulk', {
        method: 'POST',
        body: JSON.stringify({ orderIds: selectedOrderIds, action, status }),
      });
      setSelectedOrderIds([]);
      setBulkStatusTarget('');
      setDeleteConfirm({ open: false, mode: 'single', orders: [] });
      await Promise.all([loadAll(), loadFilteredOrders()]);
      flash(`Updated ${res.affected} order(s).`);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Bulk action failed.');
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteConfirm.orders.length === 0) return;
    try {
      if (deleteConfirm.mode === 'single') {
        const target = deleteConfirm.orders[0];
        await apiFetch(`/api/admin/orders/${target.id}`, { method: 'DELETE' });
        setSelectedOrderIds((prev) => prev.filter((id) => id !== target.id));
        flash(`Order #${target.orderCode} deleted.`);
      } else {
        await apiFetch('/api/admin/orders/bulk', {
          method: 'POST',
          body: JSON.stringify({
            orderIds: deleteConfirm.orders.map((o) => o.id),
            action: 'delete',
          }),
        });
        setSelectedOrderIds([]);
        flash(`Deleted ${deleteConfirm.orders.length} order(s).`);
      }
      setDeleteConfirm({ open: false, mode: 'single', orders: [] });
      await Promise.all([loadAll(), loadFilteredOrders()]);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Delete failed.');
    }
  };

  const handleCustomerMembership = async (customerId: number, value: string) => {
    try {
      await apiFetch(`/api/admin/customers/${customerId}`, {
        method: 'PATCH',
        body: JSON.stringify(
          value === 'free' ? { membershipTier: 'free', membershipPlanId: null } : { membershipPlanId: Number(value) }
        ),
      });
      await loadAll();
      flash('Customer membership updated.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to update customer.');
    }
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/offers', {
        method: 'POST',
        body: JSON.stringify({
          code: oCode,
          title: oTitle,
          discountType: oType,
          discountValue: Number(oVal),
          minOrder: Number(oMin),
          memberOnly: oMemberOnly,
          requiredPlanId: oMemberOnly && oPlanId ? Number(oPlanId) : null,
        }),
      });
      setShowAddOffer(false);
      setOCode('');
      setOTitle('');
      setOMemberOnly(false);
      setOPlanId('');
      await loadAll();
      onCatalogChanged();
      flash('Offer created!');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Offer creation failed.');
    }
  };

  const handleToggleOffer = async (o: Offer) => {
    await apiFetch(`/api/admin/offers/${o.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !o.isActive }),
    });
    await loadAll();
    onCatalogChanged();
  };

  const handleDeleteOffer = async (id: number) => {
    await apiFetch(`/api/admin/offers/${id}`, { method: 'DELETE' });
    await loadAll();
    onCatalogChanged();
  };

  const handleCreatePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/delivery-partners', {
        method: 'POST',
        body: JSON.stringify({
          name: dName,
          email: dEmail,
          phone: dPhone,
          password: dPass,
        }),
      });
      setShowAddPartner(false);
      setDName('');
      setDEmail('');
      setDPhone('');
      setDPass('');
      await loadAll();
      flash('Delivery Partner created!');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Failed to create partner.');
    }
  };

  const filteredPaymentOrders = orders.filter(
    (o) => paymentStatusFilter === 'All' || o.paymentStatus === paymentStatusFilter
  );
  const filteredMembershipPurchases = membershipPurchases.filter(
    (m) => paymentStatusFilter === 'All' || m.paymentStatus === paymentStatusFilter
  );

  return (
    <div className="min-h-dvh w-full max-w-[480px] mx-auto bg-[#F5F7FB] flex flex-col shadow-2xl">
      {/* Admin Top Bar */}
      <header className="bg-[#0B53EB] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FFD600] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-slate-900" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold leading-tight">NIMO Admin Portal</h1>
            <p className="text-[11px] text-white/80">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </header>

      {/* Admin Navigation Tabs */}
      <div className="bg-white border-b border-slate-200 px-3 py-2 flex gap-1.5 overflow-x-auto no-scrollbar">
        {[
          { id: 'overview', label: 'Overview', icon: LayoutDashboard },
          { id: 'verify_payments', label: 'Payment Verification', icon: CheckCircle2 },
          { id: 'payment_settings', label: 'Payment Mgmt', icon: CreditCard },
          { id: 'qr_code', label: 'QR Code', icon: QrCode },
          { id: 'orders', label: 'Orders', icon: Truck },
          { id: 'memberships', label: 'Memberships', icon: Crown },
          { id: 'offers', label: 'Offers', icon: Tag },
          { id: 'products', label: 'Products', icon: Package },
          { id: 'customers', label: 'Customers', icon: Users },
          { id: 'partners', label: 'Partners', icon: Truck },
          { id: 'activity', label: 'Activity Log', icon: History },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AdminTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                active ? 'bg-[#0B53EB] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              {t.id === 'verify_payments' && stats && stats.pendingPayments > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#FFD600] text-slate-900 text-[10px] font-black">
                  {stats.pendingPayments}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {toast && (
        <div className="mx-3 mt-3 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs font-semibold">
          {toast}
        </div>
      )}

      <div className="flex-1 p-3 space-y-3 overflow-y-auto">
        {tab === 'overview' && stats && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Verified Revenue</div>
              <div className="text-xl font-extrabold text-[#0B53EB] mt-1 tabular-nums">
                {formatINR(stats.totalRevenue)}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Pending Verifications</div>
              <div className="text-xl font-extrabold text-amber-600 mt-1 tabular-nums">
                {stats.pendingPayments}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Total Orders</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {stats.totalOrders} <span className="text-xs text-emerald-600">({stats.pendingOrders} active)</span>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Customers / Members</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {stats.totalCustomers} / {stats.activeMembers}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 col-span-2 flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-500">Catalog &amp; Active Offers</div>
                <div className="text-base font-extrabold text-slate-900 mt-0.5">
                  {stats.totalProducts} Products · {stats.activeOffers} Offers
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('verify_payments')}
                className="px-3.5 py-2 rounded-xl bg-[#FFD600] text-slate-900 font-extrabold text-xs cursor-pointer"
              >
                Review Payments
              </button>
            </div>
          </div>
        )}

        {/* PAYMENT VERIFICATION QUEUE */}
        {tab === 'verify_payments' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Payment Verification</h2>
              <select
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value)}
                className="text-xs font-bold border border-slate-300 rounded-lg px-2 py-1 bg-white"
              >
                <option value="All">All Statuses</option>
                {ALL_PAYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-extrabold text-slate-600 uppercase">Order Payments ({filteredPaymentOrders.length})</div>
              {filteredPaymentOrders.map((o) => (
                <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">
                        #{o.orderCode} · {o.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatINR(o.totalAmount)} · {o.paymentMethod} {o.upiApp ? `(${o.upiApp})` : ''} · Order: {o.status}
                      </div>
                      <div className="text-[11px] font-mono font-bold text-[#0B53EB] mt-0.5">
                        UTR: {o.utrNumber || 'Not submitted yet'}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-800">
                      {o.paymentStatus}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {o.paymentStatus !== 'Payment Received' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyOrderPayment(o.id, 'Payment Received')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Verify &amp; Confirm Order
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleVerifyOrderPayment(o.id, 'Payment Not Received')}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer"
                    >
                      Not Received
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyOrderPayment(o.id, 'Payment Rejected')}
                      className="px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                    <select
                      value={o.paymentStatus}
                      onChange={(e) => handleVerifyOrderPayment(o.id, e.target.value as PaymentStatus)}
                      className="text-[11px] font-bold border border-slate-300 rounded-lg px-2 py-1 bg-white ml-auto"
                    >
                      {ALL_PAYMENT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            {filteredMembershipPurchases.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="text-xs font-extrabold text-slate-600 uppercase">
                  Membership Card Payments ({filteredMembershipPurchases.length})
                </div>
                {filteredMembershipPurchases.map((mp) => (
                  <div key={mp.id} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          {mp.planName} · {mp.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatINR(mp.amount)} · {mp.paymentMethod} · UTR: <span className="font-mono">{mp.utrNumber || 'N/A'}</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0B53EB] text-[10px] font-bold">
                        {mp.paymentStatus}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {mp.paymentStatus !== 'Payment Received' && (
                        <button
                          type="button"
                          onClick={() => handleVerifyMembershipPayment(mp.id, 'Payment Received')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Verify &amp; Activate Card
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleVerifyMembershipPayment(mp.id, 'Payment Not Received')}
                        className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer"
                      >
                        Not Received
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyMembershipPayment(mp.id, 'Payment Rejected')}
                        className="px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PAYMENT MANAGEMENT */}
        {tab === 'payment_settings' && paySettings && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Payment Settings (Live Sync)</h2>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Merchant Name</label>
                  <input
                    type="text"
                    value={paySettings.merchantName}
                    onChange={(e) => setPaySettings({ ...paySettings, merchantName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Primary UPI ID</label>
                  <input
                    type="text"
                    value={paySettings.upiId}
                    onChange={(e) => setPaySettings({ ...paySettings, upiId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-2.5 space-y-2">
                <div className="text-xs font-extrabold text-slate-800">Enable / Disable Payment Methods</div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      ['qrEnabled', 'UPI QR Code'],
                      ['gpayEnabled', 'Google Pay'],
                      ['phonepeEnabled', 'PhonePe'],
                      ['paytmEnabled', 'Paytm'],
                      ['upiEnabled', 'Other UPI ID'],
                      ['walletEnabled', 'NIMO Wallet'],
                      ['codEnabled', 'Cash on Delivery'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                      <input
                        type="checkbox"
                        checked={paySettings[key]}
                        onChange={(e) => setPaySettings({ ...paySettings, [key]: e.target.checked })}
                      />
                      <span className="font-semibold">{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Google Pay / PhonePe / Paytm Specific Details */}
              <div className="border-t border-slate-100 pt-2.5 space-y-2.5">
                <div className="text-xs font-extrabold text-slate-800">UPI App Payment Details</div>
                {(
                  [
                    ['gpayDetails', 'Google Pay'],
                    ['phonepeDetails', 'PhonePe'],
                    ['paytmDetails', 'Paytm'],
                  ] as const
                ).map(([field, title]) => (
                  <div key={field} className="bg-slate-50 rounded-xl p-2.5 border border-slate-200 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#0B53EB]">{title}</div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={paySettings[field].upiId}
                        onChange={(e) =>
                          setPaySettings({
                            ...paySettings,
                            [field]: { ...paySettings[field], upiId: e.target.value },
                          })
                        }
                        placeholder={`${title} UPI ID`}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-mono"
                      />
                      <input
                        type="text"
                        value={paySettings[field].note}
                        onChange={(e) =>
                          setPaySettings({
                            ...paySettings,
                            [field]: { ...paySettings[field], note: e.target.value },
                          })
                        }
                        placeholder="Customer note"
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Checkout Payment Instructions</label>
                <textarea
                  rows={2}
                  value={paySettings.instructions}
                  onChange={(e) => setPaySettings({ ...paySettings, instructions: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="border-t border-slate-100 pt-2.5 space-y-2">
                <div className="text-xs font-extrabold text-slate-800">Payment Verification Settings</div>
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={paySettings.requireUtr}
                    onChange={(e) => setPaySettings({ ...paySettings, requireUtr: e.target.checked })}
                  />
                  Require UTR / Transaction ID before online checkout submission
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Min UTR Length</label>
                    <input
                      type="number"
                      min={6}
                      max={20}
                      value={paySettings.minUtrLength}
                      onChange={(e) => setPaySettings({ ...paySettings, minUtrLength: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Verification Mode</label>
                    <select
                      value={paySettings.verificationMode}
                      onChange={(e) =>
                        setPaySettings({
                          ...paySettings,
                          verificationMode: e.target.value as 'manual' | 'gateway_or_manual',
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="manual">Manual Admin Verification</option>
                      <option value="gateway_or_manual">Gateway + Admin Verification</option>
                    </select>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSavePaymentSettings()}
                className="w-full h-11 rounded-xl bg-[#FFD600] hover:bg-[#F5CC00] text-slate-900 font-extrabold text-xs cursor-pointer"
              >
                Save All Payment Settings
              </button>
            </div>
          </div>
        )}

        {/* QR CODE MANAGEMENT */}
        {tab === 'qr_code' && paySettings && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">QR Code Management</h2>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col items-center space-y-3">
              <img
                src={paySettings.qrCodeImage}
                alt="Active NIMO UPI QR Code"
                className="w-48 h-48 object-contain rounded-xl border border-slate-200 p-2 bg-white"
              />
              <div className="text-center">
                <div className="text-xs font-extrabold text-slate-900">{paySettings.merchantName}</div>
                <div className="text-xs font-mono text-[#0B53EB]">{paySettings.upiId}</div>
              </div>
              <label className="w-full h-11 rounded-xl border-2 border-dashed border-[#0B53EB] bg-blue-50/50 text-[#0B53EB] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                Upload New UPI QR Image (PNG / JPG / SVG)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleQrFileUpload}
                  className="hidden"
                />
              </label>
              <div className="grid grid-cols-2 gap-2 w-full">
                <button
                  type="button"
                  onClick={() => handleSavePaymentSettings({ qrCodeImage: '' })}
                  className="h-10 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Reset Default QR
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePaymentSettings()}
                  className="h-10 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer"
                >
                  Publish QR Live
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FLIPKART-STYLE ADMIN ORDER MANAGEMENT SYSTEM */}
        {tab === 'orders' && (
          <div className="space-y-2.5">
            {/* Header & Quick Refresh */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Flipkart-Style Order Console</h2>
                <p className="text-[11px] text-slate-500">Live sync enabled · Manage statuses, payments &amp; archives</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  loadAll();
                  loadFilteredOrders().catch(() => {});
                  flash('Orders synced!');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#0B53EB] flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync
              </button>
            </div>

            {/* 1. Status Tabs with Live Order Counts */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  { id: 'All', label: 'All', count: orderCounts.all },
                  { id: 'Order Pending', label: 'Order Pending', count: orderCounts['Order Pending'] },
                  { id: 'Order Confirm', label: 'Order Confirm', count: orderCounts['Order Confirm'] },
                  { id: 'Out for Delivery', label: 'Out for Delivery', count: orderCounts['Out for Delivery'] },
                  { id: 'Order Delivered', label: 'Order Delivered', count: orderCounts['Order Delivered'] },
                  { id: 'Order Cancelled', label: 'Order Cancelled', count: orderCounts['Order Cancelled'] },
                  { id: 'Archived', label: 'Archived', count: orderCounts.archived },
                ] as const
              ).map((st) => {
                const active = orderTab === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setOrderTab(st.id);
                      setSelectedOrderIds([]);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0B53EB] text-white border-[#0B53EB] shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums ${
                        active ? 'bg-[#FFD600] text-slate-900' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {st.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 2. Search Bar & Advanced Filters */}
            <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2 shadow-2xs">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search Order ID (#NIMO...), customer name or phone..."
                  className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#0B53EB]"
                />
                {orderSearch && (
                  <button
                    type="button"
                    onClick={() => setOrderSearch('')}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={orderDatePreset}
                  onChange={(e) => setOrderDatePreset(e.target.value as typeof orderDatePreset)}
                  aria-label="Filter by date"
                  className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700"
                >
                  <option value="all">All Dates</option>
                  <option value="today">Today</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                  <option value="custom">Custom Range</option>
                </select>

                <select
                  value={orderTab === 'Archived' ? 'All' : orderTab}
                  disabled={orderTab === 'Archived'}
                  onChange={(e) => setOrderTab(e.target.value as typeof orderTab)}
                  aria-label="Filter by order status"
                  className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 disabled:opacity-50"
                >
                  <option value="All">All Order Status</option>
                  {ALL_ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <select
                  value={orderPayFilter}
                  onChange={(e) => setOrderPayFilter(e.target.value)}
                  aria-label="Filter by payment status"
                  className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700"
                >
                  <option value="All">All Payment Status</option>
                  {ALL_PAYMENT_STATUSES.map((pst) => (
                    <option key={pst} value={pst}>
                      {pst}
                    </option>
                  ))}
                </select>
              </div>

              {orderDatePreset === 'custom' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">From Date</label>
                    <input
                      type="date"
                      value={orderDateFrom}
                      onChange={(e) => setOrderDateFrom(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">To Date</label>
                    <input
                      type="date"
                      value={orderDateTo}
                      onChange={(e) => setOrderDateTo(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3. Select All & Bulk Action Toolbar */}
            <div className="bg-white rounded-xl border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filteredOrders.length > 0 && filteredOrders.every((o) => selectedOrderIds.includes(o.id))}
                  onChange={toggleSelectAllFiltered}
                  className="w-4 h-4 accent-[#0B53EB] rounded"
                />
                <span>
                  Select All ({filteredOrders.length})
                  {selectedOrderIds.length > 0 ? ` · ${selectedOrderIds.length} selected` : ''}
                </span>
              </label>

              {selectedOrderIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={bulkStatusTarget}
                    onChange={(e) => {
                      const val = e.target.value as OrderStatus;
                      if (val) handleBulkAction('status', val);
                    }}
                    className="h-7 px-2 rounded-lg border border-slate-300 bg-slate-50 text-[11px] font-bold"
                  >
                    <option value="">Set Status...</option>
                    {ALL_ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  {orderTab === 'Archived' ? (
                    <button
                      type="button"
                      onClick={() => handleBulkAction('unarchive')}
                      className="h-7 px-2.5 rounded-lg bg-blue-50 text-[#0B53EB] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      Restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleBulkAction('archive')}
                      className="h-7 px-2.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Archive
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirm({
                        open: true,
                        mode: 'bulk',
                        orders: filteredOrders.filter((o) => selectedOrderIds.includes(o.id)),
                      })
                    }
                    className="h-7 px-2.5 rounded-lg bg-red-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>

            {/* 4. Order Cards List */}
            {filteredOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
                <Package className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                <div className="text-xs font-bold text-slate-700">No matching orders found</div>
                <p className="text-[11px] text-slate-500 mt-0.5">Try clearing your search or changing filters.</p>
              </div>
            ) : (
              filteredOrders.map((o) => {
                const isSelected = selectedOrderIds.includes(o.id);
                const isExpanded = expandedOrderIds.includes(o.id);
                const activeProtected = isOrderActiveProtected(o);
                const isOnlineUnpaid =
                  ['UPI', 'QR', 'Google Pay', 'PhonePe', 'Paytm'].includes(o.paymentMethod) &&
                  o.paymentStatus !== 'Payment Received';

                const statusBadgeStyle =
                  o.status === 'Order Delivered'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : o.status === 'Order Confirm'
                      ? 'bg-blue-100 text-[#0B53EB] border-blue-200'
                      : o.status === 'Out for Delivery'
                        ? 'bg-sky-100 text-sky-800 border-sky-200'
                        : o.status === 'Order Cancelled'
                          ? 'bg-red-100 text-red-700 border-red-200'
                          : 'bg-amber-100 text-amber-800 border-amber-200';

                const payBadgeStyle =
                  o.paymentStatus === 'Payment Received'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : o.paymentStatus === 'Payment Verification'
                      ? 'bg-blue-50 text-[#0B53EB] border-blue-200'
                      : o.paymentStatus === 'Payment Not Received' || o.paymentStatus === 'Payment Rejected'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';

                return (
                  <div
                    key={o.id}
                    className={`bg-white rounded-2xl border p-3.5 space-y-2.5 shadow-2xs transition-colors ${
                      isSelected ? 'border-[#0B53EB] ring-1 ring-[#0B53EB]/20' : 'border-slate-200'
                    }`}
                  >
                    {/* Card Header: Checkbox, Order ID, Status & Payment Badges */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOrder(o.id)}
                          aria-label={`Select order ${o.orderCode}`}
                          className="w-4 h-4 mt-0.5 accent-[#0B53EB] rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-slate-900">#{o.orderCode}</span>
                            {o.archived && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">
                                Archived
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            {formatDateShort(o.createdAt)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${statusBadgeStyle}`}>
                          {o.status}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${payBadgeStyle}`}>
                          {o.paymentStatus}
                        </span>
                      </div>
                    </div>

                    {/* Customer Information */}
                    <div className="bg-slate-50 rounded-xl px-2.5 py-2 text-[11px] flex flex-wrap items-center justify-between gap-1.5 border border-slate-100">
                      <div className="font-bold text-slate-900">{o.customerName || o.address.fullName}</div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <a
                          href={`tel:${o.customerPhone || o.address.phone}`}
                          className="inline-flex items-center gap-1 text-[#0B53EB] font-bold"
                        >
                          <Phone className="w-3 h-3" />
                          {o.customerPhone || o.address.phone}
                        </a>
                        {o.customerEmail && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 truncate max-w-[140px]">
                            <Mail className="w-3 h-3 shrink-0" />
                            {o.customerEmail}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Ordered Products Preview (shows all items clearly) */}
                    <div className="space-y-1.5">
                      {o.items.map((it) => (
                        <div key={it.id} className="flex items-center gap-2.5 bg-white border border-slate-100 rounded-xl p-2">
                          <img
                            src={it.image}
                            alt={it.title}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-lg object-cover bg-slate-50 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 truncate">{it.title}</div>
                            <div className="text-[10px] text-slate-500">
                              {it.selectedColor} · Size {it.selectedSize} · Qty <strong>{it.quantity}</strong> ×{' '}
                              {formatINR(it.price)}
                            </div>
                          </div>
                          <div className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                            {formatINR(it.price * it.quantity)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Payment + Address Summary */}
                    <div className="flex items-center justify-between text-xs pt-1">
                      <div className="text-[11px] text-slate-600">
                        <span className="font-bold text-slate-800">{o.paymentMethod}</span>
                        {o.utrNumber ? <span className="font-mono text-[#0B53EB] ml-1.5">UTR: {o.utrNumber}</span> : null}
                      </div>
                      <div className="text-sm font-black text-slate-900 tabular-nums">
                        {formatINR(o.totalAmount)}
                      </div>
                    </div>

                    {/* Expandable Full Delivery Address & Breakdown */}
                    {isExpanded && (
                      <div className="bg-blue-50/40 border border-blue-100 rounded-xl p-2.5 text-[11px] space-y-1.5">
                        <div className="flex items-start gap-1.5 text-slate-700">
                          <MapPin className="w-3.5 h-3.5 text-[#0B53EB] shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-slate-900">
                              {o.address.fullName} ({o.address.label}) · {o.address.phone}
                            </div>
                            <div>
                              {o.address.line1}
                              {o.address.line2 ? `, ${o.address.line2}` : ''}, {o.address.city}, {o.address.state} -{' '}
                              {o.address.pincode}
                            </div>
                          </div>
                        </div>
                        <div className="border-t border-blue-100 pt-1.5 grid grid-cols-3 gap-1 text-[10px] text-slate-600">
                          <div>Subtotal: {formatINR(o.subtotal)}</div>
                          <div>Member Off: -{formatINR(o.membershipDiscount)}</div>
                          <div>
                            Coupon{o.couponCode ? ` (${o.couponCode})` : ''}: -{formatINR(o.discountAmount)}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Controls: Status Dropdown, Partner Dropdown, Expand, Archive, Delete */}
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      {isOnlineUnpaid && (
                        <div className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                          Payment not verified yet — verify payment in Payment Verification tab before confirming.
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Order Status</label>
                          <select
                            value={o.status}
                            onChange={(e) => handleUpdateOrder(o.id, e.target.value)}
                            className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-800"
                          >
                            {ALL_ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Delivery Partner</label>
                          <select
                            value={o.deliveryPartnerId ? String(o.deliveryPartnerId) : ''}
                            onChange={(e) => handleUpdateOrder(o.id, undefined, e.target.value)}
                            className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-800"
                          >
                            <option value="">Unassigned</option>
                            {partners.map((pt) => (
                              <option key={pt.id} value={pt.id}>
                                {pt.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => toggleExpandOrder(o.id)}
                          className="text-[11px] font-bold text-[#0B53EB] hover:underline cursor-pointer"
                        >
                          {isExpanded ? 'Hide Address & Price' : 'Full Address & Breakdown'}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateOrder(o.id, undefined, undefined, !o.archived)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            {o.archived ? (
                              <>
                                <ArchiveRestore className="w-3 h-3 text-[#0B53EB]" />
                                Restore
                              </>
                            ) : (
                              <>
                                <Archive className="w-3 h-3" />
                                Archive
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (activeProtected) {
                                flash(
                                  `Active order #${o.orderCode} (${o.status}) cannot be deleted. Cancel, deliver, or archive it first.`
                                );
                                return;
                              }
                              setDeleteConfirm({ open: true, mode: 'single', orders: [o] });
                            }}
                            title={
                              activeProtected
                                ? 'Active orders cannot be deleted directly'
                                : 'Delete order'
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                              activeProtected
                                ? 'bg-slate-100 text-slate-400 border border-slate-200'
                                : 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* MEMBERSHIP MANAGEMENT */}
        {tab === 'memberships' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Membership Cards ({membershipPlans.length})</h2>
              <button
                type="button"
                onClick={() => openPlanModal()}
                className="px-3 py-1.5 rounded-lg bg-[#FFD600] text-slate-900 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Card Plan
              </button>
            </div>
            {membershipPlans.map((plan) => (
              <div key={plan.id} className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2">
                <div
                  className="rounded-xl p-3 flex items-center justify-between"
                  style={{ backgroundColor: plan.cardBgColor, color: plan.cardTextColor }}
                >
                  <div>
                    <div className="text-xs font-extrabold" style={{ color: plan.cardAccentColor }}>
                      {plan.name} · {plan.discountPct}% OFF
                    </div>
                    <div className="text-[11px] opacity-85">{plan.tagline}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-black">{formatINR(plan.price)}</div>
                    <div className="text-[10px] opacity-80">{plan.validityDays} days</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>
                    Min Order: {formatINR(plan.minOrder)} · Max Off: {formatINR(plan.maxDiscount)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTogglePlanActive(plan)}
                      className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                        plan.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {plan.isActive ? 'Active' : 'Inactive'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openPlanModal(plan)}
                      className="p-1 text-[#0B53EB] cursor-pointer"
                      aria-label="Edit plan"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePlan(plan.id)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label="Delete plan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* OFFERS & DISCOUNTS */}
        {tab === 'offers' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Offers &amp; Member Coupons ({offers.length})</h2>
              <button
                type="button"
                onClick={() => setShowAddOffer(true)}
                className="px-3 py-1.5 rounded-lg bg-[#FFD600] text-slate-900 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Offer
              </button>
            </div>
            {offers.map((o) => (
              <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-xs font-bold bg-blue-50 text-[#0B53EB] px-2 py-0.5 rounded">
                      {o.code}
                    </span>
                    {o.memberOnly && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Member Only
                      </span>
                    )}
                    <span className="text-xs font-bold text-slate-900 truncate">{o.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {o.discountType === 'flat' ? `Flat ₹${o.discountValue}` : `${o.discountValue}% off`} · Min ₹{o.minOrder}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleOffer(o)}
                    className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                      o.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {o.isActive ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteOffer(o.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* PRODUCTS */}
        {tab === 'products' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Catalog ({products.length})</h2>
              <button
                type="button"
                onClick={() => setShowAddProduct(true)}
                className="px-3 py-1.5 rounded-lg bg-[#FFD600] text-slate-900 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product
              </button>
            </div>
            {products.map((p) => (
              <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3">
                <img
                  src={p.images[0]}
                  alt={p.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-cover bg-slate-50 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 truncate">{p.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {p.category} · {formatINR(p.price)} · Stock: {p.stock}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleDeal(p)}
                  className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                    p.isDeal ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {p.isDeal ? 'Deal' : 'Normal'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteProduct(p.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* CUSTOMER MANAGEMENT */}
        {tab === 'customers' && (
          <div className="space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900">Registered Customers ({customers.length})</h2>
            {customers.map((c) => (
              <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{c.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {c.email} · {c.phone}
                  </div>
                  <div className="text-[11px] text-[#0B53EB] font-semibold mt-0.5">
                    {c.ordersCount} orders · Spent {formatINR(c.totalSpent)}
                  </div>
                </div>
                <select
                  value={c.membershipPlanId ? String(c.membershipPlanId) : 'free'}
                  onChange={(e) => handleCustomerMembership(c.id, e.target.value)}
                  className="text-xs font-bold border border-slate-300 rounded-lg px-2 py-1 bg-white"
                >
                  <option value="free">Free</option>
                  {membershipPlans.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}

        {/* DELIVERY PARTNERS */}
        {tab === 'partners' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Delivery Partners ({partners.length})</h2>
              <button
                type="button"
                onClick={() => setShowAddPartner(true)}
                className="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Partner
              </button>
            </div>
            {partners.map((pt) => (
              <div key={pt.id} className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900">{pt.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {pt.email} · {pt.phone}
                  </div>
                </div>
                <span className="text-xs font-bold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg">
                  {pt.assignedCount} orders
                </span>
              </div>
            ))}
          </div>
        )}

        {/* ADMIN ACTIVITY LOG */}
        {tab === 'activity' && (
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900">Admin Activity Log ({activityLogs.length})</h2>
            {activityLogs.length === 0 ? (
              <div className="bg-white rounded-xl p-6 text-center text-xs text-slate-500">No admin actions recorded yet.</div>
            ) : (
              activityLogs.map((log) => (
                <div key={log.id} className="bg-white rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#0B53EB]">{log.action}</span>
                    <span className="text-[10px] text-slate-400">{formatDateShort(log.createdAt)}</span>
                  </div>
                  <div className="text-slate-800 font-medium">{log.details}</div>
                  <div className="text-[10px] text-slate-500">
                    By {log.adminEmail} · {log.targetType} {log.targetId ? `#${log.targetId}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Membership Plan Create / Edit Modal */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMembershipPlan}
            className="w-full max-w-[410px] bg-white rounded-2xl p-4 space-y-2.5 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{editingPlan.id ? 'Edit Membership Card' : 'Create Membership Card'}</h3>
              <button type="button" onClick={() => setEditingPlan(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editingPlan.name || ''}
              onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
              placeholder="Card Name (e.g. NIMO Platinum)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={editingPlan.tagline || ''}
              onChange={(e) => setEditingPlan({ ...editingPlan, tagline: e.target.value })}
              placeholder="Tagline (e.g. Get 35% Extra Discount)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={editingPlan.badgeLabel || ''}
              onChange={(e) => setEditingPlan({ ...editingPlan, badgeLabel: e.target.value })}
              placeholder="Badge Label (e.g. Platinum Member)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Price (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={editingPlan.price ?? 199}
                  onChange={(e) => setEditingPlan({ ...editingPlan, price: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Discount %</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={90}
                  value={editingPlan.discountPct ?? 20}
                  onChange={(e) => setEditingPlan({ ...editingPlan, discountPct: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Validity (Days)</label>
                <input
                  type="number"
                  required
                  min={7}
                  value={editingPlan.validityDays ?? 365}
                  onChange={(e) => setEditingPlan({ ...editingPlan, validityDays: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Min Purchase (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editingPlan.minOrder ?? 0}
                  onChange={(e) => setEditingPlan({ ...editingPlan, minOrder: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Max Discount (₹)</label>
                <input
                  type="number"
                  min={10}
                  value={editingPlan.maxDiscount ?? 400}
                  onChange={(e) => setEditingPlan({ ...editingPlan, maxDiscount: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Card Bg</label>
                <input
                  type="color"
                  value={editingPlan.cardBgColor || '#18181B'}
                  onChange={(e) => setEditingPlan({ ...editingPlan, cardBgColor: e.target.value })}
                  className="w-full h-8 rounded border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Accent</label>
                <input
                  type="color"
                  value={editingPlan.cardAccentColor || '#FFD600'}
                  onChange={(e) => setEditingPlan({ ...editingPlan, cardAccentColor: e.target.value })}
                  className="w-full h-8 rounded border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Text</label>
                <input
                  type="color"
                  value={editingPlan.cardTextColor || '#FFFFFF'}
                  onChange={(e) => setEditingPlan({ ...editingPlan, cardTextColor: e.target.value })}
                  className="w-full h-8 rounded border border-slate-300"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Benefits (one per line)</label>
              <textarea
                rows={3}
                value={planBenefitsText}
                onChange={(e) => setPlanBenefitsText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <button type="submit" className="w-full h-10 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer">
              Save Membership Card
            </button>
          </form>
        </div>
      )}

      {/* Add Product Modal */}
      {showAddProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateProduct} className="w-full max-w-[400px] bg-white rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Add New Product</h3>
              <button type="button" onClick={() => setShowAddProduct(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Product Title"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={pSub}
              onChange={(e) => setPSub(e.target.value)}
              placeholder="Subtitle (e.g. Premium Cotton)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <select
              value={pCat}
              onChange={(e) => setPCat(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="Men Fashion">Men Fashion</option>
              <option value="Shoes">Shoes</option>
              <option value="Jeans">Jeans</option>
              <option value="T-Shirt">T-Shirt</option>
              <option value="Watches">Watches</option>
              <option value="Electronics">Electronics</option>
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                required
                value={pPrice}
                onChange={(e) => setPPrice(e.target.value)}
                placeholder="Price"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="number"
                required
                value={pMrp}
                onChange={(e) => setPMrp(e.target.value)}
                placeholder="MRP"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="number"
                required
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                placeholder="Stock"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={pDeal} onChange={(e) => setPDeal(e.target.checked)} />
              Show in Deals of the Day
            </label>
            <button type="submit" className="w-full h-10 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer">
              Save Product
            </button>
          </form>
        </div>
      )}

      {/* Add Offer Modal */}
      {showAddOffer && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateOffer} className="w-full max-w-[400px] bg-white rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Create Promo Offer</h3>
              <button type="button" onClick={() => setShowAddOffer(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={oCode}
              onChange={(e) => setOCode(e.target.value.toUpperCase())}
              placeholder="Coupon Code (e.g. MEGA200)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs uppercase"
            />
            <input
              type="text"
              required
              value={oTitle}
              onChange={(e) => setOTitle(e.target.value)}
              placeholder="Offer Title"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={oType}
                onChange={(e) => setOType(e.target.value as 'flat' | 'percent')}
                className="px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="flat">Flat ₹</option>
                <option value="percent">Percent %</option>
              </select>
              <input
                type="number"
                required
                value={oVal}
                onChange={(e) => setOVal(e.target.value)}
                placeholder="Value"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="number"
                required
                value={oMin}
                onChange={(e) => setOMin(e.target.value)}
                placeholder="Min Order"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={oMemberOnly}
                onChange={(e) => setOMemberOnly(e.target.checked)}
              />
              Member-Only Offer
            </label>
            {oMemberOnly && (
              <select
                value={oPlanId}
                onChange={(e) => setOPlanId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="">Any Active Membership Card</option>
                {membershipPlans.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    Only {pl.name}
                  </option>
                ))}
              </select>
            )}
            <button type="submit" className="w-full h-10 rounded-xl bg-[#0B53EB] text-white font-bold text-xs cursor-pointer">
              Create Offer
            </button>
          </form>
        </div>
      )}

      {/* Add Partner Modal */}
      {showAddPartner && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreatePartner} className="w-full max-w-[400px] bg-white rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Add Delivery Partner</h3>
              <button type="button" onClick={() => setShowAddPartner(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={dName}
              onChange={(e) => setDName(e.target.value)}
              placeholder="Partner Full Name"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="email"
              required
              value={dEmail}
              onChange={(e) => setDEmail(e.target.value)}
              placeholder="Email"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="tel"
              required
              value={dPhone}
              onChange={(e) => setDPhone(e.target.value)}
              placeholder="10-digit Mobile"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="password"
              required
              minLength={6}
              value={dPass}
              onChange={(e) => setDPass(e.target.value)}
              placeholder="Password (6+ chars)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button type="submit" className="w-full h-10 rounded-xl bg-purple-600 text-white font-bold text-xs cursor-pointer">
              Create Partner Account
            </button>
          </form>
        </div>
      )}
      {/* Delete Confirmation Modal (Single & Bulk with Active Order Protection) */}
      {deleteConfirm.open && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-[390px] bg-white rounded-2xl p-4 space-y-3 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {deleteConfirm.mode === 'single'
                    ? `Delete Order #${deleteConfirm.orders[0]?.orderCode}?`
                    : `Delete ${deleteConfirm.orders.length} Selected Orders?`}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  This permanently removes the selected order record(s) from the database.
                </p>
              </div>
            </div>

            {deleteConfirm.orders.some(isOrderActiveProtected) && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 font-semibold">
                Protected Active Orders detected:{' '}
                {deleteConfirm.orders
                  .filter(isOrderActiveProtected)
                  .slice(0, 3)
                  .map((o) => `#${o.orderCode} (${o.status})`)
                  .join(', ')}
                . Active orders cannot be deleted until Cancelled, Delivered, or Archived.
              </div>
            )}

            <div className="max-h-28 overflow-y-auto bg-slate-50 rounded-xl p-2 space-y-1 text-[11px] border border-slate-100">
              {deleteConfirm.orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    #{o.orderCode} · {o.customerName || o.address.fullName}
                  </span>
                  <span className="text-slate-500">{o.status}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirm({ open: false, mode: 'single', orders: [] })}
                className="h-10 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirm.orders.some(isOrderActiveProtected)}
                onClick={handleConfirmDelete}
                className="h-10 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-bold text-xs cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
