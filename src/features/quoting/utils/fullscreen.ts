/** Asks for the whole screen. Browsers that cannot (iPhone) or will not simply stay as they are. */
export function enterFullscreen(): void {
  if (document.fullscreenElement || !document.fullscreenEnabled) return;
  void document.documentElement.requestFullscreen().catch(() => undefined);
}

export function leaveFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}
