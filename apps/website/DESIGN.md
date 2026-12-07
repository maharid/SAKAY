---
name: SAKAY Public Website
description: A centred product page on white. Warm sand and light peach cards hold real app screens; SAKAY orange only guides the eye.
colors:
  orange: "#ff6600"
  orange-fill: "#c44f00"
  orange-fill-hover: "#a94400"
  orange-deep: "#b84400"
  ink: "#1b1612"
  ink-soft: "#5a4f46"
  paper: "#ffffff"
  sand: "#f7f3ee"
  sand-deep: "#ede6dd"
  peach: "#fff1e6"
  peach-deep: "#ffdcc3"
  glow: "rgba(255, 102, 0, 0.18)"
  sun: "#ffc13b"
  on-ink: "#f4eee6"
  on-ink-soft: "#b0a497"
  orange-light: "#ff8a3d"
typography:
  display:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "clamp(2.5rem, 1.1rem + 4.4vw, 4.25rem)"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "clamp(1.875rem, 1.2rem + 2.1vw, 2.875rem)"
    fontWeight: 600
    lineHeight: 1.14
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  lead:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "clamp(1rem, 0.95rem + 0.3vw, 1.1875rem)"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
  small:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Poppins, Segoe UI, system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  frame: "16px"
  inner: "16px"
  card: "24px"
  panel: "32px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
  3xl: "72px"
  section: "clamp(4rem, 2rem + 6vw, 7rem)"
  gutter: "clamp(1.25rem, 0.5rem + 3.5vw, 3rem)"
components:
  button-accent:
    backgroundColor: "{colors.orange-fill}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 24px"
  button-accent-hover:
    backgroundColor: "{colors.orange-fill-hover}"
  button-ink:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 24px"
  button-ghost:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 24px"
  header-solid:
    backgroundColor: "{colors.paper}"
    height: "68px"
  part-pill:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "56px"
  card-sand:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "24px"
  card-peach:
    backgroundColor: "{colors.peach}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "24px"
  panel-warm:
    backgroundColor: "{colors.peach}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  tile:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "24px"
  tile-pending:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.card}"
    padding: "24px"
  number-badge:
    backgroundColor: "{colors.orange-fill}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    height: "28px"
    width: "28px"
  crop-piece:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.inner}"
  browser-frame:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.frame}"
---

# Design System: SAKAY Public Website

## Overview

**Creative North Star: "Warm Cards on a White Page"**

A centred product page in the composition of the owner's reference image, in SAKAY's own colours. The page is white. Content sits in warm sand or very light peach cards with a hairline edge, and the real apps are the pictures: large screens cut by the edge of their card, with readable rectangles of the same captures lifted out beside them. Orange guides the eye (the primary buttons, number badges, dots, a soft light behind screens) and never fills a section.

The order is the reference's, then SAKAY's own: hero with three phones, a row of the four parts, a six-card bento, the problem as an editorial spread, a pinned ride story, then a 1-to-5 chain line and four part cards, the audience row, the four ways in, the project (About), contact, and a charcoal footer where the wordmark fills the width. The page speaks positively: it says what SAKAY is and does, and carries no section of what it is not. Motion is light: blocks rise once as they are reached, a few pictures drift, and the ride story's panel follows the step being read. The page's own scrolling is never taken over.

The site refuses the generic SaaS template (identical cards in a row, orange blocks, decoration without a job).

**Key Characteristics:**
- White page; sand and peach cards; one ground until the charcoal footer closes it.
- Orange as small marks and buttons only; words on solid orange are white.
- Poppins only, centred section headings, tight tracking on large sizes.
- One family of shapes: 24px cards, 32px panels, 16px pieces, full pills.
- Real captures in plain frames, never redrawn.

## Colors

Daylight and warm: white, two sands, two peaches, a brown-black ink, and the SAKAY orange of the apps.

