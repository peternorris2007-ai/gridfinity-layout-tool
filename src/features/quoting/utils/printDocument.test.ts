// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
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
});
