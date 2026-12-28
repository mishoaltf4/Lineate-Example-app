import { Link, NavLink, Outlet } from "react-router";
import { useCart, useSession } from "../session.tsx";

export function Layout() {
  const { user, openAuth, logout } = useSession();
  const cart = useCart();
  const count = cart.data?.itemCount ?? 0;

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? "text-brand-700" : "text-stone-600 hover:text-stone-900"}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link to="/" className="text-lg font-semibold tracking-tight">
            Hearth <span className="text-brand-700">&amp;</span> Co.
          </Link>
          <nav className="ml-4 hidden items-center sm:flex">
            <NavLink to="/" end className={navClass}>
              Shop
            </NavLink>
            {user && (
              <NavLink to="/orders" className={navClass}>
                My orders
              </NavLink>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {user === undefined ? null : user ? (
              <>
                <span className="hidden text-sm text-stone-600 md:inline">Hi, {user.name}</span>
                <button className="btn-ghost" onClick={logout}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button className="btn-ghost" onClick={() => openAuth("login")}>
                  Sign in
                </button>
                <button className="btn-secondary hidden sm:inline-flex" onClick={() => openAuth("register")}>
                  Register
                </button>
              </>
            )}
            <Link
              to="/cart"
              className="btn-primary relative"
              aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
            >
              <CartIcon />
              <span className="hidden sm:inline">Cart</span>
              {count > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-xs font-semibold text-stone-900">
                  {count}
                </span>
              )}
            </Link>
          </div>
        </div>
        {user && (
          <nav className="flex gap-1 border-t border-stone-100 px-2 sm:hidden">
            <NavLink to="/" end className={navClass}>
              Shop
            </NavLink>
            <NavLink to="/orders" className={navClass}>
              My orders
            </NavLink>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 py-6 text-center text-xs text-stone-500">
        Demo store. Payments are simulated; no card is charged.
      </footer>
    </div>
  );
}

function CartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6h15l-1.5 9h-12z" strokeLinejoin="round" />
      <path d="M6 6 5 3H2" strokeLinecap="round" />
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
    </svg>
  );
}
