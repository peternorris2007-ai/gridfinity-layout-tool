# Quoting

Costing and client quotes for a layout, opened from the header's Quote button through `quoteOpen` in the view store and mounted at App level.

## Key files

- `engine/pricing.ts`: `buildQuote`, pure. Material and machine cost with a scrap buffer, markup or true margin, cost-based baseplate with a floor, setup and per-plate labour, minimum order, payment fee, VAT, rounding
- `engine/rates.ts`: every rate with its default and `sanitizeRates`
- `engine/formatQuote.ts`: client quote and internal breakdown as Markdown for copying
- `utils/quoteInput.ts`: layout to quote lines, plates and baseplate figures
- `utils/clientScene.ts`: the drawer as the 3D page in `public/planner/` draws it
- `components/ClientMode`: full-screen client presentation, opened through `useClientModeStore`
- `text.ts`: wording that exists only in this fork, kept out of the locale files so upstream merges stay clean
- `utils/priceList.ts`: per-size trade and retail list for kitchen companies
- `store/quotingStore.ts`: rates, delivery choice and slicer figures, in localStorage

## Gotchas

- Custom bins are priced from their saved design (`useLinkedDesignEstimates`), which loads after first render: `useQuote().loading`.
- Anything a client sees uses the look in `styles/client.css`; the PDF repeats it because it prints on its own.
- Two channels: `direct` (home owner) and `trade` (kitchen company, own markup or a discount off direct).
- Rates live in the browser, never in source, so a public fork does not publish them.
- Tool estimates are calibrated (`calibrationGrams`, `calibrationHours`); slicer figures and the per-cell baseplate rate are not.
- Plate warm-up is per plate, so it is spread across estimated rows. Slicer figures already include it.
- The client view must not say Gridfinity or the material name: `clientSafe` rewrites labels.
- Strings repeat English in every locale and are allowlisted: the quote wording follows a fixed business template.
