import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router";
import { api, ApiError, errorMessage, shortagesOf, type Order } from "../api.ts";
import { ErrorState, Spinner, StatusBadge } from "../components/ui.tsx";
import { dateTime, money } from "../format.ts";
import { useToast } from "../toast.tsx";

export function OrderPage() {
  const id = Number(useParams().id);
  const location = useLocation();
  const justPlaced = (location.state as { justPlaced?: boolean } | null)?.justPlaced;
  const qc = useQueryClient();
  const toast = useToast();

  const order = useQuery({ queryKey: ["orders", id], queryFn: () => api.order(id) });

  const onChanged = (o: Order) => {
    qc.setQueryData(["orders", id], o);
    qc.invalidateQueries({ queryKey: ["orders"], exact: true });
    // Stock changed: refresh what the catalog shows.
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["product"] });
  };

  const pay = useMutation({
    mutationFn: () => api.payOrder(id),
    onSuccess: (o) => {
      onChanged(o);
      toast("Payment received. Thank you!");
    },
    onError: () => qc.invalidateQueries({ queryKey: ["orders", id] }),
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelOrder(id),
    onSuccess: (o) => {
      onChanged(o);
      toast("Order cancelled", "info");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  if (order.isPending) return <Spinner />;
  if (order.isError) {
    const missing = order.error instanceof ApiError && order.error.status === 404;
    return <ErrorState message={missing ? "Order not found." : errorMessage(order.error)} />;
  }

  const o = order.data;
  const shortages = shortagesOf(pay.error);
  const canCancel = o.status === "PENDING" || o.status === "PAID";
  const busy = pay.isPending || cancel.isPending;

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/orders" className="text-sm text-stone-600 hover:text-stone-900">
        ← All orders
      </Link>

      {justPlaced && o.status === "PENDING" && (
        <div className="mt-4 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-800">
          Order placed. Pay now to secure your items.
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Order #{o.id}</h1>
        <StatusBadge status={o.status} />
      </div>
      <p className="mt-1 text-sm text-stone-600">Placed {dateTime(o.createdAt)}</p>

      <div className="card mt-6">
        <ul className="divide-y divide-stone-200">
          {o.items.map((i) => (
            <li key={i.productId} className="flex items-center justify-between gap-4 p-4">
              <div>
                <Link to={`/products/${i.productId}`} className="font-medium hover:text-brand-700">
                  {i.name}
                </Link>
                <p className="text-sm text-stone-600 tabular-nums">
                  {i.quantity} × {money(i.unitPriceCents)}
                </p>
              </div>
              <p className="font-semibold tabular-nums">{money(i.lineTotalCents)}</p>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t border-stone-200 p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-stone-600">Subtotal</dt>
            <dd className="tabular-nums">{money(o.subtotalCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-stone-600">Shipping</dt>
            <dd className="tabular-nums">{o.shippingCents === 0 ? "Free" : money(o.shippingCents)}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{money(o.totalCents)}</dd>
          </div>
        </dl>
      </div>

      {pay.isError && (
        <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          {shortages.length > 0 ? (
            <>
              <p className="font-medium">Payment not taken. Someone bought these first:</p>
              <ul className="mt-1 list-disc pl-5">
                {shortages.map((s) => (
                  <li key={s.productId}>
                    {s.name}: you ordered {s.requested}, {s.available === 0 ? "none left" : `only ${s.available} left`}
                  </li>
                ))}
              </ul>
              <p className="mt-2">You can cancel this order and place a new one.</p>
            </>
          ) : (
            errorMessage(pay.error)
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {o.status === "PENDING" && (
          <button className="btn-primary px-6" onClick={() => pay.mutate()} disabled={busy}>
            {pay.isPending ? "Processing payment…" : `Pay ${money(o.totalCents)}`}
          </button>
        )}
        {canCancel && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Cancel order #${o.id}?`)) cancel.mutate();
            }}
          >
            {cancel.isPending ? "Cancelling…" : "Cancel order"}
          </button>
        )}
      </div>
      {o.status === "PENDING" && <p className="mt-2 text-xs text-stone-500">Simulated payment: no card is needed or charged.</p>}

      <Timeline order={o} />
    </div>
  );
}

function Timeline({ order }: { order: Order }) {
  const steps: [string, string | null][] = [
    ["Placed", order.createdAt],
    ["Paid", order.paidAt],
    ["Shipped", order.shippedAt],
    ["Delivered", order.deliveredAt],
  ];
  if (order.cancelledAt) steps.push(["Cancelled", order.cancelledAt]);
  return (
    <ol className="mt-8 space-y-2 text-sm">
      {steps
        .filter(([, at]) => at)
        .map(([label, at]) => (
          <li key={label} className="flex gap-3">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />
            <span className="w-20 font-medium">{label}</span>
            <span className="text-stone-600">{dateTime(at!)}</span>
          </li>
        ))}
    </ol>
  );
}
