# Kobbi family features roadmap

Planning draft · 22 December 2026 · Singapore first

## Nearby family map

Start with the existing ClinicFinder in src/clinics.tsx and the places function in supabase/functions/places/index.ts. The first release should answer two questions quickly. Which children's clinic can we reach before it closes? Which nearby centres offer the care we need for our child's age and start month?

### Find a place

- Offer current foreground location, a postal code, or a pin. Allow manual search when GPS is denied. Show the chosen origin and let parents search again after panning.
- Keep map pins and the accessible list in sync. Start with the nearest matches. Offer 500 m, 1, 3, 5 and 10 km radii and islandwide search. Clearly distinguish straight-line distance from walking and driving time.
- Show the exact branch, address, distance, contact details, source and last update. Offer directions, call, website and save actions. Match records by branch address and coordinates before attaching Google reviews.
- Show Google rating, review count, attributed excerpts and a link to all reviews where available. Fetch reviews on demand. Keep Village feedback separate. Use Google Maps for mapped Google Places results and follow attribution and storage requirements.
- On a slow connection, show the list first. If a provider fails, label stale or missing fields and allow retry. A failed lookup must never imply that no nearby care exists.

### Time-sensitive clinic search

- Separate paediatricians, GPs confirmed to accept children, polyclinics, 24-hour clinics, urgent care and children's emergency departments. Show infant age restrictions when confirmed.
- Refresh hours on search, app resume and before navigation. Recalculate at opening, lunch breaks, closing and midnight in Singapore time. Account for special dates and overnight hours. Show unknown status when holiday hours are uncertain.
- Show open now, closing soon and expected open on arrival. Use a current travel estimate and a published registration cutoff when available. Display registration and queue information separately from operating hours. Offer a call button when intake is uncertain.
- Test a clinic closing before arrival, an overnight interval, split hours, a holiday exception, an early registration cutoff and an unavailable routing service.

### Preschool and infant care

- Join ECDA records by centre code. Import programme levels, fees, additional charges and reported monthly vacancies. Display the source month and refresh date. Distinguish unknown, full and available. Confirm enrolment with the centre.
- Filter by age at intake, start month, infant care, playgroup, N1, N2, K1, K2, session length, hours, fees and distance. Include a complete branch service list with fees and sources for each published offering.
- Supplement ECDA data with centre-confirmed languages, transport, meals, dietary options, enrichment, learning support and facilities. Mark unpublished details as unknown.
- Compare up to five centres. Let families shortlist, share privately, track applications and opt into vacancy changes. Test duplicate operator names, missing fees, month rollover and repeated notifications.

Later categories include children's dental care, pharmacies, speech and occupational therapy, dyslexia support, nursing rooms, playgrounds, family dining and enrichment.

### Data and cost controls

Keep provider credentials server-side where appropriate. Restrict client map keys by app. Request only required fields, set quotas and track usage. Avoid saving precise search origins by default. Google Maps and Places may incur usage charges.

- [ECDA centres and vacancies](https://data.gov.sg/datasets/d_696c994c50745b079b3684f0e90ffc53/view)
- [Google Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search)
- [Places display and attribution rules](https://developers.google.com/maps/documentation/places/web-service/policies)

## Camera-assisted sleep estimates

Extend src/monitor.tsx and reuse Care Log sleep records. Start with the spare-phone monitor and test Tapo C220 on a local network. Check individual eufy models for continuous RTSP. Event-only clips leave gaps. Verify Xiaomi models individually and exclude C300 from direct RTSP support.

- Let a caregiver select the cot area and calibrate day and night views. Combine presence and movement over time. Treat sound as an optional signal.
- Suggest sleep and wake times for caregiver review. Mark empty cots, obscured views, paused feeds and disconnections separately. Exclude unknown time from sleep totals. Preserve manual corrections and avoid duplicate records.
- Show naps, overnight totals, wake intervals and coverage gaps. Validate against caregiver logs, including quiet wakefulness and movement during sleep. Keep the feature limited to sleep journaling.
- Process locally on a dedicated phone or home hub for continuous coverage. Make it clear when processing stops. Keep camera credentials on the home device and sync only derived events for this feature. Respect existing family permissions and privacy controls.

## Baby Studio

Extend the portrait editor and monthly gallery in src/gallery.tsx. Share original templates between the app and a public web editor.

- Start with reusable backgrounds and costume overlays. Preserve the photographed baby. Offer local cutout, manual edge correction, alignment, scaling, rotation, shadows, text, stickers and undo.
- Benchmark budget devices before expanding the library. Use smaller previews, download selected templates on demand, reuse cutouts and render full resolution at export. Keep manual positioning available if detection fails.
- Keep editing local by default. Explain family storage and backup before saving. Require a separate choice to publish to Village.
- Add newborn, weekly and monthly milestones, birthdays, seasonal scenes, collages, print layouts and first-year videos. Offer a browser demo, template gallery, guides, privacy information and app links.
- Validate a small batch across different poses and lighting before expanding toward 500 designs. Target zero paid generative API calls per customer edit. Budget separately for hosting, downloads and any optional cloud processing.

## Decisions before release

Confirm the Nearby navigation placement, camera hardware for overnight tests, and whether Studio needs paid exports. Keep existing Quests accessible. Validate on physical devices and with live provider data before announcing availability.
