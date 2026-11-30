# Hour — Research

> **Rule:** nothing here is invented. Where data is thin, the doc says so.
>
> **Dated evidence, not current project state.** Each document keeps the facts
> available when it was researched. Recheck prices, laws, competitors and API
> capabilities before using them in a current decision. Current Hour status and
> priorities live in [`../_context.md`](../_context.md) and
> [`../_tasks.md`](../_tasks.md).

## User Profiles (`profiles/`)

1. [Small-medium theater / dance / new-circus company](profiles/01-theater-company.md) — 3-15 people, ES/CAT-based, touring EU.
2. [Indie / jazz / experimental band](profiles/02-band.md) — 5-8 people, 40-80 gigs/year.
3. [Small music production company](profiles/03-music-production-company.md) — 2-5 people, 5-15 artists.
4. [Self-managed band](profiles/04-self-managed-band.md) — no manager, no label.
5. [Solo independent artist](profiles/05-solo-artist.md) — musician, performer, choreographer self-managing.
6. [Freelance cultural distribution agent](profiles/06-freelance-distribution.md) — sells shows for several companies in parallel.
7. [Tour technician](profiles/07-tour-technician.md) — sound/lights/polyvalent, works with 2-4 companies in parallel.
8. [Manager / booking agent](profiles/08-manager-booking-agent.md) — represents multiple artists.
9. [Cross-cutting patterns](profiles/99-patterns.md) — synthesis: shared, divergent, conflicts, product implications.

## Product Research (`product/`)

10. [AI integration patterns](product/10-ai-integration-patterns.md) — 14 tools analyzed. Natural language, auto-enrichment, follow-up detection. AI as stage manager.
11. [Multichannel communication](product/11-comms-multichannel.md) — WhatsApp Cloud API, Telegram Bot API, Resend. Costs, architecture, contact timeline UX.
12. [UX patterns from competitors](product/12-ux-patterns-competitors.md) — 7 tools. Navigation, calendar, status, dark mode. 10 recommendations.
13. [Market analysis & pricing](product/13-market-pricing.md) — TAM/SAM/SOM, pricing 19/49/99€, revenue timeline, growth model.
14. [UX/UI app structure proposals](product/14-ux-proposals.md) — 6 proposals (Desk, Timeline, Board, Map, Stage, Rhythm).
15. [Onboarding & activation patterns](product/15-onboarding-activation.md) — 8 SaaS case studies, anti-patterns, template vs blank canvas, activation metrics. Recommendations for Hour.
16. [Integration ecosystem](product/16-integration-ecosystem.md) — Tool ecosystem mapping across 9 categories, integration priorities, phased roadmap. 5 key integrations identified.
17. [Tech rider & production docs](product/17-tech-rider-standards.md) — Document types, formats, versioning patterns. From Marco's direct experience + file review. Open questions pending.
18. [Multi-country invoicing, legal & i18n](product/18-invoicing-i18n-legal.md) — E-invoicing mandates (ES/FR/DE/IT/BE/NL/UK/PT), intra-community VAT, withholding tax, contracts, currencies, GDPR, i18n. Prioritized roadmap.
19. [Competitor: Orfeo](product/19-competitor-orfeo.md) — Deep dive on orfeo.pro. SAS founded 2012, Rennes, ~20 people, 600+ French clients, Django+jQuery stack. 10 modules covering planning→invoicing→HR. France-locked (DPAE, sPAIEctacle). Starts at €67/mo. Key gap: no international capability, no modern UX, no self-serve. Hour differentiates via international-first, modern stack, diffusion-focus, lower price.
20. [Product strategy review](product/20-product-strategy-review.md) — Critical product/UX review and Phase 0 MVP transversal strategy.
21. [Directorio global de salas](product/21-venue-directory-sources.md) — Fuentes públicas de salas (Basilic, Equipaments de Catalunya, Wikidata, OSM, Overture, Foursquare), licencias (ODbL, Licence Ouverte, CC), RGPD y arquitectura directorio global + `venue` adoptado. 2026-10-10.
22. [TypeSafe AI (Jev) y la capa de IA de Hour](product/2026-11-30-typesafe-jev-capa-ia.md) — Modelos «System One» (`Choice`, `Score`, `Noul`, `Box`), qué hacen y qué no, encaje en las dos piezas de IA sin chat de Hour (no vale para captura rápida; buen radar proactivo/filtro de costes al escalar). 2026-11-30.

## Correo (`research/`)

23. [Editor de correos para invitar al público](2026-11-email-builder.md): Templatical, GrapesJS-mjml, Easy Email, EmailBuilder.js, Maily, React Email editor, Unlayer, Mosaico; MJML y react-email como motores. Licencias, actividad, encaje en Svelte 5, R2, i18n, prueba con peso medido. Recomienda Templatical; lo grande es la audiencia de público. 2026-11-01.

## Infraestructura (`infra/`)

- `infra/2026-11-30-coste-base-al-escalar.md`: coste de Supabase al escalar (10 a 2.000 compañías) frente a Neon, autoalojado y Postgres gestionado; qué depende de Supabase y cómo no quedar atrapados.

## Scope

- Europe, centred on Spain / Catalonia. France, Germany, Benelux, UK, Nordics as touring destinations.
- Genres: theatre, contemporary dance, new circus, indie/jazz/experimental music.
- Sources cited inline. Anecdotal claims marked as such.
