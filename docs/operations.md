# Operations: backup, restore, maintenance (PRD NFR-11, NFR-12)

FindIt's state is the **PostgreSQL database plus the `backend/uploads/` folder**. Always back up both together:
a database without its uploads (or the reverse) leaves broken image and evidence links.

## Backup & restore with the bundled (embedded) PostgreSQL — verified

The embedded PostgreSQL package ships the server binaries but **not** `pg_dump`. FindIt therefore provides a
**cold** backup: it copies the PostgreSQL data directory and the uploads while the database is stopped.

```bash
# 1. stop the API and the database (Ctrl+C in their terminals), or stop PostgreSQL directly:
node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe stop -D backend/.pgdata -m fast
# 2. back up  → backups/findit-<timestamp>/{pgdata, uploads, BACKUP.json}
npm run backup
# 3. start again
npm run db
```
The script refuses to run while PostgreSQL is accepting connections, because a live copy would be inconsistent.

**Restore** (database stopped):
```bash
npm run restore -- backups/findit-2026-11-17T12-11-14
npm run db
```
The previous data directory is kept as `backend/.pgdata.before-restore-<n>` until you delete it.
This cycle was exercised on 2026-11-17: all records and files were intact after restore.

## Backup with a system-installed PostgreSQL (hot, logical)
If you run your own PostgreSQL server, or have the PostgreSQL client tools installed, use `pg_dump`:
```bash
pg_dump -h localhost -p 5433 -U findit -F c -f backups/findit-$(date +%Y%m%d-%H%M).dump findit
tar czf backups/uploads-$(date +%Y%m%d-%H%M).tgz backend/uploads
# restore
pg_restore -h localhost -p 5433 -U findit -d findit --clean --if-exists backups/findit-YYYYMMDD-HHMM.dump
```

Backups contain personal data and **private claim evidence**: encrypt them, store them off the machine and
restrict access. The retention period is pending (OQ-12). `backups/` is git-ignored.

## Upgrades
1. Back up (above).
2. `git pull && npm install`
3. `npm run prisma:deploy -w backend` (applies new migrations only, never resets data)
4. Restart the API.

## Logs & monitoring
- The API writes JSON lines to stdout: `info`, `warn`, `error`, and `security` (failed logins, forbidden access,
  denied evidence access). Passwords, tokens, cookies and claim text are scrubbed automatically.
- Business-level history lives in the **Audit Logs** screen (`AuditLog` table).
- Health check: `GET /api/health` → `{ status, database, aiEnabled }` (503 if the DB is unreachable).
- The match queue is visible in the database (`MatchJob`). Jobs that fail 3 times are kept with `status=FAILED` and `lastError`.

## Resetting a development database
```bash
cd backend && npx prisma migrate reset     # drops & re-creates the dev DB, then seeds
```
Never run this against production data.
