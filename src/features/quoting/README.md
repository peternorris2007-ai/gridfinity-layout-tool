# Quoting

Costing and client quotes. The header's Quote button opens the quote of one layout (`quoteOpen` in the view store), Jobs opens the clients with their drawers and quotes (`useJobsStore`).

## Key files

- `engine/pricing.ts`: `buildQuote`, pure. Material and machine cost with a scrap buffer, markup or true margin, cost-based baseplate with a floor, setup and per-plate labour, minimum order, payment fee, VAT, rounding
- `engine/rates.ts`: every rate with its default and `sanitizeRates`
- `engine/formatQuote.ts`: client quote and internal breakdown as Markdown for copying
- `utils/quoteInput.ts`: layout to quote lines, plates and baseplate figures
- `utils/clientScene.ts`: the drawer as the 3D page in `public/planner/` draws it
- `components/ClientMode`: full-screen client presentation, opened through `useClientModeStore`
- `components/QuotingRoot`: always mounted; keeps jobs in step and shows the jobs and client screens
- `workspace/`: offline-first documents, merged and synced with the Worker in `cloudflare/workspace.ts`
- `jobs/job.ts`: what a job and a given quote are, as documents
- `jobs/drawerSync.ts`: keeps the open layout and its drawer in the job the same
- `jobs/photoPlan.ts`: drawers planned from a photo; the photo is a document of its own, kept online only
- `components/PhotoPlanner`: the photo planner in `public/planner/`, for a job or on its own at `/?photo`. `components/PhotoReturn` leads back to it from the layout tool
- `backup/`: the backup file with its restore, and `driveScript.gs`, which runs in the owner's Google account
- `jobs/jobQuote.ts`: one quote over several drawers
- `text.ts`: wording that exists only in this fork, kept out of the locale files so upstream merges stay clean
- `utils/priceList.ts`: per-size trade and retail list for kitchen companies
- `store/quotingStore.ts`: rates, delivery choice and slicer figures, in localStorage

## Gotchas

- Custom bins are priced from their saved design (`useLinkedDesignEstimates`), which loads after first render: `useQuote().loading`.
- Anything a client sees uses the look in `styles/client.css`; the PDF repeats it because it prints on its own.
- Two channels: `direct` (home owner) and `trade` (kitchen company, own markup or a discount off direct).
- A given quote keeps its exact HTML, so later price or layout changes never alter it.
- Edits on two devices never overwrite each other: a drawer changed on both is kept twice.
- Rates and jobs live in the browser and the Worker's storage, never in source, so a public fork does not publish them.
- Tool estimates are calibrated (`calibrationGrams`, `calibrationHours`); slicer figures and the per-cell baseplate rate are not.
- Plate warm-up is per plate, so it is spread across estimated rows. Slicer figures already include it.
- The client view must not say Gridfinity or the material name: `clientSafe` rewrites labels.
- Strings repeat English in every locale and are allowlisted: the quote wording follows a fixed business template.
