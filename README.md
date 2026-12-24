# Binder Planner

Plans Pokémon card binders from your **Dex** collection export. It picks the best card you own for every pocket, then walks you through pulling cards in set order and filing them in binder order. Everything is stored on your server, so every device sees the same binders.

Single user, self-hosted, no dependencies beyond Node. One container.

## What's in it

| Binder | Built from |
|---|---|
| National Dex · English / Japanese | All 1,025 Pokémon, 4×4 pages |
| Base + Jungle, Fossil + Rocket | Fixed vintage set lists, 3×3 top loaders |
| Complete sets · English / Japanese | The sets you tick in Settings › Complete sets |
| One binder per Dex folder | e.g. your **Master Set** folder (Krabby, Tatsugiri) |
| Hits | Special rares that aren't the pick for any dex pocket |

**Rules the picker follows:**
- Cards listed in a Dex folder belong to that folder's binder.
- Main-set cards from your complete sets belong in the set binder.
- The dex only uses either kind if you have a spare.
- Everything else is ranked by a fit score (SIR 100 · IR 92 · UR/MAR 88 · ex 72 · holo 58 · ball 50 · reverse holo 45 · normal 30, plus a small bonus for kinds you own few of). You can change the scores in Settings.

## Deploy on Unraid

```bash
cd /mnt/user/appdata
git clone <your repo url> binder-planner    # or unzip the release here
cd binder-planner
cp .env.example .env
```

Set a long `APP_PASSWORD` in `.env`, then:

```bash
mkdir -p data && chown -R 99:100 data
docker compose up -d --build
```

Check it's healthy:

```bash
docker compose ps
```

Open `http://<unraid-ip>:8088` and sign in.

### Reverse proxy (Nginx Proxy Manager)

Point `binder.<your-domain>` at `http://<unraid-ip>:8088`, or at `http://binder-planner:8080` if the proxy shares a Docker network. Turn on **Force SSL**.

> [!warning] Raise the upload limit
> Nginx's default request size limit is 1 MB, and a Dex export is about 1 MB and growing. Without this, uploads through the proxy fail with **413**. In the proxy host's **Advanced** tab add:
> ```text
> client_max_body_size 25m;
> ```

If the proxy does the sign-in (Authelia, Cloudflare Access), set `AUTH_MODE=proxy` in `.env` and the app skips its own login. **Only do that if nothing can reach port 8088 except the proxy.**

## Every week: import your Dex export

Either:
- **Upload:** open the app on any device, go to Settings › Upload new export, or drop the CSV anywhere on the page.
- **Inbox:** copy the CSV into `data/inbox/` on the server, e.g. with Syncthing or an SMB share. It imports within a minute and moves to `data/inbox/processed/`.

Each import shows what changed: cards added and removed, new pockets you can fill, and better cards for pockets you've filled. Every import is listed under Settings › Import history.

## Update

```bash
cd /mnt/user/appdata/binder-planner
./scripts/update.sh
```

This pulls the latest version, runs the test suite in a throwaway container, rebuilds, and restarts. Your `data/` folder is never touched.

## Backups and restore

The `data/` folder holds everything:

| File | What |
|---|---|
| `state.json` | Ticks, picks, settings, complete sets, pull progress |
| `collection.json` | Your latest Dex import |
| `imports.json` | Import history (last 52) |
| `sessions.json` | Signed-in devices |
| `backups/YYYY-MM-DD/` | One snapshot a day, last 14 kept |
| `inbox/` | Drop CSVs here |

Restore a day:

```bash
./scripts/restore.sh 2026-12-24
```

Include `data/` in your appdata backup. To sign every device out, stop the container, delete `data/sessions.json`, and start it again.

## Moving from the earlier versions

- **From the old Python sync server:** point this at the same `data/` folder. On first start it moves the collection out of `state.json` and keeps your ticks.
- **From a browser that has ticks saved:** sign in from that browser while the server is empty, and it offers to move them across.
- **From the Claude-hosted copy:** go to Settings › Backup code › Copy, then paste and Restore here.

## Development

```bash
npm test
```

```bash
npm run dev
```

The dev server runs on port 8080 with data in `./data-dev` and the password `devpassword`.

- `public/picker.js` is the ranking logic, shared by the browser, the server and the tests.
- `public/app.js` is the UI.
- `server/server.js` is the HTTP server, storage and import.
- `test/` uses Node's built-in test runner with a synthetic export, so no personal data is in the repo.
