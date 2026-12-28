import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, errorMessage } from "../api.ts";
import { ErrorState, Spinner, StatusBadge } from "../components/ui.tsx";
import { dateTime, money } from "../format.ts";

export function OrdersPage() {
  const orders = useQuery({ queryKey: ["orders"], queryFn: api.orders });

  if (orders.isPending) return <Spinner label="Loading your orders…" />;
  if (orders.isError) return <ErrorState message={errorMessage(orders.error)} onRetry={() => orders.refetch()} />;

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">My orders</h1>
      {orders.data.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm text-stone-600">You haven't placed any orders yet.</p>
          <Link to="/" className="btn-primary mt-6">
            Start shopping
          </Link>
        </div>
      ) : (
        <ul className="card divide-y divide-stone-200">
          {orders.data.map((o) => (
            <li key={o.id}>
              <Link to={`/orders/${o.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 hover:bg-stone-50">
                <span className="font-medium">Order #{o.id}</span>
                <span className="text-sm text-stone-600">{dateTime(o.createdAt)}</span>
                <span className="text-sm text-stone-600">
                  {o.items.reduce((n, i) => n + i.quantity, 0)} item(s)
                </span>
                <span className="ml-auto flex items-center gap-4">
                  <StatusBadge status={o.status} />
                  <span className="w-20 text-right font-semibold tabular-nums">{money(o.totalCents)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
