# Village stages

One stage (1–4) drives the whole 3D world, the common tree included. The data is
in `apps/web/src/features/village3d/stages/stages.ts`.

| Stage               | Village                                              | Common tree                               |
| ------------------- | ---------------------------------------------------- | ----------------------------------------- |
| 1 Dormant           | Few buildings, fenced plots, 10 lamps, 3 villagers   | Bare                                      |
| 2 Awakening         | Shops, stable, rink, home decorations, 7 villagers   | Warm lights, two bauble groups            |
| 3 Festive           | All buildings, some bunting, carolers, 13 villagers  | All ornaments and baubles, garland, bells |
| 4 Grand Celebration | Full bunting, Santa, fireworks, aurora, 18 villagers | Golden star, halo, beacon                 |

"Live" (no stage) is the village as it is today.

## Preview

Admins only, from the admin dashboard (`docs/admin.md`). A preview redraws that
admin's screen and reads and writes no progress.

## Later: community progression

Not implemented. Community contributions will set the one stage. The API still
records five tree milestones (`TREE_MILESTONE_RULES`); how they map to four
stages, and their thresholds, is to be decided before that work starts.
