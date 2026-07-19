![](/image/banner.png)

# phpYourAdmin

A web-based MySQL database administration portal in the spirit of phpMyAdmin,
built as a monorepo with an **API-only Laravel backend** and a **Next.js
(TypeScript, App Router, Tailwind) frontend**.

You log in with any MySQL server's host/port/username/password — phpYourAdmin
connects to that server dynamically (not to its own configured database) and
lets you browse databases, edit rows, inspect structure, run arbitrary SQL, and
export tables, all from the browser.

## Architecture

```
your/
├── backend/     Laravel (API only) — dynamic MySQL connection + REST API under /api
├── frontend/    Next.js — dark-themed SPA-style admin UI that talks to the API
└── README.md
```

### How connections work (stateless, token-based)

There is **no server-side session store**. When you log in, the backend:

1. Validates the credentials by opening a real MySQL connection (`SELECT 1`).
2. Encrypts `{host, port, username, password, database}` with Laravel's
   `Crypt::encryptString` into an opaque **connection token**.
3. Returns the token to the frontend, which stores it in `localStorage`.

Every subsequent request sends the token in an `X-Connection` header. A
middleware (`ResolveConnection`) decrypts it, configures Laravel's `dynamic`
database connection at runtime via
`config(['database.connections.dynamic' => ...])`, and purges the connection
between requests so requests never leak into each other. This also sidesteps
cookie/CORS credential complexity — CORS only needs to allow the header.

