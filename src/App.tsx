import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, hydrateNativeSession, triggerNativeShare } from './lib/api';
import {
  configureNativeAndroidBars,
  hideNativeSplashScreen,
  registerAndroidHardwareBack,
} from './lib/capacitor';
import {
  Address,
  AppScreen,
  CartItem,
  CartSummary,
  MembershipPlan,
  MembershipPurchase,
  NotificationItem,
  Offer,
  Order,
  PaymentSettings,
  Product,
  Reel,
  ShareSheetPayload,
  User,
} from './types';
import { AdminDashboard } from './components/AdminDashboard';
import { BottomNav } from './components/BottomNav';
import { CartScreen } from './components/CartScreen';
import { CategoriesScreen } from './components/CategoriesScreen';
import { CheckoutModal } from './components/CheckoutModal';
import { DeliveryDashboard } from './components/DeliveryDashboard';
import { HomeScreen } from './components/HomeScreen';
import { LoginScreen } from './components/LoginScreen';
import { NativeShareSheetModal } from './components/NativeShareSheetModal';
import { OrdersScreen } from './components/OrdersScreen';
import { ProductDetailScreen } from './components/ProductDetailScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { ReelsScreen } from './components/ReelsScreen';
import { SplashScreen } from './components/SplashScreen';
import { AndroidAppModal, OfflineIndicator } from './components/AndroidAppModal';

