/**
 * Wording for the parts of quoting that exist only in this fork. Kept here, not
 * in the locale files, so updates from the original project merge without
 * conflicts in fifteen of them.
 */
export const QUOTING_TEXT = {
  warning: {
    missing: 'Custom design not found: priced as a plain bin. Enter slicer figures.',
    rough: 'Rough estimate for this design. Enter slicer figures.',
  },
  client: {
    show: 'Show client',
    label: 'Your drawer',
    close: 'Close',
    view: 'View',
    model: 'In 3D',
    plan: 'Plan',
    modelHint: 'Drag to turn, pinch to come closer',
    size: (w: number, d: number, h: number) =>
      `${Math.round(w)} mm wide, ${Math.round(d)} mm deep, ${Math.round(h)} mm high`,
    contents: 'Made for',
    storage: 'Open storage',
    showPrice: 'Show price',
    hidePrice: 'Hide price',
    price: 'Your price',
    tradePrice: 'Trade price',
    includes: (delivery: boolean, vat: boolean) =>
      `Design, making and fitting layout${delivery ? ', delivered to your door' : ', ready for collection'}${vat ? '. Includes VAT' : ''}.`,
    preparing: 'One moment',
  },
} as const;
