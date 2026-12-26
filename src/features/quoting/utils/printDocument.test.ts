// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { printDocument } from './printDocument';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('printDocument', () => {
  it('prints the document in a hidden frame and keeps only one frame', async () => {
    printDocument('<p>one</p>', 'Quote A');
    printDocument('<p>two</p>', 'Quote B');
    const frames = document.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    const frame = frames[0];
    if (!frame) throw new Error('no frame');
    expect(frame.srcdoc).toBe('<p>two</p>');
    expect(frame.getAttribute('aria-hidden')).toBe('true');

    await vi.waitFor(() => expect(document.title).toBe('Quote B'));
    frame.contentWindow?.dispatchEvent(new Event('afterprint'));
    await vi.waitFor(() => expect(document.querySelector('iframe')).toBeNull());
  });

  describe('on Android', () => {
    beforeEach(() => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 16)');
    });
    afterEach(() => vi.restoreAllMocks());

    it('prints from a new tab', () => {
      const frame = document.body.appendChild(document.createElement('iframe'));
      const tab = frame.contentWindow;
      if (!tab) throw new Error('no window');
      const print = vi.fn();
      tab.print = print;
      vi.spyOn(window, 'open').mockReturnValue(tab);

      printDocument('<p>one</p>', 'Quote A');
      tab.dispatchEvent(new Event('load'));

      expect(tab.document.body.innerHTML).toContain('<p>one</p>');
      expect(tab.document.title).toBe('Quote A');
      expect(print).toHaveBeenCalled();
      expect(document.querySelector('#quote-print-frame')).toBeNull();
    });

    it('falls back to the hidden frame when the tab is blocked', () => {
      vi.spyOn(window, 'open').mockReturnValue(null);
      printDocument('<p>one</p>', 'Quote A');
      expect(document.querySelector('#quote-print-frame')).not.toBeNull();
    });
  });
});
