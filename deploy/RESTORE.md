# Restoring a backup

Backups are files named `legacy-YYYYMMDD-HHMMSS.dump` in `BACKUP_DIR` (default `deploy/backups`). Run all commands from the `deploy` folder.

## Restore into the running database (replaces current data)

```
# 1. Stop everything that writes to the database
docker compose stop proxy web api backup

# 2. Drop and recreate the database
docker compose exec db dropdb -U legacy legacy
docker compose exec db createdb -U legacy legacy

# 3. Load the dump (replace the file name)
docker compose cp backups/legacy-20260101-020000.dump db:/tmp/restore.dump
docker compose exec db pg_restore -U legacy -d legacy --no-owner --no-acl /tmp/restore.dump
docker compose exec db rm /tmp/restore.dump

# 4. Start again
docker compose up -d
```

If `dropdb` says the database is in use, run `docker compose stop api` again and retry.

## After a restore: re-apply erasures

The dump only knows about erasures made before it was taken. Look at your off-system log of erase requests (date, name, who handled it) and repeat every erasure dated after the dump (staff erase button on the person's row, or the person erasing their own account). Do this before staff run any import, and before anyone is invited, otherwise erased people may reappear or be re-imported.

Restore needs the original `SECRET_KEY` from the secure copy of `.env` kept with the backups. A different key breaks the suppression list of erased USNs and signs everyone out.

## Check

```
docker compose exec db psql -U legacy -d legacy -c "select * from alembic_version"
docker compose exec api python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/api/health').read())"
```

Expected: one version row and `{"status":"ok","db":"ok"}`.

## Test a restore once a term

A backup you have never restored is not a backup. Once a term, restore the latest dump into a throwaway database and look at it:

```
docker run -d --name restore-test -e POSTGRES_PASSWORD=x postgres:16-alpine
until docker exec restore-test pg_isready -h 127.0.0.1 -U postgres; do sleep 2; done
docker exec restore-test createdb -U postgres legacy
docker cp backups/legacy-20260101-020000.dump restore-test:/tmp/restore.dump
docker exec restore-test pg_restore -U postgres -d legacy --no-owner --no-acl /tmp/restore.dump
docker exec restore-test psql -U postgres -d legacy -c "select count(*) from person"
docker rm -f restore-test
```

Note the date and result in your records.
