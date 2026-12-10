# Crossed Wires

A private, Codenames-inspired red-versus-blue word game for Kayla's holiday table. Original branding, artwork and independently curated word packs. Next.js + Supabase, deployed on Vercel. No player emails, passwords or app installs.

## Try Locally

Node.js 22+ recommended.

```bash
npm install
npm run dev
```

Open http://localhost:3000/practice for a fully local sample game. The practice player selector intentionally allows viewing all sample roles; it is not a multiplayer room. Real rooms require the Supabase setup below. Practice rounds reset on refresh, but settings and custom words are saved in this browser. Practice never sends sample state to the database.

## One-Time Supabase Setup

1. Create a project at https://supabase.com/dashboard. In Authentication -> Sign In / Providers enable **Anonymous Sign-Ins**. Players receive a persistent guest identity silently; the nickname is not a credential. Use the same browser/profile to reclaim a seat. Clearing storage or changing devices creates a new identity.
2. Run `supabase/migrations/001_game.sql` once in SQL Editor. It creates private room state, member-only sanitized snapshots, atomic persistence and rate limits. Only `room_updates` joins the Realtime publication. Do not expose `room_states` or add permissive policies to it.
3. Enable **Cron** in Database -> Extensions / Integrations, then run `supabase/schedule.sql`. This schedules a one-second clock sweep and deletes rooms inactive for two days. Check that both jobs appear and succeed in Cron. If Cron is unavailable, active clients' requests still enforce server deadlines; unattended expiry then waits for a request. Do not substitute Vercel Hobby's daily cron for game clocks.
4. Add these values to a local `.env.local` and to Vercel's project environment variables:

| Variable | Value | Visibility |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Public |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (legacy anon key also works) | Public |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy service-role key, or server secret key | **Server only** |

The variable names are listed in `.env.example`. Enter secrets directly in the editor or provider dashboard, not chat. Never prefix the service-role key with `NEXT_PUBLIC_`, commit it, or put it in a screenshot. Restart the dev server after changing environment variables. Browser-visible values are set at build time.

The server verifies each guest token with Supabase Auth before reading state and checking roles. All game writes go through the Next.js API. The service-role key deliberately bypasses RLS on the server; it must stay private. Browsers cannot read full match state, change seats by writing tables, or call privileged SQL functions. Guessers and displays receive no unrevealed card colors. Spymasters receive their role-checked key only through an uncached API response. Public realtime events contain the sanitized snapshot only, never private keys.

## Vercel Deployment

1. Publish this project to your own Git repository and import it at https://vercel.com/new. Use the detected Next.js settings and `npm run build`.
2. Set the three environment variables above for Production. Use a separate Supabase project for Preview builds, or omit preview secrets so previews stay practice-only; avoid testing against active family rooms.
3. Deploy. Visit the production URL, create a room, and scan its QR code with a second phone. Redeploy after changing public environment values.

No custom domain is necessary. The `.vercel.app` URL works. Free tiers may cover a family evening but are not guaranteed: check current database, auth, realtime and Vercel limits. Keep the project awake and verify it shortly before the gathering.

## Game Night

- Host creates a room; everyone else uses its QR/link or six-character code and a nickname.
- First arrivals receive Red guesser, Blue guesser, Red spymaster and Blue spymaster seats. Host can swap seats in the lobby. Everyone seated marks ready before starting.
- Two spymasters, one on each team, see the key. Host authority alone never grants a key. The separate shared-display route uses a different guest storage key even in the same browser, and has no game controls or private key toggle.
- Guess captains confirm reveals. Expanded teams can discuss together, but only one captain per team submits guesses. People arriving mid-round wait until the next lobby, even in expanded mode.
- Queue order is FIFO. Ready, connected waiting players are selected first when the host chooses Rotate players; incumbents fill remaining seats. Rotated-out incumbents go to the back. Seats are not reassigned during a round. Host can swap an absent player with a waiting guest in the lobby.
- Guests reconnect automatically; polling backs up realtime. After 90 seconds without a host heartbeat, a connected guest inherits hosting. A spymaster absent for 90 seconds pauses the game when another viewer refreshes. Host can resume or end a paused round without scoring; a new round always gets a new key.
- Sound starts only after pressing the sound control. Mobile browsers may suppress it while asleep; deadlines are enforced on the server, not by the sound or the browser clock.

## Rules And Presets

Classic uses 25 words: the randomly selected starting team has 9 agents, the other has 8, with 7 bystanders and 1 assassin. A spymaster gives one word and a count. Guessers may make up to count+1 guesses, or stop after at least one guess. Counts 0 and Unlimited allow unrestricted guessing for that turn. Opponent/bystander guesses end the turn. Revealing an assassin loses immediately; completing either team's agents awards that team immediately, including during the opponent's turn.

Exact matches to unrevealed board words and multiword clues are rejected. Humans adjudicate subtler clue rules such as word forms, proper nouns and meanings; there is no AI referee.

- **Double Trouble:** 2 assassins and 6 bystanders; team agent counts stay 9/8. Either assassin loses.
- **High Stakes:** exact declared count, no bonus guess, no zero/unlimited clue, no voluntary early stop. Wrong cards and timeouts still end the turn. Count must be 1..remaining agents.
- **Blitz:** adjustable 30-second clue and 45-second guessing preset.
- **Timers:** off, separate clue/guess budgets, one shared turn clock, or per-team time banks. Clue expiry forfeits the turn; guess expiry ends guessing. Empty team bank loses. Host pause preserves remaining time and does not charge paused time to a bank.
- **Words:** Everyday, Holiday, Food, Movies and Family/custom. Custom lists need 25 unique words, each 1-14 ASCII letters/numbers/spaces/apostrophes/hyphens. Non-repeated words are preferred when the pool permits. Word pools never determine key colors.

Choose one rules preset; themes and clocks compose with it. Settings and roles stay fixed during active rounds. End-of-round results reveal the full key and retain the clue trail. Wins persist in the room; rematches reset ready states.

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Unit tests cover rules, projections, role freezing, queue fairness and timers. PGlite executes the actual migration in embedded Postgres with test Auth roles, checking table/RPC permissions, membership RLS, atomic stale-version rejection, rate limits and timer expiry. This does not replace production Supabase Auth/Realtime/Cron verification.

Playwright checks practice workflows and screenshots at desktop and phone sizes. An optional real-backend suite creates disposable rooms with independent browser contexts. Run only against a test project: set `RUN_LIVE_TESTS=1` in your shell and run `npm run test:e2e`. The Next server needs the same configured Supabase environment. Never point this test at a game in progress.

Before game night, rehearse four phones + a TV on the same Wi-Fi: create, join, assign roles, ready, clue, reveal, pause/resume, background one phone, reconnect, finish and rotate. Verify Cron expiration and that only the two spymasters receive colors for unrevealed cards. Check phone portrait readability and sound on the actual devices.

Supabase anonymous sign-ins default to 30/IP/hour. A household shares an IP; repeated fresh browser contexts can hit this. Review Auth rate limits and reuse guest sessions. Enable invisible CAPTCHA/Turnstile if making the URL broadly public (the current client would need its challenge token wired into guest sign-in). Nicknames/room codes are not protection against a determined invite recipient. Rooms expire automatically; anonymous Auth users do not. Set an appropriate retention process for expired anonymous users in this dedicated project. No public matchmaking, accounts, voice/video, AI clues or offline multiplayer in this release.
