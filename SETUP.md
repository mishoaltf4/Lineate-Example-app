# How to run Hearth & Co. on your PC

This guide takes about 10 minutes. It works on Windows, macOS and Linux.

## 1. Install what you need

| Tool | Version | Download |
|---|---|---|
| Node.js | 22 or newer (includes npm) | https://nodejs.org |
| PostgreSQL | 14 or newer | https://www.postgresql.org/download |

When you install PostgreSQL, it asks you to choose a password for the `postgres` admin user. Remember it, because you need it in step 2.

To check that both are installed, open a terminal and run:

```bash
node -v
psql --version
```

On Windows, if `psql` is not found, add `C:\Program Files\PostgreSQL\<version>\bin` to your PATH, or use the **SQL Shell (psql)** app from the Start menu.

## 2. Create the database

Run this command. It asks for the `postgres` password you chose:

```bash
psql -U postgres -h localhost -c "CREATE ROLE shop LOGIN PASSWORD 'shop' CREATEDB;" -c "CREATE DATABASE shop OWNER shop;" -c "CREATE DATABASE shop_test OWNER shop;"
```

This creates a `shop` user and two databases: `shop` for the app and `shop_test` for the tests.

## 3. Start the back end (API)

Open a terminal in the project folder:

```bash
cd server
cp .env.example .env
npm install
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

These commands do the following:
- `cp .env.example .env` creates the settings file. In the Windows Command Prompt use `copy` instead of `cp`; PowerShell accepts `cp`.
- `npm install` downloads the packages.
- `npx prisma migrate deploy` creates the tables.
- `npx prisma db seed` adds 12 demo products and two test accounts.
- `npm run dev` starts the API.

Keep this terminal open. When the API is running, the terminal shows that it is listening on port 4000.

> **Your PostgreSQL uses a port other than 5432?** Open `server/.env` and change `5432` in both URLs.

## 4. Start the front end (web shop)

Open a **second** terminal in the project folder:

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

## 5. Try it

Sign in with a demo account, or click **Add to cart** as a guest and register a new account in the popup.

| Email | Password |
|---|---|
| `demo@shop.test` | `demo12345` |
| `admin@shop.test` | `admin12345` |

## Run the tests (optional)

The API does not need to be running. In the `server` folder, run:

```bash
npm test
```

All 55 tests should pass. They use the separate `shop_test` database, so your demo data is not changed.

## Start over with fresh demo data

In the `server` folder, run:

```bash
npm run db:reset
npx prisma db seed
```

`npm run db:reset` deletes all data in the `shop` database and creates the tables again.

## Using Docker instead

If you have Docker Desktop, you can skip steps 1 to 4 and run this command in the project folder:

```bash
docker compose up --build
```

Then open http://localhost:5173. *The Docker setup has not been tested yet. If it fails, use the steps above.*

## Common problems

| Problem | Fix |
|---|---|
| `password authentication failed for user "shop"` | Step 2 was not run, or it failed. Run it again. |
| `ECONNREFUSED ... 5432` | PostgreSQL is not running. Start it from the Windows Services app, or check its port in `server/.env`. |
| `Port 4000` or `5173` already in use | Close the other program that uses the port, or stop the old `npm run dev`. |
| The shop loads but shows no products | The API is not running (step 3), or the seed was not run. |
| `npm install` warns about install scripts | This is expected. The scripts that the project needs are already approved in `package.json`. |
