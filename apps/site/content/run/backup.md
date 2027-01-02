---
title: Back Up and Restore
description: What to keep, how to make a backup, and how to come back from it.
---

Run these commands in the directory `hotpsa`, as under [Install](/docs/install). HotPSA can keep running during a backup.

## Back Up

```bash
docker compose exec -T db pg_dump -U objectstack --format=custom myapp > hotpsa.dump
docker compose exec -T app tar -cz -C /srv/app .objectstack > hotpsa-files.tar.gz
```

Keep these three files together, on another machine:

| File | Holds |
|---|---|
| `hotpsa.dump` | the database: everything you entered |
| `hotpsa-files.tar.gz` | attached files |
| `.env` | the secrets |

Whoever has them can read your data, so keep them where only you can.

## Restore

⚠️ This replaces everything that is in HotPSA now.

On a new machine, do the steps of [Install](/docs/install) first, but use the `.env` of the backup in step 2 and do not register. Use the version of HotPSA that made the backup.

```bash
docker compose stop app
docker compose exec -T db dropdb -U objectstack myapp
docker compose exec -T db createdb -U objectstack myapp
docker compose exec -T db pg_restore -U objectstack --no-owner --exit-on-error --dbname=myapp < hotpsa.dump
docker compose start app
docker compose exec -T app tar -xz -C /srv/app < hotpsa-files.tar.gz
```

Then sign in, and look at a project and a timesheet. Try a restore once before you rely on it.
