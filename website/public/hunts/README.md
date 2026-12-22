# Hunt content authoring guide

This folder holds the static hunt definitions and images for each hunt year. The `2025/` and `2026/` folders currently in the repository are demo hunts.

## Folder layout

Each hunt year is a four-digit folder containing a `hunt.json` file and an `images/` subfolder:

```text
website/public/hunts/
  2026/
    hunt.json
    images/
      hunt-banner.svg
      1-garden.svg
```

Vite scans `website/public/hunts/` for four-digit year folders containing `hunt.json` when the dev server starts or during `npm run build`. If you add a new year folder while `npm run dev` is running, restart the dev server so it picks up the new folder. Pushing changes under `website/` to `main` publishes the updated site automatically through GitHub Pages.

## `hunt.json` format

A hunt file contains year metadata and a `spots` object keyed by numeric spot ID:

```json
{
  "year": 2026,
  "title": "The Dragon's Quest",
  "description": "Help the dragons find their lost treasures across the city!",
  "image": "images/hunt-banner.svg",
  "imageAlt": "Dragons flying over a magical city",
  "spots": {
    "1": {
      "name": "The Dragon's Garden",
      "hint": "Look for the red door with a golden knocker.",
      "collectedText": "You found the magical garden!",
      "image": "images/1-garden.svg",
      "imageAlt": "Vine-covered garden wall with a red arched door and a golden knocker",
      "location": "Central Park, North Gate"
    }
  }
}
```

### Fields

| Field | Level | Required | Description |
| --- | --- | --- | --- |
| `year` | Hunt | Yes | Positive integer matching the four-digit folder name |
| `title` | Hunt | Yes | Hunt title shown at the top of the page |
| `description` | Hunt | Yes | Short description of the hunt |
| `image` | Hunt | Yes | Relative path under the year folder, root-relative path, or full URL for the banner image |
| `imageAlt` | Hunt | Yes | Accessible description of the banner image |
| `spots` | Hunt | Yes | Map of numeric spot ID strings from `"1"` to `"64"` to spot objects |
| `name` | Spot | Yes | Spot title |
| `hint` | Spot | Yes | Clue shown before the spot is collected |
| `collectedText` | Spot | Yes | Message shown after the spot is collected |
| `image` | Spot | Yes | Path or URL for the spot image |
| `imageAlt` | Spot | Yes | Accessible description of the spot image |
| `location` | Spot | No | Optional location text shown once collected |

## Validation rules

The hunt catalog in `website/src/utils/huntCatalog.ts` validates every hunt independently. A broken hunt file is rejected with diagnostics in `/management/` without hiding other valid hunts.

- `year` must match the folder name. For example, `2027/hunt.json` must have `"year": 2027`.
- Spot keys must be unique canonical integer strings from `"1"` to `"64"` (no leading zeros like `"01"`, and nothing above `"64"`), because wand records store 64 spots per year.
- All required text and image fields must be non-empty strings.
- Image paths must not contain spaces or control characters. Use `.svg`, `.jpg`, or `.png` files and keep file sizes small. Wide images around 800 by 600 px work well for banners, and images around 400 by 300 px work well for spots.

## Adding a new hunt year

1. Create `website/public/hunts/<YYYY>/` and `website/public/hunts/<YYYY>/images/`.
2. Copy an existing `hunt.json` into the new folder.
3. Update `"year"` to match the new folder name.
4. Replace the hunt `title`, `description`, `image`, `imageAlt`, and all `spots` entries.
5. Add the matching banner and spot images inside `images/`.
6. Run `npm test` and `npm run build` from the repository root, or check the management page for catalog diagnostics.

## Planned localization format

Today, all hunt text lives inside `hunt.json` in a single language. A per-language layout is planned, not built. Each year will use one `hunt.json` for spots and images, plus one text file per language such as `da.json` and `en.json`, with Danish as the fallback language.
