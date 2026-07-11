# Demo Docker Environment

This stack builds the phpYourAdmin web app as `quantrpeter/phpyouradmin:1.0`
and runs it with a bundled MySQL demo server.

## Run

```bash
docker compose -f docker-compose.demo.yml up -d --build
```

Open http://localhost:8003 and connect with:

```text
Host: mysql
Port: 3306
Username: demo
Password: demo
Default database: demo
```

The MySQL service is also exposed on the Docker host as `localhost:33309`
(for desktop clients or a locally-run backend). To reach that published port
from the login form while the app runs in Docker, use host
`host.docker.internal` with port `33309` — inside the app container,
`127.0.0.1:33309` does not exist.

## Demo MySQL Permissions

The `demo` MySQL account has:

- full privileges on the `demo` database
- read-only privileges on every other database via `SELECT` and `SHOW VIEW`

The app container restricts portal logins to the Compose MySQL service by
setting `PORTAL_ALLOWED_MYSQL_HOSTS=mysql`.

## Useful Commands

```bash
docker compose -f docker-compose.demo.yml ps
docker compose -f docker-compose.demo.yml logs -f
docker compose -f docker-compose.demo.yml down
```

To reset seeded demo data and re-run the MySQL init script:

```bash
docker compose -f docker-compose.demo.yml down -v
docker compose -f docker-compose.demo.yml up -d --build
```