import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { Link, useNavigate } from "react-router";
import { api, errorMessage, shortagesOf } from "../api.ts";
import { ErrorState, Spinner } from "../components/ui.tsx";
import { money } from "../format.ts";
import { cartQueryKey, useCart } from "../session.tsx";
import { Summary } from "./CartPage.tsx";

export function CheckoutPage() {
  const cart = useCart();
  const qc = useQueryClient();
  const navigate = useNavigate();
  // One key per checkout visit: a double click or a retry after a network
  // error returns the same order instead of creating a second one.
  const idempotencyKey = useRef(crypto.randomUUID());

  const place = useMutation({
    mutationFn: () => api.createOrder(idempotencyKey.current),
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: cartQueryKey });
      qc.invalidateQueries({ queryKey: ["orders"] });
      navigate(`/orders/${order.id}`, { replace: true, state: { justPlaced: true } });
    },
    onError: () => qc.invalidateQueries({ queryKey: cartQueryKey }),
  });

  if (cart.isPending) return <Spinner />;
  if (cart.isError) return <ErrorState message={errorMessage(cart.error)} onRetry={() => cart.refetch()} />;
  if (cart.data.items.length === 0 && !place.isSuccess) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Nothing to check out</h1>
        <Link to="/" className="btn-primary mt-6">
          Browse products
        </Link>
      </div>
    );
  }

  const shortages = shortagesOf(place.error);

  return (
    <div>
      <Link to="/cart" className="text-sm text-stone-600 hover:text-stone-900">
        ← Back to cart
      </Link>
      <h1 className="mt-4 mb-6 text-2xl font-semibold tracking-tight">Review your order</h1>
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="card">
          <ul className="divide-y divide-stone-200">
            {cart.data.items.map((i) => (
              <li key={i.productId} className="flex items-center gap-4 p-4">
                <img src={i.imageUrl} alt="" className="h-14 w-20 rounded-md bg-stone-100 object-cover" />
                <div className="flex-1">
                  <p className="font-medium">{i.name}</p>
                  <p className="text-sm text-stone-600 tabular-nums">
                    {i.quantity} × {money(i.unitPriceCents)}
                  </p>
                </div>
                <p className="font-semibold tabular-nums">{money(i.lineTotalCents)}</p>
              </li>
            ))}
          </ul>
          <p className="border-t border-stone-200 p-4 text-xs text-stone-500">
            Prices and totals are calculated by the server. Placing the order doesn't reserve stock: items are
            secured when you pay on the next step.
          </p>
        </div>

        <aside className="space-y-4">
          <Summary cart={cart.data} />
          {place.isError && (
            <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {shortages.length > 0 ? (
                <>
                  <p className="font-medium">Stock changed while you were shopping:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {shortages.map((s) => (
                      <li key={s.productId}>
                        {s.name}: {s.available === 0 ? "sold out" : `only ${s.available} left`}
                      </li>
                    ))}
                  </ul>
                  <Link to="/cart" className="mt-2 inline-block font-medium underline">
                    Update your cart
                  </Link>
                </>
              ) : (
                errorMessage(place.error)
              )}
            </div>
          )}
          <button className="btn-primary w-full py-3" onClick={() => place.mutate()} disabled={place.isPending}>
            {place.isPending ? "Placing order…" : `Place order · ${money(cart.data.totalCents)}`}
          </button>
        </aside>
      </div>
    </div>
  );
}
