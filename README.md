# Lane Nine

*Formerly Grocery Run. The repository, Docker service, database and backup folder names keep the old name, so nothing on the server had to move.*

Shared family grocery lists that work like iOS Reminders. It's an installable PWA backed by a small self-hosted Node server.

- **Accounts:** email and password, plus **Continue with Google** once it's configured. The first account is free to create; after that, people join through a list's invite link.
- **A list per store** (the regular grocery store, Costco, Trader Joe's…) with a color and icon. Each person orders their own lists screen (tap **Edit**).
- **Sharing:** tap the person icon on a list to see who's on it and send an invite link. Owners can remove people and reset the link; anyone else can leave. Only the owner can delete a list.
- **Sections per list:** `•••` → **Edit Sections** to drag sections into the order you walk that store, rename them, add or delete them, and edit the words that sort new items into each. Changes only affect new items.
- **Auto-sorting** matches words in the item's name. When several match, the one nearest the end wins ("chocolate milk" is milk, "orange juice" is juice), and "frozen" or "canned" anywhere wins over everything but a learned name.
- **Always put X in Y:** hold a finger on an item (or swipe it, or tap ⓘ) → **Move**, and pick a section. That list remembers the item for next time and says so, with an **Undo**: "Oat milk" can live in Frozen at Costco and in Dairy everywhere else.
- **Items:** tap **New Item**, type, press return, and keep typing. "2 avocados" sets the quantity.
- **Check off** an item and it stays where it is for a moment, then hides. Show or clear completed items from the `•••` menu. The quantity sits at the right end of the item's line; **Hide Notes** in the same menu drops the line of notes under each item (per list, on this phone).
- **Swipe left** to flag or delete. A long swipe deletes.
- **ⓘ on every item** shows who added it and when, plus who checked it off. **Edit Details** covers notes, quantity, section, flag, and moving to another list.
- **History** (the clock icon) for each section shows the last 10 items checked off, with who added and completed each one, and a button to add an item again. The server keeps this log, so it survives **Clear Completed**.
- **Import from a recipe:** tap **From Recipe**, paste a link, paste the whole recipe as text, or take a **photo** of a cookbook page or recipe card (**Take Photo** opens the camera; **Choose Photos** picks from the library; up to 4 pages; needs Claude), review the cleaned-up items, and add them. Staples like salt and oil, and anything already on the list, start unticked. Each item can go to a different list (milk to Costco, herbs to the market), and the recipe is tagged with every list that got some of it. Each item's notes say which recipe it's for.
- **Recipes:** imports are saved (switch it off per import) with their steps, photo and a link back to the source. Importing from **Recipes** asks which list it's for, starting on the list this phone used last time; the **Add to** picker stays on the ingredient review too, and changing it moves every ingredient to that list at once. Anyone on a list a recipe was added to can find it under **Recipes** on the home screen, search it (titles, ingredients and steps), filter by list, edit it, add its ingredients to any list again, and open **Cook**: big type, tick-off ingredients, step-by-step with Next/Back, and the screen kept awake (on iPhones and iPads before iOS 18.4, whose Home Screen apps ignore the wake lock, by a tiny silent looping video, `public/keep-awake.mp4`, from NoSleep.js, MIT). **Dish photos:** anyone who can see a recipe can give it a photo of the finished dish (tap **Add a photo of the dish**, or **Your photo** / **Change** on the picture). Tapping **Done** at the end of cooking offers the camera too. The photo replaces the source site's picture. **Ratings & comments:** everyone rates a recipe 1–5 stars (tap your stars again to take it back); the recipe box shows the average. Comments ("made it Sunday, needed more salt") sit at the bottom of the recipe; people delete their own, and whoever saved the recipe can delete any. Whoever saved a recipe can delete it; anyone else can remove it from their lists.
- **Cook on a kitchen screen:** with a smart display running TECHO5 set up (see [Kitchen screens](#kitchen-screens-optional)), every recipe gets a **Cook on Kitchen Screen** button that puts it in today's plan there: ingredients, one step at a time, timers from the step's own words, and the screen kept on. The display also shows your lists, with items to check off.
- **Suggestions** from past items as you type
- **Live sync:** websockets push every change to the other phones instantly.
- **Works offline.** Changes queue on the phone and sync when signal comes back. Conflicts resolve last-write-wins.

## Stack

React 19 + Vite + Tailwind v4 + shadcn-style components. Node 25 runs the server: Express, `ws`, and the built-in `node:sqlite`. There's no native build and no TS compile step for the server.

## Theme

All colors come from `src/theme.css`, which uses tweakcn's CSS variable format. To apply a tweakcn theme, open it on tweakcn.com, go to **Code**, copy the Tailwind v4 CSS, and replace the `:root` / `.dark` blocks. The app follows the system light/dark setting.

## Develop

```sh
npm install
npm run dev:server   # API + websocket on :3001
npm run dev:client   # Vite on :5173, proxies /api and /ws (also exposed on your LAN)
```

## Run in production

```sh
npm run build
npm start   # serves app + API on :3001
```

Or with Docker Compose (this is how it runs on the home server):

```sh
docker compose up -d --build     # first run and after every code change
docker compose logs -f           # logs
```

Settings and secrets live in `.env`, which is gitignored. The database is in `./data/grocery.db`, and the app backs it up every night (see [Backups](#backups)).

**First run:** the first person to open the app creates the first account, so do that yourself right after deploying. Then share a list with each family member.

### Prices & receipts (beta)

Off unless someone turns it on under **Account → Prices & receipts**, per person. With it on, a list:

- shows **≈ what's left will cost** under its name, from each item's last price times its quantity (groceries only, no tax);
- puts the names the family types for this store's products first in **suggestions**, most-bought first, with prices (never a receipt's formal product name);
- has **Receipts** in its ··· menu: scan a new one, and the list's receipt history by month with what each month's trips cost. Claude reads the photo (up to 4 for a long receipt), folds coupons into their items, handles things sold by weight, and matches each line to what was on the list for that trip, so `FAIRLIFE 2% CHOC MLK` becomes "Fairlife 2% Chocolate Milk" and remembers that you call it "chocolate milk". You check the reading and save; anything confirmed (receipt text, Costco item numbers, your own names) matches automatically next time. Reading takes a minute or two, so it runs in the background: the phone only has to get the photos to the server, then checks back every few seconds (bad signal in the store, closing the sheet, or Cloudflare's 100-second limit don't lose the reading). One that fails can be tried again from the stored photos, and when a receipt is saved, unsaved readings of the same receipt (retries) are removed.

Item details get a **Price** field and recent prices. Receipt photos are deleted after 7 days; the readings stay, so a receipt can be fixed or deleted later (deleting one removes the prices it brought in). Every list quietly records what gets checked off whether or not anyone has prices on, so suggestions already know the family's habits when someone turns them on. Needs `ANTHROPIC_API_KEY` for receipts; typed prices and the estimate work without it.

### Admin screen

The first account made on the server is the admin (or set `ADMIN_EMAILS`). Open it from **Account → Admin**. It shows:

- **People**: when each person was last active (to within an hour), how many devices they're signed in on, their lists, and how many items they've added and checked off. Only counts are shown, never what's on anyone's lists. For someone who can't sign in, you can email them a reset link, make a temporary password to read out to them, or sign them out everywhere.
- **Invites**: single-use links that give someone their own account without adding them to one of your lists. Each link works for 14 days. With email set up it can be sent for you; otherwise share the link. Their name and email are filled in on the sign-up form.
- **Totals and server**: this week's activity, and whether backups and the NAS copy are healthy.
- **Claude usage**: every Claude call (recipe links, pasted recipes, recipe photos, re-adding a recipe, receipts) is logged with who, which list, tokens in and out, and an estimated cost from standard API prices (`server/usage.ts`). Last 30 days and all time, by use, person or list, plus the 25 most recent calls with how long each took. Failed calls that still came back (cut off or declined) are logged too, since they are billed.

Non-admins get a "not found" for anything under `/api/admin`.

### Accounts from the command line

There's no email verification. Without Resend configured, you can also reset a forgotten password from the server:

```sh
docker compose exec grocery-run node server/cli.ts users
docker compose exec grocery-run node server/cli.ts reset-password someone@example.com   # prints a temporary password
```

### Backups

The server copies the database to `data/backups/` when it starts and once a day after that. It uses SQLite's backup feature, so the copy is consistent even while the app is busy. Each copy is checked before it's kept. It keeps the 14 newest, plus the newest of each week for 8 weeks; at about 200 KB each, that's a few MB in all.

**A second copy on another machine:** a backup on the same disk won't survive that disk. Set `BACKUP_MIRROR_DIR` to a folder mounted into the container, such as a NAS share, and every backup is copied there too. The folder must contain a file named `.grocery-run-backups` (its contents don't matter). That way an unmounted share is reported, instead of the copies silently landing in its empty mount point on this disk. Here, `compose.yaml` mounts `/data/apollo/grocery-run-backups` on the NAS.

**Is it working?** `GET /api/health` fails when the last backup failed, the second copy failed, or the newest backup is more than 30 hours old. Docker's health check uses it, so the container shows as **unhealthy** in `docker ps` and Portainer.

```sh
docker compose exec grocery-run node server/cli.ts backups   # list them, with a health report
docker compose exec grocery-run node server/cli.ts backup    # back up now, e.g. before something risky
```

**Restore** with the app stopped. The database being replaced is saved first as `pre-restore-<time>.db`, so a restore can be undone the same way.

```sh
docker compose stop
docker compose run --rm grocery-run node server/cli.ts restore grocery-2026-11-08.db
docker compose start
```

Phones reload the restored lists when they reconnect, and changes a phone made offline are sent again on top. Accounts and sign-ins created after the backup are gone, so those people sign in or sign up again.

### Password reset emails (optional)

1. In [Resend](https://resend.com), verify a domain you own and create an API key.
2. In `.env`, set `RESEND_API_KEY`, `EMAIL_FROM` (an address on that domain), and `PUBLIC_URL`. Then run `docker compose up -d`.

The sign-in screen then shows **Forgot password?**, which emails a one-hour, single-use link.

### Google sign-in (optional)

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** of type **Web application**. Set up the consent screen first if asked: External, with just your app name and email.
2. Under **Authorized redirect URIs**, add `https://<your domain>/api/auth/google/callback`.
3. In `.env`, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_URL`. Then run `docker compose up -d`.

A Google account with the same email as an existing account gets connected to it. Because emails on password accounts aren't verified, connecting Google removes that account's password and signs out its other sessions; the person can add a new password under **Account**. New Google users still need an invite link.

### Kitchen screens (optional)

A smart display running [TECHO5](https://github.com/HuskerMinion/techo5) (a Lenovo ThinkSmart View, an Echo Show) can show Lane Nine through TECHO5's [Mealie add-on](https://github.com/nachtschatt3n/techo5-mealie). You don't need Mealie: `server/mealie.ts` answers the few Mealie requests the add-on makes.

1. In the app, open **Account** → **Kitchen screens**, name the screen and tap **Add**. Keep that page open: the token is only shown once.
2. On the display's setup page, go to **System** → **Add-ons**, install **Mealie** and open its settings. Paste in the address (`https://<your domain>/api/mealie`) and the token, then press **Test**. It should say "signed in".
3. To say "next step" with your hands full, import the add-on's [voice blueprint](https://github.com/nachtschatt3n/techo5-mealie/blob/main/blueprints/automation/techo5_mealie_by_voice.yaml) into Home Assistant.

If something in front of the domain (Cloudflare's bot checks, say) blocks the display, use `http://<server IP>:3001/api/mealie` instead. The token then crosses your home network unencrypted.

A screen acts as whoever added it: it shows their lists and recipes, and what's checked off on it is credited to them. Its token can't open anything else in the app. Removing the screen, or **Sign Out Everywhere** on the admin screen, cuts it off; changing your password doesn't.

What the add-on can't do: browse all your recipes (only the ones sent to it that day), tick off ingredients as you cook, or change amounts with the servings. Ingredients are kept as written, so **−** and **+** there change only the number of servings.

**Opening the recipe right away.** The add-on re-reads its plan every five minutes, so a recipe can take that long to appear if the plan is already up; saying "what are we cooking today" fetches it at once. To have the button open the recipe on the screen itself, add this automation to Home Assistant, with your display's name in place of `kitchen` and a long random `webhook_id`:

```yaml
alias: Lane Nine, cook on kitchen screen
triggers:
  - trigger: webhook
    webhook_id: lane-nine-CHANGE-ME
    allowed_methods: [POST]
    local_only: true
actions:
  - action: esphome.kitchen_addon_command
    data:
      addon: techo5-mealie
      command: show
      args: "{{ {'page': 'recipe', 'recipe': trigger.json.recipe} | to_json }}"
```

Then set `KITCHEN_WEBHOOK_URL=http://<Home Assistant>:8123/api/webhook/lane-nine-CHANGE-ME` in `.env` and run `docker compose up -d`. There's one address for the whole server, so it's only called for recipes an admin can see: other households' recipes stay off your screen.

### Nginx Proxy Manager

Add a Proxy Host with these settings:
- Scheme `http`, forward to this server's IP, port `3001`
- **Websockets Support: ON.** Live sync needs it.
- Cache Assets: off. The service worker handles caching, and a cached `sw.js` would delay updates.
- SSL tab: request a Let's Encrypt cert, then turn on Force SSL and HTTP/2.

| Env var | Default | |
|---|---|---|
| `PORT` | `3001` | |
| `DB_PATH` | `data/grocery.db` | SQLite file |
| `BACKUP_DIR` | `data/backups` | Nightly backups |
| `BACKUP_MIRROR_DIR` | *(unset)* | A second folder for each backup, ideally another machine's |
| `PUBLIC_URL` | from request | The app's address (https://lanenine.app), used in invite, reset, and Google links. Page loads at any other address that reaches the server (such as the old gr.homelab.gosselar.com) are redirected here, and an old Home Screen copy shows how to move. |
| `SESSION_SECRET` | stored in DB | Signs the Google sign-in handshake, and the picture links kitchen screens use |
| `SIGNUPS` | `invite` | `open` lets anyone create an account without an invite |
| `RESEND_API_KEY`, `EMAIL_FROM` | *(unset)* | Password reset and invite emails |
| `ADMIN_EMAILS` | first account | Comma-separated emails that can open the admin screen |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | *(unset)* | Continue with Google |
| `KITCHEN_WEBHOOK_URL` | *(unset)* | A Home Assistant webhook to call when a recipe is sent to a kitchen screen |
| `ANTHROPIC_API_KEY` | *(unset)* | Optional. Recipe import uses Claude to clean up ingredients, and falls back to the built-in rules if the call fails. |
| `RECIPE_MODEL` | `claude-opus-5-5` | Claude model for recipe cleanup |

### HTTPS (needed to install on iPhone)

iOS only installs PWAs and runs the offline service worker over HTTPS. Options:

- **Nginx Proxy Manager** (see above)
- **Tailscale** (no ports exposed): `tailscale serve --bg 3001`. Each family phone with Tailscale gets `https://<machine>.<tailnet>.ts.net`.
- **Caddy** with a domain: `groceries.example.com { reverse_proxy localhost:3001 }`

Then in Safari, tap **Share**, then **Add to Home Screen**.

## Recipe import: how it works

1. **Fetch** (`server/recipe/fetch.ts`): the server downloads the page, with a 12s timeout and a 5 MB cap. It refuses any address on a private network, so a link can't be used to probe your LAN. It identifies itself honestly, so sites that block automated requests get a "paste the ingredients instead" message.
2. **Extract** (`server/recipe/extract.ts`): reads the schema.org `Recipe` JSON-LD that recipe sites publish for search engines, and falls back to microdata. No HTML scraping.
3. **Clean** each line into title, quantity, notes, section, and whether it's a staple:
   - **Rules** (`server/recipe/ingredients.ts`): unicode fractions, units, parentheticals, prep words ("finely chopped"), costs like "($0.32)", "X or Y" alternatives, and canned goods. Duplicates are merged ("butter" in the crust and the filling).
   - **Claude** (`server/recipe/claude.ts`), when `ANTHROPIC_API_KEY` is set: one structured-output call that returns validated JSON, at low effort for speed. It's given the list's own section names (and sample words), so it sorts into *that store's* sections. Words the list has learned win over Claude's guess. Better on messy lines; usually costs a fraction of a cent per recipe.
4. **Save** (`server/recipes.ts`): the whole recipe (title, ingredients, steps, notes, photo *link*, source link) is stored with the cleaned shopping items, so adding it to a list again needs no second cleanup. The source site's photo isn't copied to the server; it loads from the site. Dish photos people take are shrunk on the phone (1600px, about 100–200 KB, plus a 640px thumbnail) and stored in the database, so the nightly backups include them. A recipe is visible to whoever saved it and to members of the lists it's tagged with; search uses SQLite FTS5. Pasted recipes are split into title, ingredients and steps by Claude (one call), or by headings like "Ingredients" and "Directions" without it.
5. **Photos** (`server/recipe/claude.ts` → `readPhotoWithClaude`): the phone shrinks each photo to 1568px (JPEG, which also converts iPhone HEIC), and one Claude call transcribes the recipe (title, book name if printed, servings, times, ingredients, steps, notes) and produces the shopping items. Typically 7–15 seconds and a few cents. Only the transcription is saved, never the photo. The Photo tab only appears when `ANTHROPIC_API_KEY` is set.
