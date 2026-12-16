# messmate — MessApp mobile client

An Expo + React Native app for the MessApp API. It runs on an Android emulator,
on a real phone through Expo Go, and in a desktop browser — the browser is the
easiest target if you just want to click through it or record a screen capture.

## What's in it

Signed in as a **manager**:

| Tab | What it does |
| --- | --- |
| Overview | Month KPIs (total bazar, meal rate, total meals, rest balance), pending-request alert, and where every member stands |
| Meals | Day-by-day meal sheet — a ± stepper per member in half-meal steps, plus "everyone 1 meal" and "clear the day" |
| Money | Bazar, deposits and shared costs (rent, wifi, gas, khala) with add / edit / delete |
| Requests | Approve or reject members' meal-change requests; approving writes the meal straight into the sheet |
| More | Mess months, members (add people, hand out logins, mark who left), the full month report with PDF/Excel export and month close, change password |

Signed in as a **member**: their own balance breakdown, their own meal history,
a read-only view of the money, and a form to request a meal change.

## Run it

1. **Start the API** from the repository root:

   ```
   dotnet run --project MessApp.API --launch-profile http
   ```

   It listens on `http://localhost:5008`. The `http` profile matters — the
   `https` profile redirects to a port whose development certificate a phone or
   emulator will not trust.

   The API needs `SeedManager:Password` set before it will create its first
   manager account. `MessApp.API/appsettings.Development.example.json` is a
   working copy: save it as `appsettings.Development.json` (git ignores that
   name) and the first run seeds a manager.

2. **Add demo data** (optional, but an empty app is a dull demo):

   ```
   node tools/seed-demo.mjs
   ```

   This creates six housemates, the current mess month, ~16 days of meals,
   bazar, deposits, shared costs and two pending meal requests. It is safe to
   re-run — it skips whatever already exists.

3. **Start the app** in this folder:

   ```
   npm install          # first time only
   npx expo start --web     # browser
   npx expo start --android # Android emulator
   npx expo start           # then scan the QR code with Expo Go
   ```

## Sign in

After running the seed script:

| Role | Phone | Password |
| --- | --- | --- |
| Manager | `01700000000` | `Manager123` |
| Member (Piyash) | `01722222222` | `Piyash123` |
| Member (Jewel) | `01711111111` | `Jewel1234` |

These are local demo credentials. Change them before this touches a real server.

## Where the app looks for the API

`localhost` means "this device", so the right host depends on where the app is
running. The app picks a sensible default and you can always override it:

| Running on | Address used |
| --- | --- |
| Browser, iOS simulator | `http://localhost:5008` |
| Android emulator | `http://10.0.2.2:5008` — the emulator's alias for your PC |
| A real phone | **you must set this**: your PC's LAN IP, e.g. `http://192.168.1.25:5008` |

To override, copy `.env.example` to `.env`, set `EXPO_PUBLIC_API_URL`, and
restart Expo. For a real phone the device and the PC must be on the same Wi-Fi
and the PC's firewall has to allow port 5008. The address the app is using is
printed under the sign-in form and on the More tab, which makes a failed
connection quick to diagnose.

Browser requests are subject to CORS. `MessApp.API/appsettings.json` lists the
Expo dev-server origins (`http://localhost:8081` and friends) under
`Cors:AllowedOrigins`; add your own origin there if you serve the app elsewhere.

## Notes

- **PDF and Excel export** works in the browser, where the app can attach the
  JWT, fetch the file and hand it to the download manager. On native the report
  is on screen but the download buttons are replaced by a note, because the
  export endpoints need an `Authorization` header that a plain link cannot send.
- **Closing a month** is deliberately irreversible in the API: it snapshots every
  member's final figure and locks the month. The app asks for confirmation and
  then shows every screen in read-only mode.
- **Sessions** are kept in Expo SecureStore on native and in `localStorage` on
  web, and an expired token is discarded on launch rather than used.
