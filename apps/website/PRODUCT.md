# Product

<!-- impeccable:product-schema 1 -->

> Written from the explicit Prompt 2 brief and repository evidence, not from an interview. Facts marked **(assumed)** were inferred and need the owner's confirmation.

## Platform

web

## Stack

Delegated by the owner ("determine the most appropriate way to implement the website within the existing repository"). Chosen: a separate, isolated workspace app at `apps/website` (React 19 + TypeScript + Vite, the same stack and versions as the other apps), one page, no router, no backend, no Supabase, no `@sakay/shared` import. Styling is centralized CSS in `src/styles/` (the convention in AGENTS.md) instead of MUI: the page has no forms or data, and Material UI would add weight and a look the site should not inherit **(assumed; flagged for review)**. Build path: code-first (no image generation tool available).

## Users

- LGU staff, TODA officers, academic evaluators and prospective partners who are told about SAKAY and open the site to understand what it is, whether it is real, and how to get in touch. They read on phones and laptops, often briefly.
- Everyday commuters and tricycle drivers in Calapan City who may be curious. The site is informational: nobody can book a ride or sign in here.

## Product Purpose

SAKAY (Smart Assisted Kommuter Access sYstem) is a mobile and web-based tricycle booking system for Calapan City, with ride sharing and transportation reports. It is a capstone project of the School of Information Technology, Divine Word College of Calapan, Inc. (BSIT, August 2026). The website presents SAKAY as a developed capstone platform for Calapan City's tricycle transport. Success: a visitor can say in one minute what SAKAY is, who it serves, what is built, and that it is a capstone project.

## Positioning

SAKAY supplements roadside hailing and TODA terminal queues; it does not replace them. Drivers join through an accredited TODA: the TODA reviews and endorses, the LGU verifies, and only then can a driver go online. That TODA-centered structure, with LGU and TODA tools around it, is what generic ride-hailing apps do not offer (paper, Introduction).

## Operating Context

- Four parts: Passenger PWA, Driver PWA, TODA Administrator Portal, LGU Administrator Portal; one Express backend; Supabase for data.
- Passengers pay the driver in cash (the app's only payment choice today).
- Fares are estimates from a configured fare matrix that the LGU administrator can change in the portal. They are not LGU-approved fares and must never be described as approved, official or government-authorized.
- Bookings are offered to eligible, verified, online drivers one at a time, TODA-first, with a short time to accept; the search widens if nobody accepts. It is rule-based; there is no AI.
- Shared rides pair at most two bookings in one tricycle (seat capacity 4, so at most 2 passengers per shared booking); the driver's Accept completes the match.
- The website is public, static and informational. It must not connect to Supabase or the SAKAY backend.

## Capabilities and Constraints

Verified in code and, where noted in `docs/audit/SAKAY_Final_System_Verification_2026-12-07.md`, in a browser on SAKAY-Demo: pickup by current location or map pin; destination by place search, a short list of Calapan landmarks, or saved places; Solo and Shared bookings; fare estimate before booking; rule-based dispatch; accept/decline by the driver; live trip tracking; ratings; trip history with fare breakdown; Share Live Trip link; TODA and LGU portals (applications and verification, rosters, live trips, announcements, fare rule and service area, reports, audit log).

Not built, never to be advertised (a rule for writing the page, not a list to print on it): push notifications (no FCM), CPSD seminars, scheduled bookings, online payments, app-store distribution. Not advertised because not confirmed to work end to end: the Urgent Safety Report and incident reporting. SAKAY is not publicly launched: the page does not say so (owner decision, Prompt 2.5) and must never say or imply that it is.

## Brand Commitments

Existing and binding: orange #FF6600, Poppins, the SAKAY wordmark, Toto the tamaraw, the topographic contour texture of the splash screen, the existing illustrations (labelled as illustrations, never as screens). Orange is the accent, not the ground (Prompts 2.1 and 2.4): a soft orange-tinted atmosphere and light cards carry the warmth; solid orange marks only small things (buttons, number badges, dots), with white words on a deeper orange where there are words (Prompt 2.5). The visual blueprint since Prompt 2.4 is the owner's reference image (a centred SaaS landing page with a product-led hero, a bento grid, a statistics row and a product panel beside stacked steps), translated into SAKAY's own colours, screens and facts. Tagalog/English are the product's two languages; this site is in English **(assumed)**.

## Evidence on Hand

- Paper: `../SAKAY Supporting Docs/SAKAY.docx` (title page, Introduction, Statement of the Problem, Objectives). Survey figures with their context: 50 randomly selected commuters (84% rely mainly on roadside hailing; 88% have been refused because the destination was too far or not profitable enough); 25 tricycle drivers (all report roughly 30 to 45 minutes of idle waiting off-peak under first-in, first-out queuing).
- Real contact: `teamsakay@gmail.com`, the address the team gave for questions and feedback, already shown in the apps (`packages/shared/src/config/aboutSakay.ts`). It is the ONLY contact detail the public page shows. The developers' names are in the apps' About pages but are **not published on the website** (owner decision, Prompt 2.1): no individual's name, profile or number appears.
- Real screens: captured from the working apps against the SAKAY-Demo project with demonstration data.
- Deployed addresses of the four apps: given by the owner on 2026-12-07 (they are not in the repository; each app is a Cloudflare Worker named in its own `wrangler.jsonc`): `https://sakay-passenger.sakaycalapan.workers.dev`, `https://sakay-driver.sakaycalapan.workers.dev`, `https://sakay-toda.sakaycalapan.workers.dev`, `https://sakay-lgu.sakaycalapan.workers.dev`. Each was fetched (HTML only) and answered 200 with the title of its own app. They live only in `src/config/platformApps.ts`.
- Absent, never to invent: users, trips, adoption, testimonials, partnerships, endorsements, pricing, a public URL, store listings, social accounts, an office address.

## Product Principles

1. Say what is built, with confidence; a smaller true claim beats a larger vague one, and what is not built is simply not claimed.
2. Show the real apps; label illustrations as illustrations and demonstration data as demonstration data.
3. Respect the TODA: SAKAY adds an option next to roadside hailing and terminals.
4. Fare language stays "estimate from the configured fare matrix".
5. A public page holds no connection to any SAKAY system.

## Accessibility & Inclusion

Semantic HTML, keyboard operable, visible focus, WCAG AA contrast (white text on #FF6600 does not pass, so words on orange are white on the deeper #C44F00), reduced-motion respected, readable on a small phone, Philippine-English plain language for readers who are not technical.