const EMPTY_SUMMARY: CartSummary = {
  subtotal: 0,
  mrpSavings: 0,
  membershipDiscount: 0,
  totalSavings: 0,
  deliveryFee: 0,
  totalAmount: 0,
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [screen, setScreen] = useState<AppScreen>('home');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [reels, setReels] = useState<Reel[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [activePlan, setActivePlan] = useState<MembershipPlan | null>(null);
  const [pendingMembership, setPendingMembership] = useState<MembershipPurchase | null>(null);

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartSummary, setCartSummary] = useState<CartSummary>(EMPTY_SUMMARY);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);

  const [checkoutState, setCheckoutState] = useState<{
    open: boolean;
    buyNowItem: { product: Product; selectedColor: string; selectedSize: string; quantity: number } | null;
  }>({ open: false, buyNowItem: null });

  const [shareFallback, setShareFallback] = useState<ShareSheetPayload | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [toast, setToast] = useState<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }, []);

  const loadPublicData = useCallback(async () => {
    const [prodRes, offerRes, reelRes, notifRes, payRes, memRes] = await Promise.all([
      apiFetch<{ products: Product[] }>('/api/products'),
      apiFetch<{ offers: Offer[] }>('/api/offers'),
      apiFetch<{ reels: Reel[] }>('/api/reels'),
      apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
      apiFetch<{ settings: PaymentSettings }>('/api/payment-settings'),
      apiFetch<{
        plans: MembershipPlan[];
        myPlan: MembershipPlan | null;
        pendingPurchase: MembershipPurchase | null;
      }>('/api/membership/plans'),
    ]);
    setProducts(prodRes.products);
    setOffers(offerRes.offers);
    setReels(reelRes.reels);
    setNotifications(notifRes.notifications);
    setPaymentSettings(payRes.settings);
    setMembershipPlans(memRes.plans);
    setActivePlan(memRes.myPlan);
    setPendingMembership(memRes.pendingPurchase);
    return prodRes.products;
  }, []);

  const loadUserData = useCallback(async () => {
    const [cartRes, wishRes, ordRes, addrRes, notifRes, reelRes, memRes, payRes] = await Promise.all([
      apiFetch<{ items: CartItem[]; summary: CartSummary }>('/api/cart'),
      apiFetch<{ products: Product[] }>('/api/wishlist'),
      apiFetch<{ orders: Order[] }>('/api/orders'),
      apiFetch<{ addresses: Address[] }>('/api/addresses'),
      apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
      apiFetch<{ reels: Reel[] }>('/api/reels'),
      apiFetch<{
        plans: MembershipPlan[];
        myPlan: MembershipPlan | null;
        pendingPurchase: MembershipPurchase | null;
      }>('/api/membership/plans'),
      apiFetch<{ settings: PaymentSettings }>('/api/payment-settings'),
    ]);
    setCartItems(cartRes.items);
    setCartSummary(cartRes.summary);
    setWishlistProducts(wishRes.products);
    setOrders(ordRes.orders);
    setAddresses(addrRes.addresses);
    setNotifications(notifRes.notifications);
    setReels(reelRes.reels);
    setMembershipPlans(memRes.plans);
    setActivePlan(memRes.myPlan);
    setPendingMembership(memRes.pendingPurchase);
    setPaymentSettings(payRes.settings);
  }, []);

  useEffect(() => {
    let active = true;
    configureNativeAndroidBars().catch(() => {});
    const boot = async () => {
      try {
        await hydrateNativeSession();
        const [meRes, loadedProducts] = await Promise.all([
          apiFetch<{ user: User | null }>('/api/auth/me'),
          loadPublicData(),
        ]);
        if (!active) return;
        setUser(meRes.user);
        if (meRes.user && meRes.user.role === 'customer') {
          await loadUserData();
        }
        // Deep link support for shared product links
        const params = new URLSearchParams(window.location.search);
        const prodId = Number(params.get('product'));
        if (prodId > 0) {
          const found = loadedProducts.find((p) => p.id === prodId);
          if (found) {
            setActiveProduct(found);
            setScreen('product');
          }
        } else if (params.get('tab') === 'reels') {
          setScreen('reels');
        }
      } catch {
        // ignore startup network blip
      } finally {
        setTimeout(() => {
          if (active) {
            setBooting(false);
            hideNativeSplashScreen().catch(() => {});
          }
        }, 850);
      }
    };
    boot();
    return () => {
      active = false;
    };
  }, [loadPublicData, loadUserData]);

  const backHandlerRef = useRef<() => boolean>(() => false);
  backHandlerRef.current = () => {
    if (installModalOpen) {
      setInstallModalOpen(false);
      return true;
    }
    if (shareFallback) {
      setShareFallback(null);
      return true;
    }
    if (checkoutState.open) {
      setCheckoutState({ open: false, buyNowItem: null });
      return true;
    }
    if (screen === 'product') {
      setScreen('home');
      return true;
    }
    if (screen === 'orders') {
      setScreen('profile');
      return true;
    }
    if (screen !== 'home' && user?.role !== 'admin' && user?.role !== 'delivery') {
      setScreen('home');
      return true;
    }
    return false;
  };

  useEffect(() => {
    return registerAndroidHardwareBack(() => backHandlerRef.current());
  }, []);

  // Real-time sync between Admin and Customer apps (focus + 5s visibility polling)
  useEffect(() => {
    const syncNow = () => {
      if (user?.role === 'customer') {
        apiFetch<{ user: User | null }>('/api/auth/me')
          .then((res) => {
            if (res.user) setUser(res.user);
          })
          .catch(() => {});
        loadUserData().catch(() => {});
      } else if (!user) {
        loadPublicData().catch(() => {});
      }
    };
    window.addEventListener('focus', syncNow);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    }, 5000);
    return () => {
      window.removeEventListener('focus', syncNow);
      clearInterval(timer);
    };
  }, [user?.id, user?.role, loadUserData, loadPublicData]);

  const wishlistIds = useMemo(() => new Set(wishlistProducts.map((p) => p.id)), [wishlistProducts]);
  const cartCount = useMemo(() => cartItems.reduce((sum, it) => sum + it.quantity, 0), [cartItems]);

  const handleAuthSuccess = async (authedUser: User) => {
    setUser(authedUser);
    if (authedUser.role === 'customer') {
      await loadUserData();
      setScreen('home');
      showToast(`Welcome back, ${authedUser.name}!`);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setCartItems([]);
    setCartSummary(EMPTY_SUMMARY);
    setWishlistProducts([]);
    setOrders([]);
    setAddresses([]);
    setActivePlan(null);
    setPendingMembership(null);
    setScreen('login');
  };

  const handleToggleWishlist = async (productId: number) => {
    if (!user) {
      showToast('Please sign in to save items to Wishlist.');
      setScreen('login');
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean }>('/api/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ productId }),
      });
      const wishRes = await apiFetch<{ products: Product[] }>('/api/wishlist');
      setWishlistProducts(wishRes.products);
      showToast(res.liked ? 'Added to My Likes' : 'Removed from My Likes');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Wishlist update failed.');
    }
  };

  const handleAddToCart = async (product: Product, color: string, size: string) => {
    if (!user) {
      showToast('Sign in to add items to your Cart.');
      setScreen('login');
      return;
    }
    try {
      await apiFetch('/api/cart', {
        method: 'POST',
        body: JSON.stringify({
          productId: product.id,
          quantity: 1,
          selectedColor: color,
          selectedSize: size,
        }),
      });
      const cartRes = await apiFetch<{ items: CartItem[]; summary: CartSummary }>('/api/cart');
      setCartItems(cartRes.items);
      setCartSummary(cartRes.summary);
      showToast('Added to Cart!');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not add to cart.');
    }
  };

  const handleBuyNow = (product: Product, color: string, size: string) => {
    if (!user) {
      showToast('Sign in to complete your purchase.');
      setScreen('login');
      return;
    }
    loadPublicData().catch(() => {});
    setCheckoutState({
      open: true,
      buyNowItem: { product, selectedColor: color, selectedSize: size, quantity: 1 },
    });
  };

  const handleCartQty = async (itemId: number, quantity: number) => {
    await apiFetch(`/api/cart/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
    const cartRes = await apiFetch<{ items: CartItem[]; summary: CartSummary }>('/api/cart');
    setCartItems(cartRes.items);
    setCartSummary(cartRes.summary);
  };

  const handleCartSelect = async (itemId: number, selected: boolean) => {
    await apiFetch(`/api/cart/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ selected }),
    });
    const cartRes = await apiFetch<{ items: CartItem[]; summary: CartSummary }>('/api/cart');
    setCartItems(cartRes.items);
    setCartSummary(cartRes.summary);
  };

  const handleClearCartSelected = async () => {
    await apiFetch('/api/cart?selected=1', { method: 'DELETE' });
    const cartRes = await apiFetch<{ items: CartItem[]; summary: CartSummary }>('/api/cart');
    setCartItems(cartRes.items);
    setCartSummary(cartRes.summary);
    showToast('Selected items removed from cart.');
  };

  const handleShareProduct = (product: Product) => {
    const shareUrl = `${window.location.origin}/?product=${product.id}`;
    triggerNativeShare(
      {
        title: `${product.title} — NIMO`,
        text: `Check out ${product.title} for ₹${product.price} (${product.discountPct}% OFF) on NIMO!`,
        url: shareUrl,
      },
      setShareFallback
    );
  };

  const handleToggleReelLike = async (reelId: number) => {
    if (!user) {
      showToast('Sign in to like Product Reels.');
      setScreen('login');
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/reels/${reelId}/like`, {
        method: 'POST',
      });
      setReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, likedByMe: res.liked, likesCount: res.likesCount } : r))
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to like reel.');
    }
  };

  const handleShareReel = (reel: Reel) => {
    const shareUrl = `${window.location.origin}/?product=${reel.productId}`;
    triggerNativeShare(
      {
        title: `${reel.title} — NIMO Reels`,
        text: `${reel.caption} Shop now at ₹${reel.product.price}!`,
        url: shareUrl,
      },
      setShareFallback
    );
    apiFetch<{ sharesCount: number }>(`/api/reels/${reel.id}/share`, { method: 'POST' })
      .then((res) => {
        setReels((prev) => prev.map((r) => (r.id === reel.id ? { ...r, sharesCount: res.sharesCount } : r)));
      })
      .catch(() => {
        // ignore
      });
  };

  const handleMarkNotificationsRead = () => {
    if (!user) return;
    apiFetch('/api/notifications/read-all', { method: 'POST' })
      .then(() => setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true }))))
      .catch(() => {
        // ignore
      });
  };

  if (booting) {
    return (
      <div className="w-full max-w-[440px] mx-auto min-h-dvh shadow-2xl overflow-hidden">
        <SplashScreen />
      </div>
    );
  }

  // Strict Role Isolation: Admin and Delivery Partners see ONLY their dedicated portals
  if (user?.role === 'admin') {
    return (
      <AdminDashboard
        user={user}
        onLogout={handleLogout}
        onCatalogChanged={() => {
          loadPublicData();
        }}
      />
    );
  }

  if (user?.role === 'delivery') {
    return <DeliveryDashboard user={user} onLogout={handleLogout} />;
  }

  if (screen === 'login') {
    return (
      <div className="w-full max-w-[440px] mx-auto min-h-dvh shadow-2xl overflow-hidden">
        <OfflineIndicator />
        <LoginScreen
          onSuccess={handleAuthSuccess}
          onBack={() => setScreen('home')}
          onOpenInstallApp={() => setInstallModalOpen(true)}
        />
        <AndroidAppModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
      </div>
    );
  }

  const showBottomNav =
    screen === 'home' ||
    screen === 'categories' ||
    screen === 'reels' ||
    screen === 'orders' ||
    screen === 'profile';

  return (
    <div className="w-full max-w-[440px] mx-auto min-h-dvh bg-[#F5F7FB] shadow-2xl flex flex-col relative">
      <OfflineIndicator />
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {screen === 'home' && (
        <HomeScreen
          user={user}
          products={products}
          offers={offers}
          wishlistIds={wishlistIds}
          cartCount={cartCount}
          notifications={notifications}
          onOpenProduct={(p) => {
            setActiveProduct(p);
            setScreen('product');
          }}
          onToggleWishlist={handleToggleWishlist}
          onNavigate={setScreen}
          onSelectCategory={setSelectedCategory}
          onOpenLogin={() => setScreen('login')}
          onMarkNotificationsRead={handleMarkNotificationsRead}
          onOpenInstallApp={() => setInstallModalOpen(true)}
        />
      )}

      {screen === 'categories' && (
        <CategoriesScreen
          products={products}
          selectedCategory={selectedCategory}
          wishlistIds={wishlistIds}
          cartCount={cartCount}
          onSelectCategory={setSelectedCategory}
          onOpenProduct={(p) => {
            setActiveProduct(p);
            setScreen('product');
          }}
          onToggleWishlist={handleToggleWishlist}
          onNavigate={setScreen}
        />
      )}

      {screen === 'reels' && (
        <ReelsScreen
          reels={reels}
          products={products}
          onToggleLike={handleToggleReelLike}
          onShareReel={handleShareReel}
          onOpenProduct={(p) => {
            setActiveProduct(p);
            setScreen('product');
          }}
          onQuickAddCart={(p) => handleAddToCart(p, p.colors[0] || 'Default', p.sizes[0] || 'M')}
        />
      )}

      {screen === 'product' && activeProduct && (
        <ProductDetailScreen
          product={activeProduct}
          offers={offers}
          liked={wishlistIds.has(activeProduct.id)}
          onBack={() => setScreen('home')}
          onToggleWishlist={handleToggleWishlist}
          onShare={handleShareProduct}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
        />
      )}

      {screen === 'cart' && (
        <CartScreen
          user={user}
          items={cartItems}
          summary={cartSummary}
          activePlan={activePlan}
          onBack={() => setScreen('home')}
          onUpdateQty={handleCartQty}
          onToggleSelect={handleCartSelect}
          onClearSelected={handleClearCartSelected}
          onProceedToBuy={() => {
            loadPublicData().catch(() => {});
            setCheckoutState({ open: true, buyNowItem: null });
          }}
          onOpenLogin={() => setScreen('login')}
          onBrowseProducts={() => setScreen('home')}
        />
      )}

      {screen === 'orders' && (
        <OrdersScreen
          user={user}
          orders={orders}
          onBack={() => setScreen('profile')}
          onOpenLogin={() => setScreen('login')}
          onShopNow={() => setScreen('home')}
          onOrderUpdated={(updatedOrder) => {
            setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
            showToast('UTR submitted for verification!');
          }}
        />
      )}

      {screen === 'profile' && (
        <ProfileScreen
          user={user}
          addresses={addresses}
          wishlistProducts={wishlistProducts}
          offers={offers}
          membershipPlans={membershipPlans}
          activePlan={activePlan}
          pendingPurchase={pendingMembership}
          paymentSettings={paymentSettings}
          onBack={() => setScreen('home')}
          onOpenOrders={() => setScreen('orders')}
          onOpenProduct={(p) => {
            setActiveProduct(p);
            setScreen('product');
          }}
          onToggleWishlist={handleToggleWishlist}
          onOpenLogin={() => setScreen('login')}
          onUserUpdated={setUser}
          onMembershipChanged={loadUserData}
          onAddressesChanged={loadUserData}
          onLogout={handleLogout}
          onOpenInstallApp={() => setInstallModalOpen(true)}
        />
      )}

      {showBottomNav && (
        <BottomNav activeScreen={screen} cartCount={cartCount} onNavigate={setScreen} />
      )}

      {checkoutState.open && user && (
        <CheckoutModal
          user={user}
          addresses={addresses}
          offers={offers}
          cartSubtotal={cartSummary.subtotal}
          buyNowItem={checkoutState.buyNowItem}
          paymentSettings={paymentSettings}
          activePlan={activePlan}
          onClose={() => setCheckoutState({ open: false, buyNowItem: null })}
          onAddressAdded={loadUserData}
          onOrderSuccess={async (order) => {
            setCheckoutState({ open: false, buyNowItem: null });
            await loadUserData();
            await loadPublicData();
            setScreen('orders');
            showToast(
              order.status === 'Order Confirm'
                ? `Order #${order.orderCode} Confirmed!`
                : `Order #${order.orderCode} · ${order.paymentStatus}`
            );
          }}
        />
      )}

      {shareFallback && (
        <NativeShareSheetModal
          payload={shareFallback}
          onClose={() => setShareFallback(null)}
        />
      )}

      <AndroidAppModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
    </div>
  );
}