### Primary
- **SAKAY Orange** ({colors.orange}): the brand colour where no words sit on it: list dots, glows, illustrations, the browser theme colour. Never behind type (white on it is only 2.9:1).
- **Fill Orange** ({colors.orange-fill}): every solid orange that carries words, with white type (4.7:1): the accent button, the access buttons, number badges, the open ride step's marker, text selection. Derived from the portals' active orange.
- **Fill Orange Pressed** ({colors.orange-fill-hover}): hover of those fills; white on it is 5.9:1.
- **Deep Orange** ({colors.orange-deep}): orange as text or line: role icons, the current nav item, audience lines on tiles, portal labels in the reach card. 5.4:1 on white and peach, 5.0:1 on sand.
- **Glow** ({colors.glow}): a radial light behind product screens, fading to nothing.

### Neutral
- **Road Ink** ({colors.ink}): headings, the dark pill, phone bezels, focus outlines.
- **Soft Ink** ({colors.ink-soft}): reading text and captions (7.5:1 white, 6.9:1 sand, 6.8:1 peach).
- **Paper** ({colors.paper}): the page, tiles, pills, frames, the header veil (82% white).
- **Sand** ({colors.sand}): neutral cards, reach rows, browser bar, scrollbar track.
- **Sand Deep** ({colors.sand-deep}): the deeper end of neutral surfaces.
- **Peach** ({colors.peach}) and **Peach Deep** ({colors.peach-deep}): tinted cards and panels, deep at the top fading to near white; Peach Deep also edges the warm panels and fills ride step markers.
- **Sun** ({colors.sun}): illustrations only, never interface.
- **Rules**: hairlines are ink at 9% (`rgba(27,22,18,0.09)`), defined in the stylesheet.

Card gradients use a few untokened tints (sand cards `#efe9e1` to `#faf8f5`; peach cards end at `#fff8f2` or `#fffaf6`; the hero runs `#ffe7d4` to `#fff8f2`).

### Named Rules
**The Guide Rule.** Solid orange is for small things. No section, panel or card is filled with it.
**The White-on-Orange Rule.** Words on a solid orange ground are white, and that ground is Fill Orange, never #ff6600. Light peach tints are not orange grounds: they keep ink. Orange used as text is Deep Orange.
**The One Ground Rule.** Sections sit on white. Colour belongs to cards, panels and the first screen's atmosphere. The one exception is the footer, the page's charcoal close, where text is {colors.on-ink} and {colors.on-ink-soft} and orange text is {colors.orange-light}.

## Typography

**Display and body font:** Poppins (fallback Segoe UI, system-ui), self-hosted via @fontsource.

**Character:** the apps' own friendly geometric face. Hierarchy comes from size, 600 against 400-500, and negative tracking on large type.

### Hierarchy
- **Display** (600, 2.5rem to 4.25rem, 1.06, -0.03em): the H1 only, centred, max 17ch.
- **Headline** (600, 1.875rem to 2.875rem, 1.14, -0.025em): section H2, centred and balanced in a 46rem head; the problem, About and contact H2s are left-aligned.
- **Figure** (600, 2.5rem to 4.5rem, 1, never wrapping): survey values. The word card and the bento's type-led title use 1.75rem to 2.25rem.
- **Title** (600, 1.1875rem): H3. Bento titles 1.25rem; part and reach titles 1.375rem; tile names 1.5rem; ride step titles 1.125rem.
- **Lead** (400, 1rem to 1.1875rem, 1.55, soft ink): under a heading, max 38rem.
- **Body** (400, 1rem, 1.65). Card text is 0.875rem to 0.9375rem in soft ink.
- **Small** (0.875rem): captions, source notes, footer.
- **Label** (600, 0.9375rem): buttons, pills, access buttons.

### Named Rules
**The One Face Rule.** Poppins only. No second family, no system display face.
**The Short Line Rule.** Card prose is held to 24-52ch, leads to 38rem, long notes to 62ch.

## Layout

One page inside a 75rem container with a fluid gutter. Section padding is 4rem to 7rem on an 8px-based scale (4, 8, 12, 16, 24, 32, 48, 72px). Section heads are centred, except the problem and About, which are left-aligned spreads. Mobile first.

