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

Rotating this key invalidates every token already issued; everyone signs in
again. The app handles that on its own: any 401 on an authenticated request
clears the stored session and returns to the login screen with a notice.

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

The app is bare React Native — no Expo, no cloud build service. It is built
locally with Gradle, so you need the JDK and the Android SDK:

```powershell
winget install --id Microsoft.OpenJDK.17 -e
winget install --id Google.AndroidStudio -e
```

Open Android Studio once so it downloads an SDK platform, then confirm
`ANDROID_HOME` is set (it is usually `%LOCALAPPDATA%\Android\Sdk`).

### Point it at the API

Set `PRODUCTION_API_URL` in `mobile/src/api.ts` to the deployed base URL. It is
compiled into release builds; there is no environment variable to forget. Debug
builds ignore it entirely and use `10.0.2.2` (the emulator's alias for this PC),
or `DEV_LAN_URL` in the same file when testing on a real phone over Wi-Fi.

### Create the upload keystore — once, and back it up

```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore messapp-upload.keystore \
  -alias messapp -keyalg RSA -keysize 2048 -validity 10000
```

Keep it **outside** the repository. Then put the credentials in
`%USERPROFILE%\.gradle\gradle.properties`, which is also outside the repo:

```properties
MESSAPP_STORE_FILE=C:/keys/messapp-upload.keystore
MESSAPP_STORE_PASSWORD=...
MESSAPP_KEY_ALIAS=messapp
MESSAPP_KEY_PASSWORD=...
```

Losing this key means Play Store will never accept another upload for
`com.messapp.mobile`. Back it up somewhere you will still have in five years.

If those properties are absent the release build still succeeds, but it signs
with the **debug** key and prints a warning. That is fine for passing an APK to
housemates and unacceptable for the Play Store.

### Build

```bash
cd mobile
npm run build:apk      # android/app/build/outputs/apk/release/app-release.apk
npm run build:aab      # android/app/build/outputs/bundle/release/app-release.aab
```

Release builds set `usesCleartextTraffic="false"` from the build type, so a
release APK cannot talk to a plain-HTTP API even by accident. Debug builds
allow it, which is what makes LAN testing work.

Share the `.apk` directly. Installers must allow "install from unknown
sources"; updates are manual, so bump `versionCode` and `versionName` in
`mobile/android/app/build.gradle` when you reissue.

### Icons and splash

`tools/make-app-icons.ps1` generates every launcher density, the adaptive and
monochrome layers, and the splash mark, from one definition. Hand-edited PNGs
under `res/` are overwritten the next time it runs.

---

## Backups

Neon's **instant restore** is a rewind inside Neon, not a backup, and the window
is short: 6 hours on Free (capped at 1 GB of history), 1 day by default on Launch
and Scale, configurable to 7 and 30 days respectively. A deleted project can be
recovered for 7 days, after which it is gone permanently.

That window is the problem for this app. Mess accounting is reconciled at
month-end, so a wrong or missing entry typically surfaces *weeks* after it was
made — long past any Neon restore point. Migrations also run automatically on
startup (`db.Database.Migrate()` in `Program.cs`), so a bad migration reaches
production data on deploy with nothing taken beforehand.

Neon's own guidance is to keep a logical backup outside Neon for disaster
recovery. The database is tiny — a full `pg_dump` of a seeded month is ~25 KB,
~4 KB gzipped — so keeping a long history costs effectively nothing.

### What runs

`.github/workflows/backup.yml` runs `tools/backup-db.sh` nightly at 19:00 UTC
(01:00 Asia/Dhaka) and on demand from the Actions tab. Each run:

1. dumps the database with `pg_dump --no-owner --no-acl`,
2. gzips it and rejects the result if it is empty or missing the `Members` table,
3. **restores it into a throwaway Postgres and counts rows** — so every run
   proves the backup is usable, not merely present,
4. uploads it to R2 under `db/<year>/<month>/messapp-<timestamp>.sql.gz`,
5. also attaches it to the workflow run for 14 days, as a copy that does not
   depend on R2.

Run the identical script yourself before trusting the schedule:

```bash
DATABASE_URL='postgresql://…direct-host…/neondb?sslmode=require' \
VERIFY_DATABASE_URL='postgresql://postgres:pass@localhost:5433/postgres' \
./tools/backup-db.sh
```

### Secrets it needs

| Secret | Value |
| --- | --- |
| `NEON_DIRECT_DATABASE_URL` | the **direct** Neon URL — the host *without* `-pooler` |
| `R2_BACKUP_BUCKET` | e.g. `messapp-backups` (a separate bucket from receipts) |
| `R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | an R2 token scoped to that bucket |

`pg_dump` **cannot** run through Neon's pooled endpoint — PgBouncer in
transaction mode rejects the session-level work a dump needs. The script refuses
a `-pooler` URL outright rather than risk a partial dump that still exits 0.

### Retention

Set a lifecycle rule on the backup bucket (R2 → bucket → Settings → Object
lifecycle rules) to expire objects after **90 days**. That covers two full
billing cycles, which is the window in which a bad entry actually gets noticed.
A lifecycle rule is better than deleting from the job: it keeps working when the
job is broken, and the token never needs delete permission.

### Restoring

```bash
# 1. Fetch the dump you want from R2 (console, or any S3 client).
# 2. Restore into a FRESH database first and look at it — never straight over production.
createdb messapp_restore
gunzip -c messapp-2027-01-01T19-00-00Z.sql.gz | psql "$RESTORE_URL" -v ON_ERROR_STOP=1
psql "$RESTORE_URL" -c 'SELECT count(*) FROM "Members";'
```

To promote it, point `ConnectionStrings__DefaultConnection` at the restored
database rather than overwriting the live one, so the damaged copy survives for
comparison.

### Known limitations

- **GitHub disables scheduled workflows after 60 days of repository inactivity.**
  If the repo goes quiet, the backups stop silently. Check the Actions tab
  monthly, or push any commit to reset the clock.
- A nightly dump means up to 24 hours of data loss in the worst case. Neon's
  instant restore covers the recent end; the two are complements, not
  alternatives.
- The dump contains every row, including bcrypt password hashes. `backups/` and
  `*.sql.gz` are gitignored; treat the R2 bucket as sensitive and keep it
  private.

## Logging

Serilog writes **newline-delimited JSON to stdout** in Production, which is what
Fly.io collects — so `fly logs` is queryable by field rather than by grepping
prose. Development keeps a readable console instead.

One summary line per request carries the fields worth searching on:

| Field | Use |
| --- | --- |
| `TraceId` | the same value a 500 response hands the user — the link between a bug report and the log |
| `UserId`, `MemberId`, `Role` | who made the request |
| `StatusCode`, `Elapsed` | numbers, so you can filter `StatusCode >= 500` or sort by slowest |
| `ClientIp` | real only because `UseForwardedHeaders` runs first |

Levels: `>=500` and unhandled exceptions are Error, `>=400` Warning, everything
else Information. Successful `/health` probes drop to Verbose — Fly checks every
few seconds and would otherwise be the only thing in the log.

**Nothing logs request or response bodies**, and EF Core's sensitive-data logging
is off, so passwords and tokens never reach the log. The phone number is the
login name, so it is deliberately not enriched either — `UserId` identifies the
account instead. If you add logging, keep it to ids.

EF Core's SQL command logging is overridden to Warning. To see queries while
debugging, set `Serilog:MinimumLevel:Override:Microsoft.EntityFrameworkCore.Database.Command`
to `Information` — in development only, since parameter values can appear.

Configuration lives under the `Serilog` section of `appsettings.json` (the old
`Logging` section no longer applies: `UseSerilog` replaces the default providers).

### Finding one request

```bash
fly logs | grep 0HNR84VLVVQTI:00000001
```

That returns both the exception with its stack and the request summary.

## Also outstanding

- **Push notifications** are wired server-side to FirebaseAdmin, but the mobile
  app never calls `POST /api/me/push-token`, so nothing is ever delivered.
- **PDF/Excel export cannot be downloaded from the phone.** The endpoints
  exist and need a bearer token, which the app has no file-download path for.
  The report screen says so rather than offering a button that fails.
