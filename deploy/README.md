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

## Run a demo copy

A demo copy lets you show the proctor loop to faculty with made-up students, proctors and mentees. It is the same Docker bundle, run on a **separate machine** (a laptop or a spare PC) that is not the pilot server.

> **Never run the demo on the pilot server — it would overwrite its settings** (`.env`, including `SECRET_KEY`), and the production site already holds ports 80 and 443. There is no supported way to run both on one machine.

> **Never point a demo copy at the production database, and never run `seed --demo` on the production server.** The demo adds 32 fake student accounts, 4 fake proctors and their mentees, and it signs in by writing links to a folder instead of sending email. `compose.yml` pins `ENV: production`, and the demo seed refuses to run in that mode.

1. On the separate machine, clone the repository and `cd` into `deploy/`.
2. Copy `.env.example` to `.env` and set:
   - `ENV=development` is applied by `compose.demo.yml` (step 3), so it is not needed in `.env`;
   - `EMAIL_BACKEND=file`. Sign-in links are then written as files inside the `api` container instead of being emailed (the SMTP settings can stay blank);
   - `ADMIN_EMAILS=demo-staff@example.com`, a made-up address that becomes the demo's staff account at its first sign-in;
   - `SECRET_KEY` and `POSTGRES_PASSWORD` as usual (use new values, not the production ones), and a `DATABASE_URL` that points at this copy's own `db` container;
   - for a laptop, `SITE_ADDRESS=localhost`, `PUBLIC_BASE_URL=https://localhost` and `ALLOWED_ORIGINS=https://localhost`. The browser shows a certificate warning (Caddy uses its own local certificate); accept it for the demo;
   - `LOGIN_PER_EMAIL_PER_HOUR=1000` and `LOGIN_PER_IP_PER_HOUR=1000`, so signing in as several demo people from one browser is not blocked by the limits (default 5 and 20 an hour). After editing `.env`, apply it with `docker compose -f compose.yml -f compose.demo.yml up -d` (a plain `restart` does not reload `.env`).
   Ports 80 and 443 must be free on this machine; if something else (IIS, another web server, Skype) uses them, stop it first or the `proxy` container will not start.
3. Start it with the demo override:

   ```
   docker compose -f compose.yml -f compose.demo.yml up -d --build
   ```

4. Load the demo data (about a minute; safe to run again, it only adds what is missing):

   ```
   docker compose -f compose.yml -f compose.demo.yml exec api python -m app.seed --demo
   ```

   It prints `Proctor demo ready: ...` with the counts. On a fresh database it first loads the usual 120 sample graduates, then adds 4 proctors (`proctor1@example.com` to `proctor4@example.com`), 32 students (`student01@example.com` to `student32@example.com`) and their mentee sheet. It also adds 2 public alumni (`alumni1@example.com`, `alumni2@example.com`) with Legacy Cards and 3 published letters, and prints `Growth demo ready: ...`.
5. Read a sign-in link (demo logins have no email inbox). After asking for the link on the sign-in page, print the newest outbox file. This one-liner works in bash, cmd and PowerShell (including Windows PowerShell 5.1):

   ```
   docker compose -f compose.yml -f compose.demo.yml exec api python -c "import glob,os;f=sorted(glob.glob('/app/.outbox/*.json'),key=os.path.getmtime);print(open(f[-1]).read() if f else 'No sign-in email yet - ask for a link first')"
   ```

   Copy the `https://.../auth/verify#token=...` address from the `body` into the browser.
6. Follow [docs/demo-script.md](../docs/demo-script.md).

To start the demo over, remove its data with `docker compose -f compose.yml -f compose.demo.yml down -v` (this deletes the demo's volumes only; always keep `-f compose.demo.yml`, which gives the demo its own project name `legacy-demo`) and start again from step 3.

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
