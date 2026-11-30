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

## List snapshots

```sh
sqlite3 /data/macroplan.db \
  "SELECT s.plan_id, p.title, s.day, length(s.toml) FROM snapshots s JOIN plans p ON p.id = s.plan_id ORDER BY s.plan_id, s.day"
```

## Restore a plan from a snapshot

```sh
MACROPLAN_DB=/data/macroplan.db node server/restore.ts <plan-id> <yyyy-mm-dd>
```

It prints `restored`, or `no snapshot` and exits 1. A restore replaces the plan's text with that day's snapshot, drops pending updates and un-archives the plan.

The CLI is a separate process and cannot see the running server's open rooms. If Colleagues have the plan open, their next compaction overwrites the restore. Before restoring, restart the app container, or make sure nobody has the plan open.

## Archive a departed Creator's plan

Only a Creator archives from the app. When a Creator has left, archive their plan by hand (it then follows the 30-day purge):

```sh
sqlite3 /data/macroplan.db \
  "UPDATE plans SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = '<plan-id>'"
```

Restart the app container afterwards so open rooms close.

## Reverse proxy

The WebSocket upgrade checks that the `Origin` header matches `Host`. The proxy must pass `Host` through unchanged, and `X-Forwarded-Proto` so session cookies get `Secure` on https. Coolify's Traefik does both.
