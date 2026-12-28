# Hearth & Co. — a small e-commerce app

A product catalog, a shopping cart, checkout and simulated payment.

- **Front end:** React 19 with Vite, React Router, TanStack Query and Tailwind CSS
- **Back end:** Node.js with Express 5, Prisma 7 and Zod
- **Database:** PostgreSQL
- **Language:** TypeScript throughout

Guests can browse products. When a guest clicks **Add to cart**, a sign-up popup opens. After they register or sign in, the item they picked is added to their cart.

---

## Running it

> **First time?** Follow the step-by-step guide in [SETUP.md](SETUP.md).

You need **Node.js 20+** and **PostgreSQL 14+**, or Docker.

### Option A: Docker Compose

```bash
docker compose up --build
```

- Shop: http://localhost:5173
- API: http://localhost:4000/api
- Database: localhost:5433. It is on port 5433 so it can't clash with a PostgreSQL already installed on the host. A `shop_test` database is created next to `shop`.

The API container applies the migrations and loads the seed data each time it starts. The seed skips anything that is already there.

### Option B: Local PostgreSQL

1. Create a database user and the two databases. psql asks for your `postgres` admin password:

   ```bash
   psql -U postgres -h localhost -c "CREATE ROLE shop LOGIN PASSWORD 'shop' CREATEDB;" -c "CREATE DATABASE shop OWNER shop;" -c "CREATE DATABASE shop_test OWNER shop;"
   ```

2. Start the API:

   ```bash
   cd server
   cp .env.example .env      # port 5432 is the default; change it if yours differs
   npm install
   npx prisma migrate deploy
   npx prisma db seed
   npm run dev               # http://localhost:4000
   ```

3. In a second terminal, start the web app:

   ```bash
   cd client
   npm install
   npm run dev               # http://localhost:5173 (sends /api to :4000)
   ```

### Test accounts (from the seed)

| Email | Password | Role |
|---|---|---|
| `demo@shop.test` | `demo12345` | Customer |
| `admin@shop.test` | `admin12345` | Admin: can move orders to `SHIPPED` and `DELIVERED` through the API |

These passwords are local demo values only.

### Tests

```bash
cd server
npm test
```

There are 55 tests. They run against `TEST_DATABASE_URL` (the `shop_test` database), which they apply the migrations to and empty between tests. They never touch the dev data.

---

## What it does

| Requirement | Where |
|---|---|
| Browse the catalog (guests included) | `GET /api/products`, `GET /api/products/:id`, and the Catalog and Product pages |
| Add and remove cart items, change quantities | `POST/PATCH/DELETE /api/cart/items…`, and the Cart page |
| Subtotal and total | `server/src/pricing.ts`, the only place money is calculated |
| Create an order | `POST /api/orders`, and the Checkout page |
| Orders and their items stored in the database | the `orders` and `order_items` tables |
| Stock limits | checked when adding to the cart and when checking out, **enforced at payment** |
| Order statuses | `PENDING → PAID → SHIPPED → DELIVERED`, plus `CANCELLED` |
| Simultaneous purchases | row locks in `server/src/orders/service.ts`, proven by `tests/concurrency.test.ts` |
| Database transactions | checkout, payment, cancellation and status changes each run in one transaction |
| Prices set by the server | the client only sends product IDs and quantities |

---

## Design decisions

### Prices come from the server
- The cart and checkout requests accept only `productId` and `quantity`. Zod drops any other field, so a `priceCents` sent by the client never reaches the code. There are tests for this.
- **Money is stored as integer cents** to avoid floating-point rounding. It is formatted as dollars only in the browser.
- **Shipping:** a flat $5.99, or free when the subtotal is $50.00 or more. The rule is in `server/src/config.ts`.
- **Each order item stores the product name and unit price at purchase.** Changing a product's price later doesn't change past orders.

### When stock is taken: at payment, not at order creation
1. **Add to cart:** the quantity can't exceed the current stock. This is a convenience check only; nothing is held.
2. **Place order:** the server checks stock again, creates a `PENDING` order with the prices copied in, and empties the cart. **No stock is taken yet.**
3. **Pay:** this is where overselling is blocked. In one transaction the server:
   - locks the order row (`SELECT … FOR UPDATE`) and checks it is still `PENDING`, so it can't be paid twice;
   - locks the product rows **in ascending ID order**, so two payments can never wait on each other in a cycle (no deadlocks);
   - checks every line against the locked stock, subtracts it, and marks the order `PAID`.

   If any line is short, the whole transaction rolls back. No stock is taken and the order stays `PENDING`. The customer sees which item ran out and can cancel the order.
4. **Cancel:** a `PENDING` order is just marked cancelled. A `PAID` order puts its stock back, under the same locks.

