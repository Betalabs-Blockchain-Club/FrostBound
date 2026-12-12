# Phase 5: 2D screen to 3D interaction map

This inventory was made before changing routes or removing screens. The canonical
Polyfork `scene.glb`, its movement system, and its ten physical hotspot targets
remain the world source of truth. A feature without a physical scene object is
opened from the in-world feature menu; this does not imply a new building.

| Existing route / screen       | 3D interaction                                              | Data and rules preserved                                                        |
| ----------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `/`, `/village` dashboard     | Persistent identity and snowflake HUD over the village      | Authenticated session, balance and inventory summary                            |
| `/profile`                    | Account panel from the player HUD                           | Existing authenticated profile update; Firebase session                         |
| `/market`                     | Candy, ornament, lights, market stall and tree lot hotspots | Existing catalogue API/prices; purchases and gas sponsorship stay disabled      |
| `/inventory`                  | Inventory action in the in-world menu and cottage           | Existing authenticated inventory API                                            |
| `/cottage`                    | `your-cottage` contextual interaction                       | Existing fixed cottage model, predefined slots, ownership and decoration APIs   |
| `/diary`                      | Diary action in the in-world menu                           | Existing private/public diary API and privacy controls                          |
| `/wishes`                     | Wishing Well action in the in-world menu                    | Existing authenticated wishes API                                               |
| `/activities`                 | Ice rink and reindeer stable hotspots; quest action in menu | Existing activities, completion, reward, daily cap and quest APIs               |
| `/community`                  | Community action in the in-world menu                       | Existing authenticated community API and moderation rules                       |
| `/leaderboard`                | Leaderboard action in the in-world menu                     | Existing standings and personal achievement APIs                                |
| `/tree`                       | Existing central Christmas tree hotspot                     | Existing tree state and contribution API                                        |
| `/observatory`                | Observatory action in the in-world menu                     | Existing public event feed and authenticated personal transaction API           |
| `/wallet`                     | Account/security panel, reachable from player HUD           | Existing Privy embedded wallet setup; no blockchain purchase or gas sponsorship |
| `/admin`, `/admin/moderation` | Staff-only moderation action in player menu                 | Existing role verification and community moderation API                         |
| `/visit-cottage`              | Visit action from in-world menu / cottage context           | Optional flag, authenticated lookup and server-enforced cottage privacy         |
| `/post-office`                | Existing physical post office hotspot when enabled          | Existing optional feature flag and API                                          |
| `/secret-santa`               | In-world optional event panel when enabled                  | Existing optional feature flag and API; no new scene asset                      |
| `/kitchen`                    | Existing hot-cocoa stand hotspot when enabled               | Existing optional feature flag and API; no new scene asset                      |

Frozen Lake is not a separate route or optional feature in the current route
catalogue. Activities that relate to the existing ice rink remain available at
the rink; no new physical location is introduced. All prior feature components
and API services are retained until the contextual interactions are verified.
