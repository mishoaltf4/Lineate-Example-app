import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export const config = {
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  port: Number(process.env.PORT ?? 4000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  isProduction: process.env.NODE_ENV === "production",
} as const;

/** Business rules. All amounts are integer cents. */
export const rules = {
  /** Flat shipping fee charged below the free-shipping threshold. */
  shippingFlatCents: 599,
  /** Orders with a subtotal at or above this ship for free. */
  freeShippingThresholdCents: 5000,
  /** Upper bound for one cart line, independent of stock. */
  maxQuantityPerItem: 99,
} as const;
