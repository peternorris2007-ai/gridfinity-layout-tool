// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { enterFullscreen, leaveFullscreen } from './fullscreen';

describe('fullscreen', () => {
  it('does nothing where the browser has no full screen', () => {
    expect(() => {
      enterFullscreen();
      leaveFullscreen();
    }).not.toThrow();
  });
});
