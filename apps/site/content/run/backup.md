---
title: Back Up and Restore
description: What to keep, how to make a backup, and how to come back from it.
---

Run these commands in the directory `hotpsa`, as under [Install](/docs/install). HotPSA can keep running during a backup.

## Back Up

```bash
docker compose exec -T db pg_dump -U objectstack --format=custom myapp > hotpsa.dump
docker compose exec -T app tar -cz -C /srv/app .objectstack > hotpsa-files.tar.gz
git rev-parse HEAD > hotpsa-version.txt
```

Keep these four files together, on another machine:

| File | Holds |
|---|---|
| `hotpsa.dump` | the database: everything you entered |
| `hotpsa-files.tar.gz` | attached files |
| `hotpsa-version.txt` | the version of HotPSA that made the backup |
| `.env` | the secrets |

Whoever has them can read your data, so keep them where only you can.

## Restore

⚠️ This replaces everything that is in HotPSA now.

**On a new machine,** put the four files into the directory `hotpsa` after step 1 of [Install](/docs/install), and get the version that made the backup:

```bash
git checkout "$(cat hotpsa-version.txt)"
```

Then do steps 3 and 4 there. Leave out step 2, because you have the `.env` of the backup, and do not register.

**Then, or on the same machine,** bring back the data and the files:

```bash
docker compose stop app
docker compose exec -T db dropdb -U objectstack myapp
docker compose exec -T db createdb -U objectstack myapp
docker compose exec -T db pg_restore -U objectstack --no-owner --exit-on-error --dbname=myapp < hotpsa.dump
docker compose start app
docker compose exec -T app tar -xz -C /srv/app < hotpsa-files.tar.gz
```

Then sign in, and look at a project and a timesheet. Try a restore once before you rely on it.
