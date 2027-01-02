---
title: Your First Change
description: Add a field of your own to HotPSA, without touching its source.
---

Your company writes down something that HotPSA has no field for. Take the purchase order number that a customer wants to see on everything. An administrator adds the field in a minute, and nobody has to stop working.

⚠️ Everyone sees it at once. Try it on the [demo company](/docs/try) first, signed in as the administrator.

## Add a Field

1. Open **Customers**. Press the name **Projects & Time** at the top left and choose **View in App Studio**.
2. Choose **Object**, and there **Customer**, if it is not open already. It says *Read-only*: HotPSA itself stays as it was installed, and your change is kept beside it.
3. Press **Add field**. Enter the **Label**, here *Purchase Order Number*, and choose the **Type**. Press **Create**.
4. Press **Save** at the top. *Saved, live now: Customer* confirms it.

Open a customer and press **Edit**. Your field stands under **Other**.

## After an Update

An update replaces HotPSA's own files. Your field and what was entered in it are in the database, and stay. We tried it: a field was added to an installed HotPSA and filled in, and a newer build was started on the same data. Both were still there.

Make a [backup](/docs/run/backup) before every [update](/docs/run/update) all the same.

## Before You Go On

- **Does the field hold money?** Everybody who can open the record may see it. HotPSA hides its own money fields by position, and knows nothing about yours. Do not put a cost or a salary into a field of your own.
- **Think of the type first.** Changing it later can cost what people have entered.
- **Be careful with *Required*.** Everybody who creates a customer then has to fill it in.

For new rules or screens, change the source: [AGENTS.md](https://github.com/objectstack-ai/hotpsa/blob/main/AGENTS.md) says how the repository is laid out.
