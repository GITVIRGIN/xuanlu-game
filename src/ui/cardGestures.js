// Only a stationary primary pointer may open a long-press detail. The view
// disposes the binding before replacing its card, so stale input cannot reopen it.
export function attachCardDetailGesture(node, { onOpen, suppressClick }) {
  let timer = null;
  let pointer = null;
  let longPressed = false;
  let disposed = false;

  const stop = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    pointer = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
    window.removeEventListener('blur', stop);
    window.removeEventListener('pagehide', stop);
    document.removeEventListener('visibilitychange', visibility);
  };
  const release = event => { if (event.pointerId === pointer?.id) stop(); };
  const move = event => {
    if (event.pointerId !== pointer?.id) return;
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 10) stop();
  };
  const visibility = () => { if (document.hidden) stop(); };
  const down = event => {
    stop();
    longPressed = false;
    if (disposed || event.button !== 0 || event.isPrimary === false) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', visibility);
    timer = window.setTimeout(() => {
      const canOpen = !disposed && node.isConnected && !document.hidden;
      stop();
      if (!canOpen) return;
      longPressed = true;
      suppressClick();
      onOpen();
    }, 520);
  };
  const click = event => {
    if (!longPressed) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    longPressed = false;
  };
  const context = event => {
    event.preventDefault();
    stop();
    if (disposed || !node.isConnected || longPressed) return;
    onOpen();
  };
  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerleave', stop);
  node.addEventListener('lostpointercapture', release);
  node.addEventListener('click', click, true);
  node.addEventListener('contextmenu', context);
  return () => {
    disposed = true;
    stop();
    node.removeEventListener('pointerdown', down);
    node.removeEventListener('pointerleave', stop);
    node.removeEventListener('lostpointercapture', release);
    node.removeEventListener('click', click, true);
    node.removeEventListener('contextmenu', context);
  };
}
