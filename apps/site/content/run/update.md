---
title: Update
description: Move to a newer version, with a backup first.
---

⚠️ HotPSA has no released version yet. Until there is one, nobody promises that your data survives an update.

1. Make a [backup](/docs/run/backup).
2. Write down which version you have, in case you want to go back: `git rev-parse HEAD`
3. Get the new one and start it:

   ```bash
   git pull
   docker compose build
   docker compose up -d
   ```

4. Sign in, and look at a project and a timesheet.

Fields that you [added yourself](/docs/make/first-change) are in the database. An update does not touch them.

**Something is wrong?** Go back with `git checkout` and the version you wrote down, run `docker compose build`, and [restore the backup](/docs/run/backup#restore). Do not start the old version on a database that the new one has changed.