| From | What changes |
|---|---|
| base | One column. Part pills 2x2. One hero phone. Menu sheet. |
| 40rem | Side hero phones. Phone part cards set the phone beside its piece. Tiles in two columns (art beside text, the button across the foot). The TODA picture moves beside its message. Footer in three columns under the project. |
| 48rem | Part pills in a row. Bento in two columns (pickup and Solo/Shared as a pair, the rest full width). Static ride steps put phone beside words. Survey figures in three ruled columns. Audience pair. Reach rows in three columns. Contact: words left, a larger Toto at the corner. |
| 62rem | Nav row and header button. Bento in three columns of 28rem rows. The chain in a row of five. Part cards on twelve columns. Four audience cards of two heights. Parallax. The problem and About set in two columns. Footer in one row of four. Ride story pins (also needs 38rem of height). |
| 80rem | Four tiles in a row, stacked inside. |

**The bento (62rem).** Pickup, Solo/Shared and the tall trip card (two rows, right column); the fare card spanning two columns; then the dispatch card and the records card spanning two.

**The parts (62rem).** LGU 7 and TODA 5, Driver 6 and Passenger 6 of 12, then the reach card across.

**The ride story** has two modes, chosen before first paint and followed live (`usePinnedSteps`). *Sticky* (62rem by 38rem or larger, no reduced-motion preference): a 7fr/5fr grid of panel and step list, `min(44rem, viewport minus header)` tall, stays in view for 150svh of the page's own scrolling. *Static* (everything else): the panel is hidden and every step is an open row with its own phone; from 62rem the two pieces sit beside it at rest.

## Elevation & Depth

Hairlines do most of the work. Content cards (bento, part, audience) are flat, and the ride steps are not cards at all; shadows mark what lifts off them: devices, screen pieces, live tiles and the primary button.

### Shadow Vocabulary
- **Card** (`0 1px 2px rgba(27,22,18,0.04), 0 16px 32px -22px rgba(27,22,18,0.28)`): live access tiles.
- **Lift** (`0 2px 4px rgba(27,22,18,0.05), 0 22px 40px -22px rgba(27,22,18,0.34)`): screen pieces, browser windows, hovered tiles.
- **Device** (`0 28px 48px -26px rgba(27,22,18,0.45), 0 10px 18px -12px rgba(27,22,18,0.24)`): phones.
- **Accent button** (`0 12px 24px -14px rgba(230,92,0,0.8)`).
- **Header rule** (`0 1px 0` at the hairline colour) and **Menu sheet** (`0 24px 32px -24px rgba(27,22,18,0.4)`).

The scrolled header is a veil (white 82%, saturate 180%, blur 18px), the only blur.

**Atmosphere.** The hero layers a warm radial light, soft white clouds low on either side, a peach-to-white wash and the lines-only contour PNG (`contours-lines.png`, one unmirrored cell of the splash texture, covering) at 8.5%, masked out toward the bottom. The same lines sit in the ride panel (7.5%) and the access panel (6.5%).

### Named Rules
**The Quiet Shadow Rule.** Shadows are soft and fall downward. No hard offsets, no shadow on text, none on an unavailable tile.
**The Parallax Rule.** Only pictures and the contour layers drift: transform only, at 62rem and wider, off with reduced motion, never on text or controls.

## Shapes

