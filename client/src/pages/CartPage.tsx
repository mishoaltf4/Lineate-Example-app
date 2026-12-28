import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, errorMessage, type Cart, type CartLine } from "../api.ts";
import { ErrorState, QuantityStepper, Spinner } from "../components/ui.tsx";
import { money } from "../format.ts";
import { cartQueryKey, useCart } from "../session.tsx";
import { useToast } from "../toast.tsx";

export function CartPage() {
  const cart = useCart();

  if (cart.isPending) return <Spinner label="Loading your cart…" />;
  if (cart.isError) return <ErrorState message={errorMessage(cart.error)} onRetry={() => cart.refetch()} />;

  const c = cart.data;
  if (c.items.length === 0) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Your cart is empty</h1>
        <Link to="/" className="btn-primary mt-6">
          Browse products
        </Link>
      </div>
    );
  }

  const blocked = c.items.some((i) => i.exceedsStock || i.stock === 0);

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Your cart</h1>
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <ul className="card divide-y divide-stone-200 self-start">
          {c.items.map((line) => (
            <CartRow key={line.productId} line={line} />
          ))}
        </ul>
        <aside className="space-y-4">
          <Summary cart={c} />
          {blocked && (
            <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Some items have less stock than your cart holds. Lower the quantity to continue.
            </p>
          )}
          {blocked ? (
            <button className="btn-primary w-full" disabled>
              Go to checkout
            </button>
          ) : (
            <Link to="/checkout" className="btn-primary w-full">
              Go to checkout
            </Link>
          )}
          <Link to="/" className="btn-ghost w-full">
            Continue shopping
          </Link>
        </aside>
      </div>
    </div>
  );
}

function CartRow({ line }: { line: CartLine }) {
  const qc = useQueryClient();
  const toast = useToast();
  const onDone = (cart: Cart) => qc.setQueryData(cartQueryKey, cart);
  const onError = (err: unknown) => {
    toast(errorMessage(err), "error");
    qc.invalidateQueries({ queryKey: cartQueryKey });
  };

  const update = useMutation({ mutationFn: (q: number) => api.setQuantity(line.productId, q), onSuccess: onDone, onError });
  const remove = useMutation({ mutationFn: () => api.removeFromCart(line.productId), onSuccess: onDone, onError });
  const busy = update.isPending || remove.isPending;

  return (
    <li className={`flex gap-4 p-4 ${busy ? "opacity-60" : ""}`}>
      <Link to={`/products/${line.productId}`} className="shrink-0">
        <img src={line.imageUrl} alt="" className="h-16 w-20 rounded-lg bg-stone-100 object-cover sm:h-20 sm:w-28" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <Link to={`/products/${line.productId}`} className="font-medium hover:text-brand-700">
            {line.name}
          </Link>
          <p className="text-sm text-stone-600 tabular-nums">{money(line.unitPriceCents)} each</p>
          {line.stock === 0 ? (
            <p className="mt-1 text-sm font-medium text-red-700">Now out of stock. Please remove it.</p>
          ) : (
            line.exceedsStock && <p className="mt-1 text-sm font-medium text-amber-700">Only {line.stock} left in stock</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <QuantityStepper
            label={`Quantity of ${line.name}`}
            value={line.quantity}
            max={Math.max(line.quantity > line.stock ? line.quantity : line.stock, 1)}
            onChange={(q) => update.mutate(q)}
            disabled={busy || line.stock === 0}
          />
          <p className="w-20 text-right font-semibold tabular-nums">{money(line.lineTotalCents)}</p>
          <button className="btn-ghost px-2 text-sm" onClick={() => remove.mutate()} disabled={busy} aria-label={`Remove ${line.name}`}>
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}

export function Summary({ cart }: { cart: Cart }) {
  const toFree = cart.freeShippingThresholdCents - cart.subtotalCents;
  return (
    <div className="card p-5">
      <h2 className="mb-4 font-semibold">Order summary</h2>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-stone-600">Subtotal ({cart.itemCount} item{cart.itemCount === 1 ? "" : "s"})</dt>
          <dd className="tabular-nums">{money(cart.subtotalCents)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-stone-600">Shipping</dt>
          <dd className="tabular-nums">{cart.shippingCents === 0 ? "Free" : money(cart.shippingCents)}</dd>
        </div>
        <div className="flex justify-between border-t border-stone-200 pt-3 text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{money(cart.totalCents)}</dd>
        </div>
      </dl>
      {toFree > 0 && cart.subtotalCents > 0 && (
        <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">
          Add {money(toFree)} more for free shipping.
        </p>
      )}
    </div>
  );
}
