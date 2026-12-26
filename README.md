# Padelboys

Retro pixel-art PWA for a group of friends to plan padel nights and log set scores. ELO ranking, rivalries, best duos, streaks.

The original design documents, from before sign-in and court booking. Where they disagree with the code, the code is right:

- [docs/spec.md](docs/spec.md): user stories, domain model, decisions
- [docs/design-mock.html](docs/design-mock.html): the first design of every screen (open in a browser)

## Stack

Vite + React static PWA · Supabase (Postgres + RLS, Realtime, Edge Functions for web push) · deployed via git-based host with preview URLs.

## Development

```
npm install
npm run dev      # local dev server
npm run build    # production build to dist/
npm run preview  # serve the production build locally
```

On-phone check without deploying: `npm run dev -- --host` and open `http://<mac-ip>:5173` on the iPhone (same wifi network). PWA install/push need HTTPS — use a preview deploy URL for that.

Players sign in with Google; the first login picks a username and creates the player, and the first account is the admin (see [Accounts](#accounts-google-sign-in)).

## Accounts (Google sign-in)

Every player is a Supabase Auth user. The roster is whoever has signed up, and the **first account created becomes the admin**. The database rejects anything not signed in, so Google has to be set up before anyone can use the app:

1. **Google Cloud** (console.cloud.google.com): APIs & Services → OAuth consent screen (External, add your app name and email) → Credentials → Create credentials → OAuth client ID → *Web application*.
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Copy the client ID and client secret.
2. **Supabase** → Authentication → Sign In / Providers → Google: enable it and paste the client ID and secret.
3. **Supabase** → Authentication → URL Configuration:
   - Site URL: your production URL, e.g. `https://<your-app>.vercel.app`
   - Redirect URLs: add the production URL, `http://localhost:5173` for local dev, and your Vercel preview pattern (e.g. `https://*-<your-vercel-team>.vercel.app/**`) if you test on previews.
4. Apply the migrations (`npx supabase db push`). The accounts migration removes the placeholder players that the first migration seeds.
5. Sign in first yourself, so that you become the admin.

On iPhone, sign in from the installed home-screen app itself, and check the whole flow on a real phone after deploying. iOS sometimes handles OAuth redirects in home-screen apps differently from Safari.

## Games with several possible times

A planned game has 1 to 5 possible times; players tap the ones they can make. With more than one time it is a vote (`propose_times()`). Every time is an ordinary `game_nights` row; the rows of one vote share a `vote_id`. The first time with a court request wins, which happens by itself at 4 players. As long as it has one, the other times are hidden and closed; when the booking fails or is cancelled, they are back.

## Court booking

A game requests its court by itself as soon as 4 players have joined. Players with booking rights (the admin, plus whoever the admin allows under the account tab) can tap **BOOK NOW** to book it before that. The app never talks to the external booking tool itself: a booking agent on the admin's own machine, with the admin's own sign-in, picks requests up and reports the outcome. When that sign-in expires, the admin gets a push. The agent lives outside this repo.

- `court_bookings`: one row per booking request, by hand or automatic (`auto`). An automatic request is withdrawn when a player leaves before the court is booked. Status: `requested` → `queued` (week not open yet) → `booked` / `failed`; cancelling a booked court goes through `cancel_requested` → `cancelled`. Clients only use `request_court_booking()` and `cancel_court_booking()`.
- `court_availability`: one row with the agent's latest snapshot of when a court is free (no names).
- `booking-agent` Edge Function: the agent's only way in, authenticated with its own secret instead of a database key.

Setup, once:

```
# a long random secret, shared only between Supabase and the agent
openssl rand -base64 48
 npx supabase secrets set AGENT_SECRET=<that secret>      # leading space: keeps it out of shell history
npx supabase db push --remote
npx supabase functions deploy booking-agent               # verify_jwt is off for it in config.toml
```
