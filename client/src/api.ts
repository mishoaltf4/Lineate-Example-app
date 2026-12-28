// Thin typed wrapper around the Express API. All requests go to /api on the
// same origin (proxied by Vite), so the httpOnly auth cookie is sent automatically.

export interface User {
  id: number;
  email: string;
  name: string;
  role: "CUSTOMER" | "ADMIN";
}

export interface Product {
  id: number;
  name: string;
  description: string;
  imageUrl: string;
  priceCents: number;
  stock: number;
}

export interface CartLine {
  productId: number;
  name: string;
  imageUrl: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  stock: number;
  exceedsStock: boolean;
}

export interface Cart {
  items: CartLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  freeShippingThresholdCents: number;
}

export type OrderStatus = "PENDING" | "PAID" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export interface Order {
  id: number;
  status: OrderStatus;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  createdAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  items: { productId: number; name: string; unitPriceCents: number; quantity: number; lineTotalCents: number }[];
}

export interface StockShortage {
  productId: number;
  name: string;
  requested: number;
  available: number;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }

  /** Field -> message, from a server VALIDATION_ERROR. */
  fieldErrors(): Record<string, string> {
    if (this.code !== "VALIDATION_ERROR" || !Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const issue of this.details as { path?: unknown[]; message?: string }[]) {
      const field = String(issue.path?.[0] ?? "");
      if (field && issue.message && !out[field]) out[field] = issue.message;
    }
    return out;
  }
}

async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the server. Is the API running?");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error;
    throw new ApiError(res.status, err?.code ?? "HTTP_ERROR", err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: User }>("GET", "/auth/me").then((r) => r.user),
  register: (body: { name: string; email: string; password: string }) =>
    request<{ user: User }>("POST", "/auth/register", body).then((r) => r.user),
  login: (body: { email: string; password: string }) =>
    request<{ user: User }>("POST", "/auth/login", body).then((r) => r.user),
  logout: () => request<void>("POST", "/auth/logout"),

  products: (search?: string) =>
    request<{ products: Product[] }>("GET", `/products${search ? `?search=${encodeURIComponent(search)}` : ""}`).then(
      (r) => r.products,
    ),
  product: (id: number) => request<{ product: Product }>("GET", `/products/${id}`).then((r) => r.product),

  cart: () => request<{ cart: Cart }>("GET", "/cart").then((r) => r.cart),
  addToCart: (productId: number, quantity: number) =>
    request<{ cart: Cart }>("POST", "/cart/items", { productId, quantity }).then((r) => r.cart),
  setQuantity: (productId: number, quantity: number) =>
    request<{ cart: Cart }>("PATCH", `/cart/items/${productId}`, { quantity }).then((r) => r.cart),
  removeFromCart: (productId: number) =>
    request<{ cart: Cart }>("DELETE", `/cart/items/${productId}`).then((r) => r.cart),

  createOrder: (idempotencyKey: string) =>
    request<{ order: Order }>("POST", "/orders", undefined, { "Idempotency-Key": idempotencyKey }).then((r) => r.order),
  orders: () => request<{ orders: Order[] }>("GET", "/orders").then((r) => r.orders),
  order: (id: number) => request<{ order: Order }>("GET", `/orders/${id}`).then((r) => r.order),
  payOrder: (id: number) => request<{ order: Order }>("POST", `/orders/${id}/pay`).then((r) => r.order),
  cancelOrder: (id: number) => request<{ order: Order }>("POST", `/orders/${id}/cancel`).then((r) => r.order),
};

export function shortagesOf(err: unknown): StockShortage[] {
  if (err instanceof ApiError && err.code === "INSUFFICIENT_STOCK") {
    return ((err.details as { shortages?: StockShortage[] })?.shortages ?? []) as StockShortage[];
  }
  return [];
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong";
}
