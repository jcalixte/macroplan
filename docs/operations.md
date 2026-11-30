# Operations

Notes for whoever runs a shared-Library deployment. Private mode (no `GOOGLE_CLIENT_ID`) has no database and needs none of this.

## Where the data lives

One SQLite file, `/data/macroplan.db` (override with `MACROPLAN_DB`), on the app container's volume. Back up that file (and its `-wal` / `-shm` siblings, or use `sqlite3 /data/macroplan.db ".backup out.db"`).

## Snapshots and purge

At start and then hourly the server:

- snapshots every plan that is not archived, one row per plan per UTC day (the day's later runs overwrite it);
- drops snapshots older than 30 days;
- drops plans archived more than 30 days ago, with their snapshots;
- drops expired sessions.

A snapshot copies `plans.toml`, the text as of the plan's last compaction. A plan with an open room is therefore snapshotted as of its last compaction, not as of the minute the snapshot ran. That is acceptable for a daily snapshot.

## Running sqlite3

The app image is alpine and ships without `sqlite3`. Run queries on the host against the volume's `macroplan.db`, or inside the container after `apk add --no-cache sqlite`.

## List snapshots

```sh
sqlite3 /data/macroplan.db \
  "SELECT s.plan_id, p.title, s.day, length(s.toml) FROM snapshots s JOIN plans p ON p.id = s.plan_id ORDER BY s.plan_id, s.day"
```

## Restore a plan from a snapshot

```sh
docker exec <container> node server/restore.ts <plan-id> <yyyy-mm-dd>
```

It prints `restored as <new-id>`, or `no snapshot` and exits 1. It exits 2 if the database file (`MACROPLAN_DB`) does not exist.

A restore never overwrites. It creates a new plan from that day's snapshot, with the same Creator and the title `<title> (restored <yyyy-mm-dd>)`, so it is safe while the app runs and Colleagues are connected. Nothing needs stopping.

The original stays as it is. If it is damaged, archive it by hand (see below) if you want it out of the Library; its Creator can restore it from the Archive in the app within 30 days.

## Archive a plan by hand

Only a Creator archives from the app. When a Creator has left, or to retire a damaged original after a restore, archive the plan (it then follows the 30-day purge):

```sh
sqlite3 /data/macroplan.db \
  "UPDATE plans SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = '<plan-id>'"
```

Restart the app container afterwards so open rooms close.

## Reverse proxy

The WebSocket upgrade checks that the `Origin` header matches `Host`. The proxy must pass `Host` through unchanged, and `X-Forwarded-Proto` so session cookies get `Secure` on https. Coolify's Traefik does both.