**The trade-off:** two customers can both hold a pending order for the last item. Whoever pays first gets it, and the other gets a clear "sold out" message instead of an oversold order. Holding stock at order creation with a time limit would avoid this. See [Next steps](#next-steps).

### Safety nets in the database
Prisma's schema file can't express `CHECK` constraints, so the first migration adds them by hand:
- `stock >= 0`
- `quantity > 0`
- `price > 0`
- `line_total = unit_price × quantity`
- `total = subtotal + shipping`

Even with a bug in the code, the database refuses to oversell or store totals that don't add up.

### Double submits
`POST /api/orders` requires an `Idempotency-Key` header. Within one checkout visit the browser sends the same key every time, and `(user_id, idempotency_key)` must be unique. A double click or a retry after a network error returns the **same** order instead of creating a second one. Checkouts of the same cart are also queued behind a lock on that cart's row.

### Order statuses

```
PENDING ──pay──▶ PAID ──admin──▶ SHIPPED ──admin──▶ DELIVERED
   │               │
   └──cancel──▶ CANCELLED ◀──cancel (stock returned)
```

Allowed changes live in `server/src/orders/status.ts`. Any other change is refused with `409 INVALID_STATUS_TRANSITION`. `PAID` can only be reached through payment, not through the admin endpoint.

### Authentication
- Passwords are hashed with bcrypt.
- Login is a JWT in an **httpOnly, SameSite=Lax** cookie, so page scripts can't read it.
- In development the Vite server forwards `/api` to Express, so the browser only ever talks to one origin.

### The guest "Add to cart" flow
1. A guest clicks Add to cart.
2. The browser saves `{ productId, quantity }` to `sessionStorage` and opens the Register popup.
3. On successful registration (or sign-in, via the popup's other tab), the saved item is added and an "Added … to your cart" message appears.
4. Closing the popup discards the saved item.

See `client/src/session.tsx`.

---

## API

Every route starts with `/api`. Errors look like `{ "error": { "code", "message", "details?" } }`.

| Method & path | Who | Notes |
|---|---|---|
| `POST /auth/register` | anyone | `{ name, email, password }`. Sets the cookie and creates the user's cart |
| `POST /auth/login` / `POST /auth/logout` / `GET /auth/me` | | |
| `GET /products?search=` / `GET /products/:id` | anyone | |
| `GET /cart` | user | Lines plus totals calculated by the server |
| `POST /cart/items` | user | `{ productId, quantity? }`. Adds to any quantity already in the cart. `409 INSUFFICIENT_STOCK` if it goes over stock |
| `PATCH /cart/items/:productId` | user | `{ quantity }` |
| `DELETE /cart/items/:productId` / `DELETE /cart` | user | |
| `POST /orders` | user | Header `Idempotency-Key`. Returns 201 for a new order, 200 for a repeat |
| `GET /orders` / `GET /orders/:id` | user | A user's own orders only. Others return 404 |
| `POST /orders/:id/pay` | user | Simulated payment. Takes the stock |
| `POST /orders/:id/cancel` | user | From `PENDING` or `PAID` |
| `GET /admin/orders?status=` | admin | |
| `PATCH /admin/orders/:id/status` | admin | `{ status: "SHIPPED" \| "DELIVERED" \| "CANCELLED" }` |

---

## Tests

`server/tests/` holds the integration tests (Supertest against a real PostgreSQL) and unit tests.

- **`concurrency.test.ts`:**
  - 20 buyers race for 5 items: exactly 5 orders are `PAID`, 15 get `409`, stock ends at exactly 0, and nothing returns a 5xx.
  - Buyers with mixed quantities never oversell.
  - One order paid 5 times at once is charged once.
  - Orders that share products, added in opposite order, all succeed with no deadlock.
  - Payments and cancellations at the same moment leave stock consistent.
  - The `CHECK` constraint rejects negative stock.
- **`orders.test.ts`:**
  - prices are copied onto the order;
  - nothing in the request body is trusted;
  - empty cart, and stock that changed before checkout;
  - idempotency, including 5 simultaneous submits;
  - payment failing without side effects, and all-or-nothing stock for multi-item orders;
  - paying twice, other users' orders, cancel and restock;
  - admin status changes and permissions.
- **`auth-cart.test.ts`:**
  - registration, login and logout;
  - guests blocked from the cart;
  - totals and shipping, ignored client prices;
  - quantity checks against stock.
- **`unit.test.ts`:** the totals and shipping threshold, and the status-change table.

---

## Project layout

```
docker-compose.yml           db (PostgreSQL 18), api, web
docker/postgres-init/        creates the shop_test database
server/
  prisma/schema.prisma       data model (money in cents)
  prisma/migrations/         SQL migrations, including the hand-added CHECK constraints
  prisma/seed.ts             demo products and accounts
  src/app.ts                 Express app (routers and error handler)
  src/pricing.ts             subtotal, shipping and total
  src/auth/                  JWT cookie, register/login
  src/cart/                  cart service and routes
  src/orders/                checkout, payment, cancel, statuses (transactions and locks)
  tests/
client/
  src/api.ts                 typed API client
  src/session.tsx            sign-in state, sign-up popup, guest add-to-cart
  src/pages/                 Catalog, Product, Cart, Checkout, Orders, Order
```
