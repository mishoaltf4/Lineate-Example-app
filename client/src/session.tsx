import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { api, ApiError, errorMessage, type Product, type User } from "./api.ts";
import { AuthModal, type AuthMode } from "./components/AuthModal.tsx";
import { useToast } from "./toast.tsx";

// ---------------------------------------------------------------------------
// The item a guest tried to add. Kept in sessionStorage so it survives the
// popup switching between Register and Sign in (and an accidental reload).
// ---------------------------------------------------------------------------
const PENDING_KEY = "pendingAddToCart";
interface PendingAdd {
  productId: number;
  name: string;
  quantity: number;
}
const pending = {
  save: (p: PendingAdd) => sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)),
  read: (): PendingAdd | null => {
    try {
      return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
    } catch {
      return null;
    }
  },
  clear: () => sessionStorage.removeItem(PENDING_KEY),
};

// ---------------------------------------------------------------------------

interface Session {
  user: User | null | undefined; // undefined while loading
  openAuth: (mode: AuthMode) => void;
  logout: () => Promise<void>;
  /** Adds to cart, or for guests remembers the item and opens the sign-up popup. */
  addToCart: (product: Pick<Product, "id" | "name">, quantity?: number) => void;
  isAdding: (productId: number) => boolean;
}

const SessionContext = createContext<Session | null>(null);

export const meQueryKey = ["me"] as const;
export const cartQueryKey = ["cart"] as const;

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [authReason, setAuthReason] = useState<string | null>(null);

  const me = useQuery({
    queryKey: meQueryKey,
    queryFn: () => api.me().catch((e) => (e instanceof ApiError && e.status === 401 ? null : Promise.reject(e))),
    staleTime: Infinity,
    retry: false,
  });

  const add = useMutation({
    mutationFn: ({ productId, quantity }: { productId: number; name: string; quantity: number }) =>
      api.addToCart(productId, quantity),
    onSuccess: (cart, vars) => {
      qc.setQueryData(cartQueryKey, cart);
      toast(`Added ${vars.quantity > 1 ? `${vars.quantity} × ` : ""}${vars.name} to your cart`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  const addToCart = useCallback<Session["addToCart"]>(
    (product, quantity = 1) => {
      if (!me.data) {
        pending.save({ productId: product.id, name: product.name, quantity });
        setAuthReason(`Create an account to add ${product.name} to your cart.`);
        setAuthMode("register");
        return;
      }
      add.mutate({ productId: product.id, name: product.name, quantity });
    },
    [me.data, add],
  );

  const onAuthenticated = useCallback(
    (user: User) => {
      qc.setQueryData(meQueryKey, user);
      qc.invalidateQueries({ queryKey: cartQueryKey });
      setAuthMode(null);
      setAuthReason(null);
      const item = pending.read();
      pending.clear();
      if (item) {
        add.mutate(item);
      } else {
        toast(`Welcome, ${user.name}`, "info");
      }
    },
    [qc, add, toast],
  );

  const closeAuth = useCallback(() => {
    pending.clear();
    setAuthMode(null);
    setAuthReason(null);
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    qc.setQueryData(meQueryKey, null);
    qc.removeQueries({ queryKey: cartQueryKey });
    qc.removeQueries({ queryKey: ["orders"] });
    toast("Signed out", "info");
  }, [qc, toast]);

  const value: Session = {
    user: me.isPending ? undefined : (me.data ?? null),
    openAuth: (mode) => {
      setAuthReason(null);
      setAuthMode(mode);
    },
    logout,
    addToCart,
    isAdding: (productId) => add.isPending && add.variables?.productId === productId,
  };

  return (
    <SessionContext.Provider value={value}>
      {children}
      {authMode && (
        <AuthModal
          mode={authMode}
          reason={authReason}
          onModeChange={setAuthMode}
          onClose={closeAuth}
          onAuthenticated={onAuthenticated}
        />
      )}
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** The signed-in user's cart; disabled for guests. */
export function useCart() {
  const { user } = useSession();
  return useQuery({ queryKey: cartQueryKey, queryFn: api.cart, enabled: !!user });
}
