# Groups (shared lunch data)

Optional: without signing in, the app works exactly as before and keeps everything on the phone.

## What users get

- **Account:** username + password only. No email, phone or name. Internally the username becomes
  `<username>@lounasapp.invalid` for Firebase Auth's Email/Password provider (`.invalid` can never receive mail).
  Consequence: a forgotten password cannot be reset; make a new username and get re-added.
- **Groups:** an owner adds people by username, removes them, renames or deletes the group. Anyone else can leave.
  A person can be in several groups and picks the active one in Asetukset → Ryhmä ("Ei ryhmää" = personal mode).
- **Shared in the active group:** visits (with a "kävi täällä jo tänään" warning), ♥ favourites, 👎 dislikes
  (never drawn by the random pick), notes and star ratings (group average), activity feed in Omat.
- **Mukana tänään:** tick who is coming. Their diets and 👎 apply, and the group size becomes the headcount,
  in the list, map and random pick. Nobody ticked → everyone's 👎 counts.
- **Group home base:** the owner saves a starting point + area for the group; applied when switching to it.
- Hiding a place stays personal.

## How it is built

- Firebase project `lounasapp-11a1e` (Firestore in europe-north1, Auth: Email/Password).
- `src/group/config.ts` – public web config (safe to publish; access is enforced by the rules).
- `src/group/fb.ts` – loads the Firebase SDK lazily (only for signed-in users) with an offline IndexedDB cache.
- `src/group/store.ts` – account, group list, live listeners for the active group, all group actions.
  Writes are fire-and-forget: they show at once and sync when online.
- `src/group/model.ts` – data types and pure logic (stats, presence, feed), unit-tested in `model.test.ts`.
- `src/state/shared.ts` – the switch between personal (IndexedDB) and group data used by all screens.
- `firestore.rules` – who may read and write what. Data layout is documented at the top of `model.ts`.

## Changing the rules

```powershell
npm run deploy:rules
npm run test:rules
```

`test:rules` runs `scripts/test-rules-live.mjs` against the real project: it creates three throwaway accounts
(`testi-a/b/c-xxxx`) and a test group, checks 37 allowed/denied cases, then deletes everything it created.
