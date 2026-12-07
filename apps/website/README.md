# SAKAY public website

A one-page, static, informational site about SAKAY: what it is, how a ride works, what the apps do today, who each part is for, what the project is, and how to write to the team. It is **not** one of the four SAKAY applications: nobody can book a ride, sign in or reach any data from it.

## Isolation (read this before changing anything)

- No Supabase, no SAKAY backend, no API URL, no key, no environment variable. `vite.config.ts` reads nothing from the environment, and the page makes no network request of its own. There is no fallback to any project because there is no connection to fall back from.
- It imports nothing from `apps/*` or `packages/shared`. Brand images were copied into `src/assets/` (the originals are untouched).
- The only configuration is public text: `src/config/site.ts` (the team's contact e-mail and the institution) and `src/config/platformApps.ts` (the four public addresses of the deployed apps). Linking to an app is a plain link: the site never calls, embeds or signs in to it.

## Run it

```powershell
npm run dev --workspace=apps/website        # http://localhost:5177
npm run build --workspace=apps/website      # type-check + production build into apps/website/dist
npm run lint --workspace=apps/website
npm run preview --workspace=apps/website    # http://localhost:4177, serves dist
```

## Where things are

| Path | What |
|---|---|
| `src/sections/` | the sections of the page, in order: Hero, Strip (the four parts in a row), Features (the bento), Problem (the survey context, as an editorial spread), HowItWorks (the pinned ride steps), Platform + PlatformReach (the four part cards and where both portals meet), Benefits, OpenSakay (the four entries), Status ("About" in the menu), Contact |
| `src/components/` | header and footer (the charcoal close with the full-width wordmark), the phone and browser frames, `Crop` (a piece of a real screen), `RoleIcon` (the drawn icon set) |
| `src/content/` | the words and the screens: `features.ts`, `steps.ts` (the six steps of a ride, with the pieces of each screen), `platform.ts` (the four parts, their numbered links in the chain and the reach rows), `features.ts` (the bento copy), `screens.ts` |
| `src/config/site.ts` | contact e-mail (the only contact detail shown), institution |
| `src/config/platformApps.ts` | the four app addresses (see below) |
| `src/hooks/` | `usePinnedSteps` (the pinned ride story), `useParallaxLayers` (a few pictures drift a little, wide screens only, never with reduced motion), `useReveal` (blocks rise once as they are reached; visible by default, off with reduced motion) |
| `src/styles/` | the centralized CSS (variables, globals, utilities, animations, components, responsive) |
| `src/assets/` | brand images (wordmark, Toto, contour texture) and the real app screenshots |
| `public/` | favicon, social image, `robots.txt`, `_headers` (cache and security headers for Cloudflare static assets) |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/` | the product facts, the design system and the design direction this page was built from (development notes: nothing in them is shipped) |

## The design (revision 4)

The page follows the owner's reference image (a centred product landing page) in SAKAY's own colours; `PRODUCT.md`, `DESIGN.md` and `.impeccable/surfaces/index-html.md` say how. In short: a white page; warm off-white and very light orange cards with a hairline and a soft shadow; one family of radii (cards 24px, panels 32px, pills fully round); orange only as small marks, buttons and a warm light behind screens (words on solid orange are white on the deeper `--orange-fill`, which passes contrast); large real screens cut by the edge of their card; the contour texture as a lines-only layer (`src/assets/texture/contours-lines.png`, derived from the splash-screen texture, with its provenance file).

## The ride story ("How a ride works in SAKAY")

`hooks/usePinnedSteps.ts`, `.story` in `components.css`. A product panel (one phone) and a ruled list of six steps are pinned for a stretch of 150svh of the page's own scrolling; the step reached is the open row. The page's scrolling is never taken over, slowed, snapped or paused: the hook only reads where the story is (one passive scroll listener, one `requestAnimationFrame` per frame).

- **sticky** (window 62rem by 38rem or more, no reduced-motion preference): as above. The track is the story's `min-height` (a sticky element moves only inside its parent's content box, so padding would not give it travel).
- **static** (everything else, and what the story is if the hook never runs): every step is an open row with its own phone; nothing follows the scroll. With reduced motion on a wide window the pieces stay, at rest.
- The mode is decided before the first paint and follows the visitor's settings live. The story holds no control, so the keys that scroll the page are the whole keyboard interface.
- A "piece" (`Piece` in `steps.ts`, `components/common/Crop.tsx`; also used in the bento and the part cards) is a rectangle of one of the real captures, shown larger so its words can be read. It is cut from the same image file, never redrawn, and hidden from assistive technology (the screen beside it has the alt text). Boxes are in the capture's own pixels.
- The chain's order and every responsibility sentence (`content/platform.ts`) come from the apps' User Guides (`packages/shared/src/config/help/`) and the code: re-check them whenever a portal changes. Nothing may imply that data moves between the parts in any other way.

## The rules of the content

- Say what SAKAY is and does, positively. The page has no "what it is not" section and no disclaimers about launch or approval (owner decision, Prompt 2.5); the way to stay accurate is not to claim those things.
- Say only what the apps do today. `features.ts` lists nothing that is not built (no scheduled booking, push notifications, online payments, AI, safety or emergency tools) and nothing that has not been confirmed to work.
- Fares are **estimates from the configured fare matrix**. Never write "official", "approved", "LGU-approved" or "government-authorized" about them.
- SAKAY is a capstone project. Never imply a public launch, an endorsement, a partnership, users, trips, prices or an app-store listing.
- Survey figures are quoted with their source and context (the SAKAY paper); they describe the problem, not results.

## The screenshots

Everything in `src/assets/screens/` is a real capture of a running app against the SAKAY-Demo project, with its sample accounts (names, plates and amounts are demonstration data). Three things were done to them and nothing else: profile photos were replaced inside the page by a silhouette before the capture; the trip-tracking screen is cropped above its bottom row of action buttons; the portal screens are cropped below their content (the top 80% of the window). Each file has a `.webp.json` sidecar saying where it came from. To replace them, capture new ones from the working apps the same way and keep `src/content/screens.ts` in step. Never draw or compose a screen by hand.

## The four application entries ("Open SAKAY")

Each application is its own Cloudflare Worker (names in each app's `wrangler.jsonc`: `sakay-passenger`, `sakay-driver`, `sakay-toda`, `sakay-lgu`). The addresses are set in `src/config/platformApps.ts`; they were given by the project owner on 2026-12-07 (the repository does not contain them) and checked by fetching each page's HTML: all four answered 200 with the title of their own application (Passenger "SAKAY - Pasahero", Driver "SAKAY - Driver Portal", TODA "SAKAY TODA Administrator Portal", LGU "SAKAY LGU Administrator Portal").

| Entry | Address |
|---|---|
| Passenger app | https://sakay-passenger.sakaycalapan.workers.dev |
| Driver app | https://sakay-driver.sakaycalapan.workers.dev |
| TODA portal | https://sakay-toda.sakaycalapan.workers.dev |
| LGU portal | https://sakay-lgu.sakaycalapan.workers.dev |

Each entry is one link (the whole tile, with a "Passenger App", "Driver App", "TODA Portal" or "LGU Portal" button) that opens in a new tab with `rel="noopener noreferrer"`. The site never calls, embeds or signs in to an app. An entry whose `url` is empty, or is not a safe address (not https, carries sign-in details, points at localhost or an IP address, or uses an example/placeholder name: `usableAppUrl`), is shown as "Link not available yet" and is not a link; the page says only what is true for the entries it has.

## Before it is deployed

- If an app moves, change its address in `src/config/platformApps.ts` (the only place).

- Set `og:image` in `index.html` to an absolute address (and add `og:url`) once the site has a public address.
- The team e-mail is the only contact detail shown (`src/config/site.ts`); set `contactEmail` to `''` to remove it. No developer is named on the page.
- `public/_headers` carries a strict Content-Security-Policy (the page loads nothing from any other host). Check it in the deployed site's console once.
- Nothing here has been deployed.
