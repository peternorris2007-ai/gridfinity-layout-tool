import { useEffect, useRef, useState } from 'react';
import type { ClientScene } from '../../utils/clientScene';

interface DrawerModelProps {
  /** Null while the drawer is still being read. */
  readonly scene: ClientScene | null;
  readonly title: string;
  /** Escape pressed while the picture has the focus. */
  readonly onEscape: () => void;
}

/**
 * The drawer in 3D, turned by hand. Drawn by the planner page in its own frame,
 * so the planner and the quote show the client the same picture.
 */
export function DrawerModel({ scene, title, onEscape }: DrawerModelProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent<unknown>) => {
      if (e.origin !== location.origin || e.source !== frameRef.current?.contentWindow) return;
      const type = (e.data as { type?: unknown } | null)?.type;
      if (type === 'drawer-scene-ready') setReady(true);
      else if (type === 'drawer-scene-escape') onEscape();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onEscape]);

  useEffect(() => {
    if (!ready || !scene) return;
    frameRef.current?.contentWindow?.postMessage({ type: 'drawer-scene', scene }, location.origin);
  }, [ready, scene]);

  return (
    <iframe
      ref={frameRef}
      src="/planner/view.html"
      title={title}
      className="client-mode-model"
      data-ready={ready && scene !== null}
    />
  );
}
