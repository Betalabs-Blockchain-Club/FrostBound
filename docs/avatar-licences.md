# Avatar assets: licences and provenance

| What ships                                                          | Source                                                                               | Licence                                                                                | Where                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | -------------------------------- |
| Body and clothing meshes (`assets/avatar/*/*.bin`, `manifest.json`) | Built from the Polyfork "Christmas Village" kit's wardrobe (`suburban-resident.mjs`) | Polyfork licence: may ship models inside a game; no resale or redistribution as assets | `apps/web/public/assets/avatar/` |
| Animation clips (`clips.json`)                                      | "Mannequin Man" by vinish.dev, https://vinish.dev/free-3d-models/                    | CC BY 4.0                                                                              | same folder                      |

Changes made: meshes exported, quantised, grouped per item and recolourable;
clips reduced to three (idle, walk, sit), resampled to 15 fps and retargeted to the Polyfork rig.

## Decisions

- **No `.mjs` source is served.** The wardrobe code stays in
  `apps/web/polyfork-source/` and runs only in
  `node scripts/avatar/build-wardrobe.mjs`. Mesh files, unlike the source, are
  what the licence lets a game ship. They are not offered under CC BY here, and
  should not be published as a downloadable asset pack.
- **The repository itself holds the source.** If the repository is made public,
  `apps/web/polyfork-source/` (and `avatar-source/`) need removing first: that
  would be redistribution.
- **Credit** appears in the dressing room for both sources.
- Vinish's GLB is kept in `apps/web/avatar-source/`; only the sampled clips ship.

This is a reading of the licence text bundled with the kit and of
polyfork.dev/licensing, not legal advice.

## Not available in the wardrobe

Santa hat, earmuffs, mittens, pyjamas, nightcap. Left out after review: both
hoods (they hide the face), guitar (only built as a hand-held prop). Facial hair
exists for the adult body only.
