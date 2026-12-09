# Deploying JNNCE Legacy on the college server

Everything runs in Docker containers: Postgres, the API, the web app, Caddy (HTTPS) and a nightly backup job.

## 1. Prerequisites

- A Linux server with Docker Engine and the Docker Compose plugin (`docker compose version` works).
- A DNS name for the site (for example `legacy.jnnce.ac.in`) pointing at the server.
- Ports 80 and 443 open to the internet (needed to get and renew the HTTPS certificate).
- An SMTP account that can send mail from the address you choose (sign-in links and invites are emailed).

## 2. Clone

```
git clone <repository-url> jnnce-legacy
cd jnnce-legacy/deploy
```

## 3. Configure

```
cp .env.example .env
nano .env
```

Fill in every value; each line in the file explains itself. Key points:

- `SECRET_KEY`: generate with `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`.
- `POSTGRES_PASSWORD` and the password inside `DATABASE_URL` must be identical. Use letters and digits only.
- `PUBLIC_BASE_URL` and `ALLOWED_ORIGINS` must be the same `https://` address.
- Keep `.env` private (`chmod 600 .env`). It is not committed to git.
- **Never change `SECRET_KEY` after go-live.** It keys the list of erased USNs (the suppression list that stops erased people being re-imported) and the sign-in sessions. Changing it silently empties the suppression list, so erased people could be re-imported, and signs everyone out.
- **Back up `.env` securely, together with the database backups** (a restore without the original `SECRET_KEY` breaks the suppression list). Store it somewhere access-controlled, not in the same open folder as the dumps.

## 4. Start

```
docker compose up -d --build
docker compose ps
```

The first build takes a few minutes. The database is migrated automatically each time the API starts.

## 5. First staff sign-in

Put the first staff email in `ADMIN_EMAILS` (comma-separated for several). Open the site, choose sign in with that email, and follow the emailed link. That account can open the staff pages (import, invites, approvals, dashboard). After changing `.env`, run `docker compose up -d` again.

## 6. Update

Take a backup first:

```
docker compose exec -T backup /bin/sh /backup.sh once
```

Then:

```
git pull
docker compose up -d --build
```

## 7. Logs

```
docker compose logs -f api
docker compose logs -f proxy
docker compose logs --tail 100
```

## 8. Backups

Backup files are owned by root; use `sudo` to copy or delete them. The `backup` container writes a database dump every day at 02:00 server time to the folder `BACKUP_DIR` (default `deploy/backups`) and deletes dumps older than 14 days. Copy that folder off the server regularly. To restore, see [RESTORE.md](RESTORE.md).

Two things must travel with the dumps and be handled with care:

- **`.env`** (especially `SECRET_KEY`, which must never change after go-live). Keep a secure copy next to the backups.
- **An off-system log of erase requests** (date, name, who handled it). Dumps still contain people who were erased after the dump was taken; after any restore those erasures must be repeated (see RESTORE.md). Erased data can remain in backups for up to 14 days, plus any copies you keep off the server.

## 9. Troubleshooting

**HTTPS certificate not issued.** Check `docker compose logs proxy`. DNS for `SITE_ADDRESS` must point to this server, and ports 80 and 443 must be reachable from outside (college firewall). `SITE_ADDRESS` must be the bare hostname, no `https://`.

**Emails not arriving.** Check `docker compose logs api` for SMTP errors (host, port, username, password, `SMTP_STARTTLS`). Ask mail admins to allow `SMTP_FROM` and to publish SPF/DKIM for the sending server; otherwise messages land in spam. Invites are sent slowly on purpose (`INVITE_RATE_PER_MINUTE`, `INVITE_DAILY_CAP`).

**The API refuses to start.** In production it checks its settings and prints the names of the unsafe ones (`docker compose logs api`):

- `SECRET_KEY`: still the default or shorter than 32 characters.
- `COOKIE_SECURE`: must be `true`.
- `EMAIL_BACKEND`: must be `smtp`; with it, `SMTP_HOST` and `SMTP_FROM` must be set.
- `ADMIN_EMAILS`: must not be empty.
- `PUBLIC_BASE_URL`: must start with `https://`.
- `ALLOWED_ORIGINS`: must be exactly the same address as `PUBLIC_BASE_URL`.

## Security notes

- Only Caddy publishes ports (80 and 443). The API, web app and database are reachable only on the private Docker network.
- Rate limits use the visitor address. Caddy (configured without `trusted_proxies`) overwrites any client-supplied `X-Forwarded-For`, and the API runs uvicorn with `--proxy-headers --forwarded-allow-ips='*'`. Trusting every peer is safe only because the API port is not published; never add `ports:` to the `api` service, and never attach any other container to the compose network (anything on that network could reach the API directly and forge the visitor address).
- Caddy limits request bodies: 10 MB on `/api/staff/import/*` (the importer itself rejects files over 2 MB) and 1 MB on every other `/api/*` call. Larger requests get `413` before they reach the API.
- The web app passes the visitor's `X-Forwarded-For` (set by Caddy) on to the API for pages it renders on the server, so each visitor gets their own rate-limit bucket. The web healthcheck uses a static route that makes no API call.
- Rate-limit counters are kept in memory per API process (2 workers), so the effective limit can be up to twice the configured value.
