const FRAME_ID = 'quote-print-frame';

/**
 * Print a standalone HTML document without the app around it. A hidden iframe
 * keeps the app's own print stylesheet (which prints the layout) out of it.
 * Browsers name a saved PDF after the page title, so the app's title is
 * swapped while the dialog is open.
 */
export function printDocument(html: string, title: string): void {
  document.getElementById(FRAME_ID)?.remove();
  const iframe = document.createElement('iframe');
  iframe.id = FRAME_ID;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;';
  const previousTitle = document.title;

  iframe.addEventListener(
    'load',
    () => {
      const win = iframe.contentWindow;
      if (!win) return;
      document.title = title;
      // Safari may never fire afterprint; the frame is then replaced on the next print.
      win.addEventListener(
        'afterprint',
        () => {
          document.title = previousTitle;
          setTimeout(() => iframe.remove(), 0);
        },
        { once: true }
      );
      win.focus();
      win.print();
    },
    { once: true }
  );
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
