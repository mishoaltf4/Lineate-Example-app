import type { OrderStatus } from "../api.ts";

export function StockBadge({ stock }: { stock: number }) {
  if (stock === 0) return <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-600">Out of stock</span>;
  if (stock <= 5) return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Only {stock} left</span>;
  return <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">In stock</span>;
}

const statusStyle: Record<OrderStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  PAID: "bg-brand-100 text-brand-800",
  SHIPPED: "bg-sky-100 text-sky-800",
  DELIVERED: "bg-stone-800 text-white",
  CANCELLED: "bg-stone-200 text-stone-600",
};
const statusLabel: Record<OrderStatus, string> = {
  PENDING: "Awaiting payment",
  PAID: "Paid",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle[status]}`}>{statusLabel[status]}</span>;
}

export function QuantityStepper({
  value,
  max,
  onChange,
  disabled,
  label,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-stone-300 bg-white" role="group" aria-label={label}>
      <button
        type="button"
        className="h-9 w-9 text-lg text-stone-600 hover:bg-stone-100 disabled:opacity-40"
        onClick={() => onChange(value - 1)}
        disabled={disabled || value <= 1}
        aria-label="Decrease quantity"
      >
        −
      </button>
      <span className="w-9 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="h-9 w-9 text-lg text-stone-600 hover:bg-stone-100 disabled:opacity-40"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= max}
        aria-label="Increase quantity"
      >
        +
      </button>
    </div>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-stone-500" role="status">
      <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-stone-300 border-t-brand-700" />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <p className="text-sm text-red-700">{message}</p>
      {onRetry && (
        <button className="btn-secondary mt-4" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
