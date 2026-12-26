import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createDefaultLayout } from '@/core/constants';
import { buildClientScene } from '../../utils/clientScene';
import { DrawerModel } from './DrawerModel';

const scene = buildClientScene(createDefaultLayout(), new Map(), 'Drawer');

function frameWindow(): Window {
  const frame = screen.getByTitle<HTMLIFrameElement>('Drawer');
  if (!frame.contentWindow) throw new Error('no window');
  return frame.contentWindow;
}
const from = (source: Window, type: string) =>
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { source, origin: location.origin, data: { type } })
    );
  });

describe('DrawerModel', () => {
  it('sends the drawer once the page is ready, and passes on Escape', () => {
    const onEscape = vi.fn();
    render(<DrawerModel scene={scene} title="Drawer" onEscape={onEscape} />);
    const win = frameWindow();
    const post = vi.spyOn(win, 'postMessage').mockImplementation(() => undefined);

    from(window, 'drawer-scene-ready');
    expect(post).not.toHaveBeenCalled();
    from(win, 'drawer-scene-ready');
    expect(post).toHaveBeenCalledWith({ type: 'drawer-scene', scene }, location.origin);
    from(win, 'drawer-scene-escape');
    expect(onEscape).toHaveBeenCalled();
  });
});