Cards 24px, panels 32px (the ride, access and contact panels, and the hero's bottom corners), inner pieces and reach rows 16px, buttons, nav items and part pills fully round. Browser windows and role-icon tiles use 14px. Phones are drawn from the bezel (0.4-0.55rem): outer radius 4.5 times, inner 3.5 times, around a 430:932 screen. Number badges and dots are circles. Role icons (passenger, driver, TODA, LGU, records) are one drawn set on a 24 grid, 1.75 stroke, round ends, in Deep Orange, always beside a name or title.

## Components

### Header
Fixed, 4.25rem. Orange wordmark left. From 62rem: six centred pill links (hover: 6% ink; current section: peach with Deep Orange) and a compact dark "Open SAKAY" pill (40px). Below: a 3rem toggle (bars to cross) opening a white sheet of 3.25rem rows with a full-width dark pill; Escape closes it. Transparent at the top, veiled once scrolled or open.

### Pill buttons
48px (large 52px, small 40px), 600, press moves 1px. **Accent:** Fill Orange with white type. **Ink:** ink with white; hover `#3b2f25`. **Ghost:** 72% white with a 20% ink edge; hover solid white with an ink edge. Focus is a 3px ink outline offset 3px.

### Hero stage
Centred H1, a one-sentence lead, accent and ghost pills, a one-line project note. Below, a stage `clamp(19rem, 48vw, 34rem)` tall that cuts three real phones at its foot (2.25rem of room above, so drift never cuts a top): the middle in front, the sides 84% of its width and 3.25rem lower.

### Strip
One sentence and four white pills with role icons (Passenger app, Driver app, TODA portal, LGU portal); from 62rem the sentence is divided from the pills by a rule. Only SAKAY's own parts.

### Bento cards and their art
Sand by default, peach for Solo/Shared and dispatch. Text on top (title, 0.9375rem body); art below or beside, `aria-hidden` for pieces. Pickup and Solo/Shared: two offset pieces. Trip: a large phone cut by the card, over a glow. Fare: a phone at the right and the estimate piece at the foot. Dispatch: type-led (large title) with the request piece. Records: records icon, then the passenger's history piece with the driver's earnings piece below it. A note under the grid names the two app languages.

### The problem (editorial spread)
Context, not an announcement: no cards, left-aligned, the full container wide. Heading and lead side by side (6fr/5fr from 62rem); three figures with their words between hairlines; then two equal columns that start on one line, "The records tell the same story." and "Alongside the TODA.", in one heading and prose size, with Toto on his tricycle level with the second heading at the grid's right edge; a closing hairline; then a small soft-ink source line. Below 62rem the two stack; below 40rem the picture leads its message.

### Ride panel and step rows
- **Panel:** peach gradient, contour lines, glow, Peach Deep edge. One large phone (up to 17rem) toward the right, standing on the panel's lower edge, which cuts about 2rem of it; its screens cross-fade with a 6px rise.
- **Pieces:** two rectangles of the open step's own capture to the phone's left, aligned on one edge and touching the phone at most, each 1.3 times the share of the capture it holds.
- **Step rows:** one continuous list, not cards: full-width rows with a hairline between them, no radius, shadow or side border. Open: light peach row, Fill Orange marker with a white number, body and source line shown. Reached: Peach Deep marker. Not yet: outlined marker, soft-ink title; closed steps are one line. It reads like an accordion but holds no control: scrolling opens the rows.

### Chain line, part cards and pieces
Above the cards, one line gives the five links in order (Fill Orange number badges with white numbers; a row with a peach rule from 62rem, a list below).

Four cards in chain order, no tabs: LGU and Passenger sand, TODA and Driver peach. Each has an icon tile, name and reach line; its links numbered in Fill Orange badges (LGU 1 and 3, TODA 2, Driver 4, Passenger 5); for the portals, a ruled list with orange dots of what else only they do; then the real screen (browser window or phone) cut by the card, over a glow, with one readable piece across its lower part.

### Reach card
White card, "Where both portals do the same kind of work": three sand rows (watching trips, announcements, reports), each with a TODA portal and an LGU portal answer, both always visible.

### Audience cards
The reference's statistics row: four cards, peach, sand, peach, sand, each with the group's name where a number would be, its role icon at the top right and one paragraph at the foot; from 62rem bottom-aligned, alternating 24rem and 20rem. No figure is claimed for any group.

### Access tiles
On a warm 32px panel with contour lines.
- **Live tile** (an anchor, new tab): white, card shadow, art (Toto, the driver, or a portal wordmark lockup), name, Deep Orange audience line, description, and one full-width Fill Orange button pill across the foot (44px, one line: "Passenger App", "Driver App", "TODA Portal", "LGU Portal", with an arrow). Hover lifts 3px.
- **Pending tile** (not a link): 92% white, 2px dashed ink outline, no shadow or arrow, soft-ink small text, a dashed button saying the link is not available.
- Addresses come only from `config/platformApps.ts`; one that is not a safe https address renders pending.

### The project (About)
No cards: heading and one sentence on the left, three ruled statements with orange dots on the right (the capstone, the working apps with demonstration data, working alongside TODA operations). Only positive, true statements; there is no "what it is not" list.

### Contact panel
Warm 32px panel that clips: heading, lead, a large dark pill carrying the team e-mail, the school line, and a large Toto (20rem to 34rem) peeking in from the lower right, cut by the bottom and right edges. His head never meets the words; below 48rem he has his own room under them.

### Footer
The page's close: a flat-edged charcoal field (Road Ink), not a card, with a faint warm light and the contour lines near its top. Above: a large line, "Tricycle booking for Calapan City.", the project sentence, and three plain columns (Explore, Open SAKAY with the four apps, Contact with the orange e-mail and "Back to top"); a faint rule; the demonstration-data and map-credit note. Below: the warm-white wordmark (`sakay-wordmark-warm.svg`, orange headlight kept) across almost the full width, the foot of its letters (a sixth) cut by the page's end, proportions never changed. Nothing sits under the wordmark.

### Device frames and crops
Phones and browser windows are bezels only; the browser bar carries no address. `Crop` places the same image file in a clipped 16px box with a hairline ring and lift shadow: nothing is redrawn or retyped, and it is hidden from assistive technology. Captures use demonstration data and keep provenance sidecars.

## Motion

- Ease `cubic-bezier(0.16, 1, 0.3, 1)`; 160ms for button, nav and marker states, 280ms for header, step opening, screen and piece changes, tile lift and menu.
- **Entrances** (`useReveal`, `[data-reveal]`): a block below the first screen fades in while rising 18px (520ms, staggered 70ms by `--reveal-i`) the first time it is reached, once. Content is visible by default: only the hook hides, and only what is not yet on screen. Uses `translate`, so it never fights a transform; never on the ride story or a parallax layer; off with reduced motion and for printing.
- **Ambient parallax** (`useParallaxLayers`, 62rem and wider): hero phones and contours, bento phones and some pieces, part screens and pieces, the access panel's contours; each capped between 12 and 40px.
- **Story drift** (sticky mode only): the hook reads the scroll position and writes `--u`; the two pieces move 70 and 130px per step, clamped to 9rem, and the phone itself drifts at most 12px either way.
- Reduced motion: no entrances, no parallax, static story, transitions and smooth scrolling effectively off.

## Do's and Don'ts

### Do:
- **Do** keep the page white and put colour in cards and panels with a hairline edge.
- **Do** use the one radius family: 24px cards, 32px panels, 16px pieces, round pills.
- **Do** set words on solid orange in white on Fill Orange, and orange text in Deep Orange.
- **Do** cut real screens by the card's edge and cut every piece from a real capture.
- **Do** vary card size and tint so neighbours differ.
- **Do** keep the ride story complete in static mode, each step with its own phone.
- **Do** keep the ride steps as one ruled list and the entrances quiet and one-time.
- **Do** say what SAKAY is and does, and label demonstration data.
- **Do** keep parallax to pictures, 62rem and wider, off with reduced motion.
- **Do** keep tint behind text light enough for soft ink to pass AA.

### Don't:
- **Don't** fill a section or panel with solid orange.
- **Don't** put words of any colour on #ff6600; use Fill Orange with white.
- **Don't** box the ride steps into cards, or add a list of what SAKAY is not.
- **Don't** change the ground colour between sections; only the footer is dark.
- **Don't** stretch the wordmark, put anything below it, or box the footer into cards.
- **Don't** lay out identical cards in a row or add floating decoration without a job. Gradients and glows here are the warm atmosphere and the light behind screens, nothing else.
- **Don't** add a second typeface or hard offset shadows.
- **Don't** take over, snap or pause the page's scrolling, or put a control inside the story.
- **Don't** hide one portal behind a tab.
- **Don't** link a tile without a verified https address, or call a fare official or approved.
- **Don't** imply a launch, an endorsement, a partnership or results.

## Not canonized

Carried by the build, not a rule to inherit: H2 tracking is -0.025em and H1 -0.03em.
