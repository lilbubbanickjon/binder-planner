# Binder Planner

Plans Pokémon card binders from your **Dex** collection export. It picks the best card you own for every pocket, then walks you through pulling cards in set order and filing them in binder order. Everything is stored on your server, so every device sees the same binders.

Single user, self-hosted, no dependencies beyond Node. One container.

## What's in it

It opens on a **home screen**: one large suggestion for the best next thing to do (e.g. *62 cards to pull from Bulk EN › Destined Rivals*) and a tile for every binder and box. Each is drawn in code as the real object, in its real colour (black English binder, green Japanese binder, white top-loader folders, black Showcase with a multicolour edge, cardboard boxes), filling to match what's filed. **Pulling** runs one card at a time: where to find it, which pocket it goes in, *Got it*, and a preview of the next card. The list view is still there. Fonts are self-hosted (`public/fonts/`); Noto Sans JP is cut down to kana and every Japanese Pokémon name.

It mirrors how the cards are actually stored:

| In the app | On the shelf | Built from |
|---|---|---|
| National Dex · English / Japanese | 16-pocket binders | All 1,025 Pokémon |
| Folder 1: Base · Jungle · Fossil<br>Folder 2: Rocket · Gym · Promos | 9-pocket top-loader folders, 324 pockets (36 pages) each | Fixed set lists in `pokedex.json`: Base Set, Jungle, Fossil, Team Rocket, Gym Heroes, Wizards Black Star Promos 1–53 plus Ancient Mew. Each set starts on a new page |
| Showcase | 4-pocket top-loader binder | Each Pokémon's master set (a Dex folder such as **Master Set**: Krabby, Tatsugiri) with every version of each card, not just the one the folder lists: every version Dex lists, any you own, and, where Dex lists none, the versions TCGdex knows. Then the hits: special-rare **Pokémon** that aren't the pick for a dex pocket. Trainers and energy aren't in it |
| Complete sets · English / Japanese box | Cardboard boxes, set by set | The sets you tick in Settings › Complete sets. Master sets: one of each version (normal, holo, reverse holo, ball and energy reverse holos; not promo stamps), listed per set in number order, no pages. The checklist is every version Dex lists for the card, owned or not. Special trainers and energy from the set sit behind it |
| (pull lists) | Bulk boxes, EN and JP, by set | Every pull says where to go: *Bulk EN › Delta Reign*, or *Complete sets EN box* only if you have a spare |

A Dex folder covering a whole set (e.g. your Base Set variants folder) isn't a showcase section: those cards live in their set's binder.

**Rules the picker follows:**
- Cards listed in a Dex folder belong to the Showcase binder.
- Main-set cards from your complete sets belong in the complete sets box.
- The dex only uses either kind if you have a duplicate. Duplicates always live in the bulk boxes, so every pull list points at bulk.
- Everything else is ranked by a fit score (SIR 100 · IR 92 · UR/MAR 88 · ex 72 · holo 58 · ball 50 · reverse holo 45 · normal 30, plus a small bonus for kinds you own few of). You can change the scores in Settings.

## Card lookups

Cards Dex has never listed (so the export has no name for them) are looked up from [TCGdex](https://tcgdex.dev), a free card database, by the server: name, rarity, versions and a picture. Results are cached in `data/cardinfo/`. Missing cards in the boxes link to eBay (AU) and TCGplayer searches. If TCGdex can't be reached, the boxes still work and just say *Not listed in Dex*.

## Deploy on Unraid (template)

Every push to `main` runs the tests on GitHub and publishes the image to `ghcr.io/lilbubbanickjon/binder-planner`. Unraid runs that image from a normal Docker template, so you edit it from the Docker tab like any other container.

1. **Make the image pullable.** After the first build, open GitHub › your profile › Packages › binder-planner › Package settings › Change visibility › **Public**. The image holds the app code only: no password, no collection data.
2. **Install the template** at `/boot/config/plugins/dockerMan/templates-user/my-binder-planner.xml` (a copy is in `unraid/`). Set the port first.
3. **Docker › Add Container › Template: binder-planner.** Fill in **App password** and click **Apply**.

The data folder is `/mnt/user/appdata/binder-planner/data`, owned by `99:100` (the container runs as `--user 99:100`).

`docker-compose.yml` still works if you'd rather build on the server, but then the container doesn't show as a template.

### Reverse proxy (Nginx Proxy Manager)

Point `binder.<your-domain>` at `http://<unraid-ip>:3151`, or at `http://binder-planner:8080` if the proxy shares a Docker network. Turn on **Force SSL**.

> [!warning] Raise the upload limit
> Nginx's default request size limit is 1 MB, and a Dex export is about 1 MB and growing. Without this, uploads through the proxy fail with **413**. In the proxy host's **Advanced** tab add:
> ```text
> client_max_body_size 25m;
> ```

If the proxy does the sign-in (Authelia, Cloudflare Access), set `AUTH_MODE=proxy` in the template and the app skips its own login. **Only do that if nothing can reach port 3151 except the proxy.**

## Every week: import your Dex export

Either:
- **Upload:** open the app on any device, go to Settings › Upload new export, or drop the CSV anywhere on the page.
- **Inbox:** copy the CSV into `data/inbox/` on the server, e.g. with Syncthing or an SMB share. It imports within a minute and moves to `data/inbox/processed/`.

Each import shows what changed: cards added and removed, new pockets you can fill, and better cards for pockets you've filled. Every import is listed under Settings › Import history.

## Update

1. A new commit lands on `main`. GitHub runs the tests and, only if they pass, publishes a new image (about two minutes; see the **Actions** tab).
2. Unraid › Docker › **Check for updates**, then **apply update** on binder-planner.

The `data` folder is never touched. Each image is also tagged with its version (e.g. `:2.0.2`), so you can roll back by setting that tag in the template's Repository field.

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