Identifiers (database/table/column names) are quoted with backticks and
escaped; values use PDO parameter binding everywhere except the SQL console,
which is intentionally raw (that's the point of the tool).

## Prerequisites

- PHP 8.3+ and Composer (built/tested with PHP 8.5, Composer 2.10)
- Node.js 18+ and npm (built/tested with Node 24)
- A MySQL server to administer (5.7 / 8.x)

## Setup & running

### 1. Backend (Laravel API) — http://localhost:8000

```bash
cd backend
composer install                 # if vendor/ is missing
cp .env.example .env             # if .env is missing
php artisan key:generate         # only if APP_KEY is empty
php artisan serve --host=127.0.0.1 --port=8000
```

The backend does **not** need its own database for phpYourAdmin to work — it
connects to whatever MySQL server you log into. `APP_KEY` must be set because it
is used to encrypt/decrypt the connection token.

Relevant env vars (`backend/.env`):

```
APP_KEY=base64:...              # required (encrypts the connection token)
FRONTEND_URL=http://localhost:3000   # CORS allowed origin (config/cors.php)
```

### 2. Frontend (Next.js) — http://localhost:3000

```bash
cd frontend
npm install                      # if node_modules/ is missing
npm run dev                      # dev server on :3000
```

!!! Warning, if you have run "npm run embed", run "npm run build" before running "npm run dev"

Config (`frontend/.env.local`):

```
NEXT_PUBLIC_API_URL=http://localhost:8000/api
```

Then open http://localhost:3000, enter your MySQL host/port/user/password, and
connect.

## Deploying to production

There are two supported setups.

### Option A (simplest): embed the frontend into the backend

The frontend is a fully client-side SPA, so it can be statically exported to
plain HTML/JS/CSS and served by Laravel itself — one deployable, no Node.js in
production, no CORS (the API is same-origin at `/api`):

```bash
cd frontend
npm ci
npm run embed     # static-exports with NEXT_PUBLIC_API_URL=/api and copies into backend/public/
```

Then deploy **only** `backend/` as a normal Laravel app (see step 1 below —
php-fpm + nginx pointed at `backend/public`). `FrontendController` serves the
exported pages and falls back to `index.html` for client-side routes; unknown
`/api/*` paths still 404 as JSON. The exported files in `backend/public/` are
gitignored — run `npm run embed` as part of your build/CI, not as a committed
artifact.

### Option B: run the two apps separately

Use this if you later need Next.js server features (SSR, image optimization,
API routes). One server running both apps behind a reverse proxy such as
nginx:

- **Backend** — served by **php-fpm + nginx** from `backend/public`
  (do *not* use `php artisan serve` in production).
- **Frontend** — the Next.js production server (`npm run start`) on an internal
  port, proxied by nginx.

Serving both under a single domain (nginx routes `/api` to Laravel, everything
else to Next.js) removes CORS from the picture. Separate domains also work —
just set `FRONTEND_URL` accordingly.

### 1. Backend (Laravel)

```bash
cd backend
composer install --no-dev --optimize-autoloader
php artisan key:generate                 # once, on first deploy only
php artisan migrate --force              # creates cache/session tables (rate limiter needs the cache store)
php artisan config:cache && php artisan route:cache
```

Production `.env`:

```
APP_ENV=production
APP_DEBUG=false
APP_KEY=base64:...                        # keep stable across deploys — tokens are encrypted with it
APP_URL=https://yourdomain.example
FRONTEND_URL=https://yourdomain.example   # CORS origin (same value as the frontend URL)
PORTAL_ALLOWED_MYSQL_HOSTS=db1.internal,db2.internal   # strongly recommended: restrict connect targets
```

Point nginx (or Apache/Caddy) at `backend/public` with a standard Laravel
php-fpm config. Rotating `APP_KEY` invalidates all outstanding connection
tokens (users just reconnect).

### 2. Frontend (Next.js)

`NEXT_PUBLIC_API_URL` is inlined **at build time**, not read at runtime — you
must set it *before* `npm run build`, or the bundle will point at
`http://localhost:8000/api`.

```bash
cd frontend
echo 'NEXT_PUBLIC_API_URL=https://yourdomain.example/api' > .env.production
npm ci
npm run build
npm run start                             # listens on :3000; keep alive with systemd or pm2
```

### 3. Reverse proxy (nginx sketch, single domain)

```nginx
server {
    listen 443 ssl;
    server_name yourdomain.example;

    # Laravel API
    location /api {
        root /srv/your/backend/public;
        try_files $uri /index.php?$query_string;
    }
    location ~ \.php$ {
        root /srv/your/backend/public;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root/index.php;
    }

    # Next.js
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
    }
}
```

HTTPS is required in practice: the `X-Connection` token grants full access as
the MySQL user, so it must never travel over plain HTTP.

## Features

- **Connection login** — connect to any MySQL host with a phpMyAdmin-style form.
- **Server overview** — version, current user, all databases with table counts
  and on-disk sizes; create/drop databases.
- **Database view** — tables with row counts, engine, collation, size.
- **Table browse** — paginated rows with click-to-sort columns and total count.
- **Row editing** — insert, update (by primary key), delete, with NULL support.
- **Structure** — columns (type, nullable, default, key, extra) and indexes.
- **SQL console** — run arbitrary SQL; result grid for SELECT-like statements,
  affected-row counts for DML, nicely surfaced SQL errors. (⌘/Ctrl+Enter runs.)
- **Export** — download any table as SQL (CREATE TABLE + INSERTs) or CSV.
- **Table ops** — create table (column builder), drop, truncate.

## API endpoints

All routes are prefixed with `/api`. Every route except the two `auth/*` routes
requires a valid `X-Connection` token header.

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/api/auth/connect` | Validate credentials, return encrypted token + server info |
| POST | `/api/auth/disconnect` | Stateless logout (client discards token) |
| GET | `/api/server/overview` | Version, current user, databases with counts/sizes |
| GET | `/api/databases` | List database names |
| POST | `/api/databases` | Create a database (`name`, optional `charset`/`collation`) |
| GET | `/api/databases/{database}` | List tables with rows, engine, collation, size |
| DELETE | `/api/databases/{database}` | Drop a database |
| POST | `/api/databases/{database}/tables` | Create a table (`name`, `engine`, `columns[]`) |
| DELETE | `/api/databases/{database}/tables/{table}` | Drop a table |
| POST | `/api/databases/{database}/tables/{table}/truncate` | Truncate a table |
| GET | `/api/databases/{database}/tables/{table}/structure` | Columns + indexes |
| GET | `/api/databases/{database}/tables/{table}/rows` | Browse rows (`page`, `perPage`, `orderBy`, `direction`) |
| POST | `/api/databases/{database}/tables/{table}/rows` | Insert a row (`values`) |
| PUT | `/api/databases/{database}/tables/{table}/rows` | Update a row (`values`, `keys`) |
| DELETE | `/api/databases/{database}/tables/{table}/rows` | Delete a row (`keys`) |
| GET | `/api/databases/{database}/tables/{table}/export?format=sql\|csv` | Export a table |
| POST | `/api/query` | Run arbitrary SQL (`sql`, optional `database`) |

### Example

```bash
# Connect and capture the token
TOKEN=$(curl -s -X POST http://localhost:8000/api/auth/connect \
  -H 'Content-Type: application/json' \
  -d '{"host":"127.0.0.1","port":3306,"username":"root","password":"secret","database":"shopdb"}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

# Use it
curl -s http://localhost:8000/api/server/overview -H "X-Connection: $TOKEN"
```

## Security notes

- The connection token is encrypted with `APP_KEY`; anyone with the token (and
  who can reach the API) can act as that MySQL user, so serve over HTTPS in
  production and treat the token like a credential.
- The SQL console executes raw SQL by design. phpYourAdmin is an admin tool —
  only expose it to trusted operators.
- CORS is restricted to `FRONTEND_URL`. Update it for other origins.

## Tech stack

- **Backend:** Laravel 13, PHP 8.3+, PDO/MySQL, `Crypt` for tokens.
- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS v4.
