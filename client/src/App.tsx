import type { ReactNode } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { Spinner } from "./components/ui.tsx";
import { CartPage } from "./pages/CartPage.tsx";
import { CatalogPage } from "./pages/CatalogPage.tsx";
import { CheckoutPage } from "./pages/CheckoutPage.tsx";
import { OrderPage } from "./pages/OrderPage.tsx";
import { OrdersPage } from "./pages/OrdersPage.tsx";
import { ProductPage } from "./pages/ProductPage.tsx";
import { SessionProvider, useSession } from "./session.tsx";

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<CatalogPage />} />
            <Route path="products/:id" element={<ProductPage />} />
            <Route path="cart" element={<SignedIn what="your cart"><CartPage /></SignedIn>} />
            <Route path="checkout" element={<SignedIn what="checkout"><CheckoutPage /></SignedIn>} />
            <Route path="orders" element={<SignedIn what="your orders"><OrdersPage /></SignedIn>} />
            <Route path="orders/:id" element={<SignedIn what="this order"><OrderPage /></SignedIn>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}

/** Guests see a sign-in prompt instead of a page that needs an account. */
function SignedIn({ what, children }: { what: string; children: ReactNode }) {
  const { user, openAuth } = useSession();
  if (user === undefined) return <Spinner />;
  if (user) return <>{children}</>;
  return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <h1 className="text-lg font-semibold">Sign in to see {what}</h1>
      <p className="mt-2 text-sm text-stone-600">You can browse the shop as a guest. An account is needed for a cart and orders.</p>
      <div className="mt-6 flex justify-center gap-3">
        <button className="btn-primary" onClick={() => openAuth("register")}>
          Create account
        </button>
        <button className="btn-secondary" onClick={() => openAuth("login")}>
          Sign in
        </button>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link to="/" className="btn-secondary mt-6">
        Back to the shop
      </Link>
    </div>
  );
}
