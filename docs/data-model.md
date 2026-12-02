# Data model (IndexedDB `beadwork`, v6)

Each store uses `id` as its keyPath. All imports pass through `js/sanitize.js` (field whitelists, `#rrggbb` colours only, http(s) links only, id pattern `[\w.:-]{1,120}`).

| Store      | id | Fields |
|------------|----|--------|
| `beads`    | `b-<pos>` (migrated) or uuid | name, color (`#rrggbb`), size (default `11/0`), finish, maker, code, level (`full` \| `half` \| `low` \| `empty` \| `unknown`), grams + gramsLevel (a weight is only trusted while the level is unchanged), **location** (tube position like `C7`, or empty = not in the station), notes, updatedAt. A bead's identity is separate from where it sits. |
| `photos`   | `ph-<entry>` / `rp-<recipe>` / uuid | blob (JPEG ≤ 1280 px), createdAt. Referenced by id; loaded lazily. |
| `supplies` | uuid or `std-*` | category (`wire` \| `stem` \| `thread` \| `floss` \| `tape` \| `needle` \| `findings` \| `tool` \| `other`), name, spec, colorName, color, level, have (tools), location, notes, updatedAt |
| `journal`  | uuid | date, title, text, photoIds `[id]`, projectId, updatedAt |
| `recipes`  | uuid, `r-<uuid>` or `<bundle>-*` | name, collection, level, yields, technique, photoId, video, source, **materials** `[{role, label, color, gramsPerUnit}]`, **components** `[{id, name, qtyPerUnit, roles, facts[], instructions, pages, warning}]`, supplyNeeds `[{category, spec, label}]`, materialsText (free-text supplies), parts (bouquets), steps (legacy free text, only when there are no components), warnings `[text]`, reference (old flag for the technique overview), kind (`technique` for Teknikkheftet pages), placeholder (empty technique page created by the app), sourceFile (PDF file name the recipe comes from), origin `{bundleId, revision}` (`atelier` for the app's own empty pages), editedByUser, updatedAt. Components may list `techniques: [recipeId]`. |
| `notes`    | `n-<recipe>` or `n-<recipe>-<component>` | text, updatedAt. Her own notes, kept apart from recipes so bundle updates never touch them. |
| `projects` | uuid | name, status (`idea` \| `active` \| `done`), qty, recipeId, **snapshot** (copy of the recipe at creation: recipeName, yields, revision, components, materials, supplyNeeds), **counts** `{componentId: n}`, workIndex, **assignments** `{role: beadId}`, items (her own extra steps), notes, workIndex + workComp (part id), inspirationId, **collection** `{tracked, given}` (finished flowers; optional), **uses** `[{projectId, componentId, n}]` (bouquets: finished flowers taken from the collection – «i bukett» is derived from these), createdAt, finishedAt, updatedAt. Status `active` \| `done` (`idea` only in old data; migrated). |
| `shopping` | uuid | text, done, createdAt (her own list; suggestions are computed) |
| `settings` | `app` | rows, cols, lastExport, firstUse, lastChangeAt, cmPerGram, beadsPerCm, tubeCapacity (g in a full tube); personal: favorites `[recipeId]`, recent `[recipeId]` (max 6), readPos `{recipeId: componentId, 'w-<recipeId>': componentId}` (max 60), textSize (`normal` \| `stor` \| `ekstra`), seasonal, techniquesSeeded, backupPdfs |
| `inspiration` | `i-<uuid>` | title, note, url (http(s) only), photoId, recipeId, createdAt, updatedAt |
| `attachments` | `pdf-<sha256[0:24]>` | name, size, type, blob (PDF; `null` after a restore without PDFs), recipeIds `[id]`, createdAt. The link lives here, not on the recipe, so bundles can't break it. |

## Rooms (v6)

Shared stores – `recipes`, `projects`, `journal`, `inspiration`, `notes`, `shopping`, `supplies` – may carry `atelier: 'strikk'`; a record without it belongs to the bead room. `db.all()` and `db.get()` return only the current room's records, `db.del()` leaves the other room's records alone, and `db.put()` keeps an existing record's room (decided inside the write transaction) and stamps new ones with the current room. `db.allRaw()` / `db.getRaw()` (backup, migrations, the combined book, bundle checks) see everything. Every write also stamps `settings.lastChangeAt` in the same transaction (except a restore). `db.put(store, rec, photoChange(blob, [oldId]))` saves a record together with its new photo and removes the old one, all or nothing. Room-specific stores: `beads` (beads); `yarns`, `yarnStock`, `needles` (knitting). `photos` and `attachments` are linked by id and need no room.

| Store | Fields (knitting, phase 2) |
|---|---|
| `yarns` | brand, name, fibre, weightClass, ballGrams, ballMetres, needleMm, gauge, care, url, photoId, notes |
| `yarnStock` | yarnId, colourCode, colourName, color, lot (fargeparti), grams, photoId (label), purchased, notes |
| `needles` | kind (`set` \| `circular` \| `dpn` \| `straight` \| `crochet` \| `other`), mm, cm, material, brand, count, system, tipsMm[], cablesCm[], name, notes |

| `recipes` (kind `knit`) | name, designer, category, source, url, photoId, notes, sizes[], sizePick, gauge, yarns `[{id, label, yarnName, yarnId, unit: g\|nøste, amounts[per size]}]`, needles `[{id, label, mm, cm}]`, measures `[{id, label, values[per size]}]`, sections `[{id, name, text}]` (text may write all sizes as «160 (176) 192» or «160-176-192») |
| `projects` (kind `knit`) | name, status, recipeId, sizeIndex, sizeLabel, snapshot (copy of the pattern body), done[sectionId], current, rows {sectionId: n}, counters `[{id, name, max, follow, value}]`, reminders `[{id, sectionId, text, every, from}]`, colours {yarnRowId: yarnStockId}, notes |
| `supplies` (strikk) | category (`marker` \| `tool` \| `notion` \| `blocking` \| `other`), name, spec, have, location, notes |

Settings: `lastAtelier`, `showBoth` (no longer used; the room switch is always shown).

## Backup format (ZIP)

`atelier-sikkerhetskopi-YYYY-MM-DD.zip`, uncompressed («stored») entries:

```
data.json      { app:"beadwork", kind:"backup", schemaVersion:5, exportedAt, data:{<store>:[…]}, photos:[{id, file, type, createdAt}], pdfsIncluded }
bilder/*.jpg   one file per photo
vedlegg/*.pdf  only when «Ta med mønster-PDF-ene» is ticked; data.attachments always lists every PDF and its recipes
LES-MEG.txt    short Norwegian explanation
```

Restore: the file is read and validated first, a summary is shown, and only then are all stores cleared and written **in one transaction** (all or nothing). Photo references pointing to missing files are dropped. Backups from a newer schema are refused. Old JSON backups (v1–v3, photos inline as data URLs) are upgraded on import. Idea projects in any older backup become inspiration entries.

## Recipe bundle format (JSON)

```json
{ "app": "beadwork", "kind": "bundle", "schemaVersion": 4, "bundleId": "henri-purnell", "bundleVersion": 2,
  "name": "Henri Purnell – oppskrifter",
  "data": { "recipes": [ { "id": "hp-…", "revision": 2, "photo": "data:image/jpeg;base64,…" } ] } }
```

Import adds new recipes, updates recipes whose `revision` is higher, leaves equal/older ones alone, and **skips recipes she has edited** (`editedByUser`). Her notes live in `notes` and are never touched. Photos go to the `photos` store as `rp-<id>`.

## Version history
- v1: tubes, journal, recipes, projects, settings
- v2: + supplies
- v3: + shopping
- v6: rooms: optional `atelier` on shared stores, + yarns, yarnStock, needles (no existing record is rewritten).
- v5: + inspiration (idea projects migrated in the upgrade transaction), + attachments; new optional fields on recipes, projects and settings (no rewrite of existing records needed).
- v4: tubes → beads (identity separate from position), photos as Blobs in `photos`, + notes, project snapshot/counts/assignments, structured recipe components and materials. The migration runs in `onupgradeneeded` and keeps all data.

## Sync (v7)
- Every record in a synced store (all except `settings`, `tombstones`) has `_mod`: when it was last changed (ms), set by `db.js` on every put. Records from before v7 have none (= 0).
- `tombstones`: `{ id: 'store:recordId', store, rid, at }`, written by `db.js` on every delete in a synced store.
- Restore and merging a sync file write with `{ sync: false }` (times kept, no tombstones).
- A sync file is a backup ZIP with `sync: { device, at }` in `data.json`, photo index entries carry `mod`. See `app/js/sync.js` for the merge rule.
