---
title: Update
description: Move to a newer version, with a backup first.
---

⚠️ HotPSA has no released version yet. Until there is one, nobody promises that your data survives an update.

1. Make a [backup](/docs/run/backup).
2. Keep that backup until you have seen that the new version works. Its `hotpsa-version.txt` names the version you can go back to.
3. Get the new one and start it:

   ```bash
   git checkout main
   git pull
   docker compose build
   docker compose up -d
   ```

4. Sign in, and look at a project and a timesheet.

Fields that you [added yourself](/docs/make/first-change) are in the database. An update does not touch them.

**Something is wrong?** Go back with `git checkout "$(cat hotpsa-version.txt)"`, run `docker compose build` and `docker compose up -d`, and [restore the backup](/docs/run/backup#restore). Do not start the old version on a database that the new one has changed.
