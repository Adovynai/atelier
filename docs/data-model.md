# Data model (IndexedDB `beadwork`, v4)

Each store uses `id` as its keyPath. All imports pass through `js/sanitize.js` (field whitelists, `#rrggbb` colours only, http(s) links only, id pattern `[\w.:-]{1,120}`).

| Store      | id | Fields |
|------------|----|--------|
| `beads`    | `b-<pos>` (migrated) or uuid | name, color (`#rrggbb`), size (default `11/0`), finish, maker, code, level (`full` \| `half` \| `low` \| `empty` \| `unknown`), grams + gramsLevel (a weight is only trusted while the level is unchanged), **location** (tube position like `C7`, or empty = not in the station), notes, updatedAt. A bead's identity is separate from where it sits. |
| `photos`   | `ph-<entry>` / `rp-<recipe>` / uuid | blob (JPEG ≤ 1280 px), createdAt. Referenced by id; loaded lazily. |
| `supplies` | uuid or `std-*` | category (`wire` \| `stem` \| `thread` \| `floss` \| `tape` \| `needle` \| `findings` \| `tool` \| `other`), name, spec, colorName, color, level, have (tools), location, notes, updatedAt |
| `journal`  | uuid | date, title, text, photoIds `[id]`, projectId, updatedAt |
| `recipes`  | uuid, `r-<uuid>` or `<bundle>-*` | name, collection, level, yields, technique, photoId, video, source, **materials** `[{role, label, color, gramsPerUnit}]`, **components** `[{id, name, qtyPerUnit, roles, facts[], instructions, pages, warning}]`, supplyNeeds `[{category, spec, label}]`, materialsText (free-text supplies), parts (bouquets), steps (legacy free text, only when there are no components), warnings `[text]`, reference (true = technique page, no project buttons), origin `{bundleId, revision}`, editedByUser, updatedAt |
| `notes`    | `n-<recipe>` or `n-<recipe>-<component>` | text, updatedAt. Her own notes, kept apart from recipes so bundle updates never touch them. |
| `projects` | uuid | name, status (`idea` \| `active` \| `done`), qty, recipeId, **snapshot** (copy of the recipe at creation: recipeName, yields, revision, components, materials, supplyNeeds), **counts** `{componentId: n}`, workIndex, **assignments** `{role: beadId}`, items (her own extra steps), notes, createdAt, finishedAt, updatedAt |
| `shopping` | uuid | text, done, createdAt (her own list; suggestions are computed) |
| `settings` | `app` | rows, cols, lastExport, firstUse, lastChangeAt, cmPerGram, beadsPerCm, tubeCapacity (g in a full tube) |

## Backup format (ZIP)

`atelier-sikkerhetskopi-YYYY-MM-DD.zip`, uncompressed («stored») entries:

```
data.json      { app:"beadwork", kind:"backup", schemaVersion:4, exportedAt, data:{<store>:[…]}, photos:[{id, file, type, createdAt}] }
bilder/*.jpg   one file per photo
LES-MEG.txt    short Norwegian explanation
```

Restore: the file is read and validated first, a summary is shown, and only then are all stores cleared and written **in one transaction** (all or nothing). Photo references pointing to missing files are dropped. Backups from a newer schema are refused. Old JSON backups (v1–v3, photos inline as data URLs) are upgraded on import.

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
- v4: tubes → beads (identity separate from position), photos as Blobs in `photos`, + notes, project snapshot/counts/assignments, structured recipe components and materials. The migration runs in `onupgradeneeded` and keeps all data.
