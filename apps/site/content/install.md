---
title: Install
description: On your own server, with Docker and PostgreSQL.
---

⚠️ HotPSA is a preview version and has no released version yet. These steps install what is being built. Use them to try it, and do not run your business on it.

You need a server with Git and [Docker](https://docs.docker.com/engine/install/) with Compose. To look around on your own computer, [try the demo company](/docs/try) instead. It brings people and hours, and an installation does not.

## 1. Get It

```bash
git clone https://github.com/objectstack-ai/hotpsa.git
cd hotpsa
```

## 2. Create the Secrets

Do this once, and keep the file `.env` safe. With new secrets HotPSA can no longer read what it stored with the old ones.

```bash
(umask 077; cat > .env <<END
POSTGRES_PASSWORD=$(openssl rand -hex 32)
OS_AUTH_SECRET=$(openssl rand -hex 32)
OS_SECRET_KEY=$(openssl rand -hex 32)
END
)
```

## 3. Set the Address

People can sign in only at the address that HotPSA knows. Write yours in place of `http://localhost:8080`. The file also keeps attached files when HotPSA is updated, and lets only the server itself reach the port:

```bash
cat > docker-compose.override.yml <<'END'
services:
  app:
    ports: !override
      - "127.0.0.1:8080:8080"
    environment:
      OS_BASE_URL: http://localhost:8080
    volumes:
      - files:/srv/app/.objectstack
volumes:
  files:
END
```

## 4. Start It

⚠️ **For use from other computers,** put a web server with HTTPS on the same machine in front of `http://localhost:8080`, and use its `https://` address in step 3. That is the only way in from outside. Do not take `127.0.0.1` out of the file instead: Docker opens its ports past firewalls such as `ufw`, the connection is not encrypted, and whoever registers first owns the installation.

```bash
docker compose build
docker compose run --rm --user root --entrypoint chown app -R node:node /srv/app/.objectstack
docker compose up -d
```

The second command is needed only this once: it lets HotPSA write the attached files. After a few seconds this answers `"status":"ready"`:

```bash
curl http://localhost:8080/api/v1/ready
```

## 5. Register

Open `/_console/` at your address, for example <http://localhost:8080/_console/>, and choose **Create the owner account**. Do it at once.

HotPSA comes with a few sample customers, rate cards and projects, without people.

Go on with [For the Administrator](/docs/manual/administrator#the-first-steps).
