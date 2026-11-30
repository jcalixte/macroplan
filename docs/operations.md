# Operations

Notes for whoever runs a shared-Library deployment. Private mode (no `GOOGLE_CLIENT_ID`) has no database and needs none of this.

## Where the data lives

One SQLite file, `/data/macroplan.db` (override with `MACROPLAN_DB`), on the app container's volume. In Coolify, add a Persistent Storage mounted at `/data` before the first shared deploy: without it every redeploy starts from an empty database. Back up that file (and its `-wal` / `-shm` siblings, or use `sqlite3 /data/macroplan.db ".backup out.db"`).

## Deploys and open tabs

The build writes `version.json` next to the app, and the server reads it once at start. After a deploy, a tab still running a different build first sends any unsynced edits, which reach the other Colleagues as usual, then is closed with code 4426, shows a banner asking to reload, and stays read-only. Nothing typed is lost. Set `MACROPLAN_BUILD_ID` at build time only to pin an id; by default it is the build time. The Dockerfile takes it as a build argument (`--build-arg MACROPLAN_BUILD_ID=…`, or a Coolify build variable); left empty, it falls back to the build time.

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

The suffix lasts only until the restored plan is first compacted (when its last Colleague leaves it): the title then comes from the TOML's `title`, which the restore leaves unchanged.

The original stays as it is. If it is damaged, archive it by hand (see below) if you want it out of the Library; its Creator can restore it from the Archive in the app within 30 days.

## Archive a plan by hand

Only a Creator archives from the app. When a Creator has left, or to retire a damaged original after a restore, archive the plan (it then follows the 30-day purge):

```sh
sqlite3 /data/macroplan.db \
  "UPDATE plans SET archived_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = '<plan-id>'"
```

Restart the app container afterwards so open rooms close.

## Sessions and sign-in

Signing out ends the session for new requests, but a WebSocket the tab already had open stays connected until the session's 7-day expiry; it is not closed at sign-out.

With several `SIGN_IN_DOMAINS`, any of them may sign in, but the Google button only suggests accounts from the first one listed.

## Reverse proxy

The WebSocket upgrade and every `/api/*` request other than GET or HEAD check that the `Origin` header matches `Host`. The proxy must pass `Host` through unchanged, and `X-Forwarded-Proto` so session cookies get `Secure` on https. Coolify's Traefik does both.
