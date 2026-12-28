import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, errorMessage, type Product } from "../api.ts";
import { ErrorState, Spinner, StockBadge } from "../components/ui.tsx";
import { money } from "../format.ts";
import { useSession } from "../session.tsx";

export function CatalogPage() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const products = useQuery({
    queryKey: ["products", debounced],
    queryFn: () => api.products(debounced || undefined),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Home goods, made to last</h1>
          <p className="mt-1 text-sm text-stone-600">Free shipping on orders over $50.</p>
        </div>
        <input
          type="search"
          className="input sm:max-w-xs"
          placeholder="Search products"
          aria-label="Search products"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {products.isPending ? (
        <Spinner label="Loading products…" />
      ) : products.isError ? (
        <ErrorState message={errorMessage(products.error)} onRetry={() => products.refetch()} />
      ) : products.data.length === 0 ? (
        <p className="py-16 text-center text-sm text-stone-500">No products match “{debounced}”.</p>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.data.map((p) => (
            <li key={p.id}>
              <ProductCard product={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProductCard({ product }: { product: Product }) {
  const { addToCart, isAdding } = useSession();
  const soldOut = product.stock === 0;

  return (
    <article className="card group flex h-full flex-col overflow-hidden">
      <Link to={`/products/${product.id}`} className="block aspect-[3/2] overflow-hidden bg-stone-100">
        <img
          src={product.imageUrl}
          alt=""
          loading="lazy"
          className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${soldOut ? "opacity-60 grayscale" : ""}`}
        />
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-medium leading-snug">
            <Link to={`/products/${product.id}`} className="hover:text-brand-700">
              {product.name}
            </Link>
          </h2>
          <p className="shrink-0 font-semibold tabular-nums">{money(product.priceCents)}</p>
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-stone-600">{product.description}</p>
        <div className="mt-auto flex items-center justify-between pt-4">
          <StockBadge stock={product.stock} />
          <button
            className="btn-primary"
            disabled={soldOut || isAdding(product.id)}
            onClick={() => addToCart(product)}
          >
            {isAdding(product.id) ? "Adding…" : soldOut ? "Sold out" : "Add to cart"}
          </button>
        </div>
      </div>
    </article>
  );
}
