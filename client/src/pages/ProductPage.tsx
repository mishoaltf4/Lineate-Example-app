import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, ApiError, errorMessage } from "../api.ts";
import { ErrorState, QuantityStepper, Spinner, StockBadge } from "../components/ui.tsx";
import { money } from "../format.ts";
import { useCart, useSession } from "../session.tsx";

export function ProductPage() {
  const id = Number(useParams().id);
  const { addToCart, isAdding } = useSession();
  const cart = useCart();
  const [quantity, setQuantity] = useState(1);

  const product = useQuery({
    queryKey: ["product", id],
    queryFn: () => api.product(id),
    enabled: Number.isInteger(id) && id > 0,
  });

  if (product.isPending) return <Spinner />;
  if (product.isError) {
    const missing = product.error instanceof ApiError && product.error.status === 404;
    return <ErrorState message={missing ? "This product doesn't exist." : errorMessage(product.error)} />;
  }

  const p = product.data;
  const inCart = cart.data?.items.find((i) => i.productId === p.id)?.quantity ?? 0;
  const canAdd = Math.max(0, p.stock - inCart);

  return (
    <div>
      <Link to="/" className="text-sm text-stone-600 hover:text-stone-900">
        ← Back to the shop
      </Link>
      <div className="mt-6 grid gap-10 md:grid-cols-2">
        <img src={p.imageUrl} alt={p.name} className="aspect-[3/2] w-full rounded-xl bg-stone-100 object-cover" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{money(p.priceCents)}</p>
          <div className="mt-3">
            <StockBadge stock={p.stock} />
          </div>
          <p className="mt-6 leading-relaxed text-stone-700">{p.description}</p>

          {p.stock > 0 && (
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <QuantityStepper
                label="Quantity"
                value={Math.min(quantity, Math.max(1, canAdd))}
                max={Math.max(1, canAdd)}
                onChange={setQuantity}
                disabled={canAdd === 0}
              />
              <button
                className="btn-primary px-6"
                disabled={canAdd === 0 || isAdding(p.id)}
                onClick={() => {
                  addToCart(p, Math.min(quantity, canAdd));
                  setQuantity(1);
                }}
              >
                {isAdding(p.id) ? "Adding…" : "Add to cart"}
              </button>
            </div>
          )}
          {inCart > 0 && (
            <p className="mt-3 text-sm text-stone-600">
              {inCart} already in your cart.{canAdd === 0 && " That's all we have."}{" "}
              <Link to="/cart" className="font-medium text-brand-700 hover:underline">
                View cart
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
