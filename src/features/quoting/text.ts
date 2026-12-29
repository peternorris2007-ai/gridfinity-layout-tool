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
    drawers: 'Your drawers',
  },
  jobs: {
    button: 'Jobs',
    title: 'Jobs',
    intro:
      'A job holds everything for one client: their details, their drawers and the quotes you gave them.',
    newClient: 'Client',
    newClientHint: 'Name or project, for example "Smith, Constantia kitchen"',
    create: 'New job',
    back: 'All jobs',
    client: 'Client',
    notes: 'Notes, only for you',
    notesHint: 'Address, phone number, access, colours',
    untitled: 'No name yet',
    summary: (drawers: number, quotes: number) =>
      `${drawers} ${drawers === 1 ? 'drawer' : 'drawers'}${quotes === 0 ? '' : `, ${quotes} ${quotes === 1 ? 'quote' : 'quotes'} given`}`,
    drawers: 'Drawers',
    noDrawers: 'No drawers yet. Start from a photo, or lay one out in the editor and add it here.',
    addOpen: (name: string) => `Add "${name}"`,
    openIsIn: 'The drawer in the editor is part of this job. Changes to it are saved here.',
    nothingOpen: 'The editor is empty. Lay out a drawer there, or start from a photo.',
    photograph: 'Photograph a drawer',
    photo: 'Photo',
    anotherSame: 'One more this size',
    copyLayout: (name: string) => `Same layout as "${name}"`,
    toFill: 'Same size. Nothing in it yet.',
    toFillNote: (names: readonly string[]) =>
      `Not in the total yet: ${names.join(', ')}. Take ${names.length === 1 ? 'its photo' : 'their photos'}, copy a layout, or remove ${names.length === 1 ? 'it' : 'them'}. Then you can save the quote.`,
    takePhoto: 'Take its photo',
    addToJob: (client: string) => `Add to ${client || 'this job'}`,
    addToClient: 'Add to the job',
    updateInJob: 'Update this drawer',
    planner: 'Plan a drawer from a photo',
    replaceTitle: 'Go back to the photo?',
    replaceMessage: (name: string) =>
      `"${name}" was changed in the layout tool since. The photo page shows it as it was before that. If you update it there, those changes are replaced.`,
    replace: 'Open the photo',
    open: 'Open',
    isOpen: 'Open now',
    remove: 'Remove',
    removeTitle: 'Remove this drawer?',
    removeMessage: (name: string) =>
      `"${name}" leaves this job. Quotes you already gave stay as they are.`,
    size: (w: number, d: number, h: number) =>
      `${Math.round(w)} × ${Math.round(d)} × ${Math.round(h)} mm`,
    check: 'Some prices are rough. Open it and look at the Internal breakdown in Quote.',
    unreadable: (names: readonly string[]) =>
      `Not in the total, because they could not be read: ${names.join(', ')}. Remove them and add them again.`,
    total: 'Total',
    totalIncludes: (delivery: boolean, vat: boolean) =>
      `With design and setup${delivery ? ' and delivery' : ''}${vat ? ', including VAT' : ''}`,
    profit: (amount: string) => `Profit ${amount}`,
    showClient: 'Show client',
    saveQuote: 'Save and print quote',
    quotes: 'Quotes given',
    noQuotes: 'None yet. A saved quote stays exactly as the client got it.',
    print: 'Print again',
    delete: 'Delete job',
    deleteTitle: 'Delete this job?',
    deleteMessage: (client: string) =>
      `This deletes the job for ${client || 'this client'} with its drawers and quotes, on all your devices. It cannot be undone.`,
    cancel: 'Cancel',
    addFailed: 'The drawer could not be added. Save the layout and try again.',
    openFailed: 'The drawer could not be opened.',
    secondVersion: (name: string) => `${name} (second version)`,
    status: {
      starting: 'Loading',
      syncing: 'Saving online',
      synced: 'Saved online',
      offline: 'No connection. Saved on this device, and sent when you are back online.',
      signedOut: 'Saved on this device only. Reload the page and sign in to save it online.',
      tooLarge: 'One item is too big to save online, so it is only on this device.',
      none: 'Saved in this browser only. This copy of the tool has no online storage.',
    },
  },
  backup: {
    button: 'Backups',
    overdue: 'Backups have stopped',
    title: 'Backups',
    intro:
      'Your jobs, quotes, rates, business details and drawer photos are saved online. A backup is a second copy that you keep yourself.',
    driveTitle: 'Every night, to your Google Drive',
    drive:
      'A small script in your own Google account saves a new copy every night. It is free, and nobody else can see the copies unless you share the folder.',
    checking: 'Checking',
    unknown: 'Needs the online tool and a connection.',
    off: 'Not set up yet.',
    waiting: 'Set up, but no backup has arrived yet.',
    last: (when: string) => `Last backup: ${when}.`,
    stale: (when: string) =>
      `The last backup was on ${when}. Something stopped it: set it up again, or run the script by hand to see why.`,
    photosLeft: (n: number) =>
      `${n} ${n === 1 ? 'photo follows' : 'photos follow'} with the next backup.`,
    setUp: 'Set up',
    setUpAgain: 'Set up again',
    againTitle: 'Set up again?',
    againMessage:
      'This makes a new key, and the script you have now stops working until you paste the new one over it.',
    cancel: 'Cancel',
    failed: 'That did not work. Check your connection and try again.',
    copy: 'Copy the script',
    copied: 'Copied',
    copyFailed: 'Could not copy. Select the text in the box and copy it yourself.',
    script: 'Script',
    openGoogle: 'Open Google Apps Script',
    stepsIntro: 'About five minutes, on a computer:',
    steps: [
      'Copy the script. It holds a key that can read all your jobs, so paste it nowhere else.',
      'Open Google Apps Script with the Google account that should keep the backups.',
      'Delete the few lines that are there, paste the script, save it, and press Run.',
      'Google asks for permission. It says that it has not verified the app, because the app is your own script. Choose Advanced, then "Go to Untitled project", select everything and continue.',
      'Come back here. This page shows the time of the first backup.',
    ],
    copyTitle: 'Now, as a file',
    save: 'Save a copy',
    saving: 'Collecting your photos',
    fileName: (day: string) => `Drawer backup ${day}.json`,
    saved: 'Backup saved.',
    savedWithout: (n: number) =>
      `Backup saved, but without ${n} ${n === 1 ? 'photo' : 'photos'} that could not be fetched.`,
    restoreTitle: 'Put something back',
    restore:
      'Choose a backup file. You then see what is different, and nothing changes until you say so.',
    choose: 'Choose a backup',
    addPhotos: 'Add photos',
    notABackup: 'That is not a backup file from this tool.',
    from: (when: string) => `Backup from ${when}`,
    nothing: 'Everything in this backup is already here.',
    gone: (jobs: number, quotes: number) =>
      `Bring back what is no longer here: ${jobs} ${jobs === 1 ? 'job' : 'jobs'}, ${quotes} ${quotes === 1 ? 'quote' : 'quotes'}`,
    changed: (clients: readonly string[]) =>
      `Go back to the older version of: ${clients.join('; ')}`,
    settings: 'Go back to the older rates and business details',
    missing: (n: number) =>
      `${n} ${n === 1 ? 'photo is' : 'photos are'} not in the file. Add ${n === 1 ? 'it' : 'them'} from the Photos folder beside the backup, or go on without.`,
    putBack: 'Put back',
    done: 'Put back.',
    notOnline: 'Wait until your jobs are saved online, then try again.',
  },
} as const;
