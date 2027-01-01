# Deploying MessApp

Production shape: **Neon** (Postgres) ← **Fly.io** (the API, in Docker) ← **Cloudflare**
(DNS, TLS, WAF) ← **the Android app** (a signed APK you share directly).

Cloudflare does not run the API. Workers execute JavaScript and Wasm; ASP.NET Core
needs a .NET runtime. Cloudflare sits in front of Fly as DNS and proxy.

---

## 1. Neon

1. Create a project at [neon.tech]. Pick **AWS ap-southeast-1 (Singapore)** so it
   sits next to the Fly region below — cross-region round trips dominate latency.
2. Copy the **pooled** connection string. It looks like:

   ```
   postgresql://neondb_owner:PASSWORD@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```

   Paste it as-is. The API converts `postgres://` URLs into Npgsql's key/value
   format at startup, so no hand-editing is needed.
3. For local development, create a Neon **branch** and put its URL in
   `MessApp.API/appsettings.Development.json` (git-ignored) under
   `ConnectionStrings:DefaultConnection`. Developing against the same engine as
   production is the point of the move off LocalDB.

Migrations run automatically on startup, so the schema is created on first boot.

## 2. Secrets

`appsettings.json` ships **no** JWT key — `Jwt:Key` is an empty string there, and
the API refuses to start until a real one is supplied. Generate one per
environment:

```bash
openssl rand -base64 64
```

The original key (`ChangeThisToAVeryLong…`) was committed in `e66f144` and is
therefore public forever. It is on a denylist in `Program.cs` and is rejected in
**every** environment, Development included — do not copy it back out of history.

Where the key goes:

| Environment | Location |
| --- | --- |
| Local dev | `appsettings.Development.json` (gitignored) |
| Production | `Jwt__Key` environment variable / `fly secrets set` |

Rotating this key invalidates every token already issued; everyone signs in again.
The mobile app does not yet bounce a 401 back to the login screen, so after a
rotation users may need to force-close the app or sign out manually.

## 3. Fly.io

```bash
fly auth login
fly launch --no-deploy          # reserves a name; keep the existing fly.toml
```

Set the secrets (never put these in `appsettings.json`):

```bash
fly secrets set \
  ConnectionStrings__DefaultConnection="postgresql://neondb_owner:...@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require" \
  Jwt__Key="<the generated key>" \
  Jwt__Issuer="MessApp" \
  Jwt__Audience="MessAppUsers" \
  SeedManager__Phone="01700000000" \
  SeedManager__Password="<a strong first-manager password>" \
  Cors__AllowedOrigins__0="https://your-domain.com" \
  ReceiptStorage__Bucket="messapp-receipts" \
  ReceiptStorage__ServiceUrl="https://<account-id>.r2.cloudflarestorage.com" \
  ReceiptStorage__AccessKeyId="<R2 access key id>" \
  ReceiptStorage__SecretAccessKey="<R2 secret access key>"
```

## 3a. Receipt images (Cloudflare R2)

Receipt photos **must not** live on the container filesystem: Fly.io replaces the
machine on every deploy, so the images would vanish while the database kept
insisting they exist. The API refuses to start in Production unless
`ReceiptStorage__Bucket` is set.

1. Cloudflare dashboard → **R2** → *Create bucket*, name it `messapp-receipts`.
   Keep it **private** — the API proxies every download and enforces `[Authorize]`,
   so the bucket never needs public access.
2. **R2 → Manage API tokens → Create API token**, permission *Object Read & Write*,
   scoped to that one bucket. Copy the Access Key ID and Secret Access Key; the
   secret is shown once.
3. The endpoint is `https://<account-id>.r2.cloudflarestorage.com` (your account ID
   is on the R2 overview page). Region is always `auto`.
4. Set the four `ReceiptStorage__*` secrets above.

Free tier is 10 GB of storage with no egress charge, which is far more than a mess
will ever use for receipt photos.

Leaving `ReceiptStorage:Bucket` empty keeps receipts on local disk, which is the
right thing for `dotnet run` on your laptop and wrong everywhere else.

`SeedManager:*` only applies when the user table is empty — it creates the first
manager account. Change that password after the first sign-in.

```bash
fly deploy
fly logs            # watch migrations apply on first boot
curl https://<app>.fly.dev/health
```

## 4. Cloudflare

1. Add your domain to Cloudflare and point the nameservers at it.
2. Create a `CNAME` for `api` → `<app>.fly.dev`, **proxied** (orange cloud).
3. Set SSL/TLS mode to **Full (strict)**. Fly presents a valid certificate, so
   Flexible would needlessly downgrade the Cloudflare↔Fly leg to plain HTTP.
4. Tell Fly about the hostname so it issues a matching certificate:

   ```bash
   fly certs add api.your-domain.com
   ```

The API reads `X-Forwarded-Proto` and `X-Forwarded-For`, so it sees the real
scheme and client IP through both proxies.

## 5. The Android app

Point the build at the deployed API and build a signed APK:

1. In `mobile/eas.json`, replace `https://CHANGE-ME.your-domain.com` with
   `https://api.your-domain.com` in the `production-apk` profile.
2. ```bash
   cd mobile
   npx eas-cli@latest login
   npm run build:apk:prod
   ```

EAS generates and stores the signing keystore on first build. **Back it up**
(`eas credentials`) — losing it means future builds cannot update an installed app.

`mobile/app.config.js` derives Android's cleartext-HTTP permission from the API
URL, so an `https://` build automatically ships without it. Nothing to toggle.

Share the resulting `.apk` link. Installers must allow "install from unknown
sources"; updates are manual, so bump `version` in `app.json` when you reissue.

---

## Known gap: receipt images

`BazarReceiptService` writes uploads to `ContentRootPath/App_Data/bazar-receipts`
— a path inside the container. **Fly replaces the container on every deploy, so
uploaded receipts are lost.** Options, cheapest first:

- Move the store to **Cloudflare R2** (S3-compatible, no egress fees). The right
  fix, and it keeps the API stateless.
- Attach a Fly volume and mount it at `/app/App_Data`. Simpler, but pins the app
  to one machine, and the container currently runs as a non-root user that cannot
  write to a freshly mounted volume without an ownership fix.

Until one of these is done, treat receipt upload as non-durable.

## Also outstanding

- **Push notifications** are wired server-side to FirebaseAdmin, but the mobile
  app never calls `POST /api/me/push-token`, so nothing is ever delivered.
- `Microsoft.Bcl.Cryptography` 10.0.2 carries a known high-severity advisory
  (GHSA-jhxf-6qff-p2jg); it arrives as a transitive dependency and should be
  pinned to a patched version.
