// Native scroll snap handles normal movement. A released, idle touch sometimes
// leaves Chromium between snap points; finish at a whole card without changing
// the game state or interfering with a finger that is still on the hand.
export function stabilizeHandSnap(hand) {
  let touching = false;
  let idleTimer;
  let disposed = false;
  const schedule = () => {
    clearTimeout(idleTimer);
    if (disposed || touching || !hand.isConnected || window.innerWidth > 700) return;
    idleTimer = setTimeout(() => {
      if (disposed || touching || !hand.isConnected || window.innerWidth > 700) return;
      const viewport = hand.getBoundingClientRect();
      const padding = parseFloat(getComputedStyle(hand).scrollPaddingLeft) || 0;
      const limit = hand.scrollWidth - hand.clientWidth;
      const points = [...hand.querySelectorAll('.hand-card-slot')].map(slot =>
        Math.max(0, Math.min(limit, hand.scrollLeft + slot.getBoundingClientRect().left - viewport.left - padding)));
      if (!points.length) return;
      const nearest = points.reduce((a, b) => Math.abs(a - hand.scrollLeft) <= Math.abs(b - hand.scrollLeft) ? a : b);
      if (Math.abs(nearest - hand.scrollLeft) > 1) {
        hand.scrollTo({ left: nearest, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
    }, 180);
  };
  const start = () => { touching = true; clearTimeout(idleTimer); };
  const end = event => { touching = event.touches.length > 0; schedule(); };
  const cancel = () => { touching = false; schedule(); };
  hand.addEventListener('touchstart', start, { passive: true });
  hand.addEventListener('touchend', end, { passive: true });
  hand.addEventListener('touchcancel', cancel, { passive: true });
  hand.addEventListener('scroll', schedule, { passive: true });
  return () => {
    disposed = true;
    clearTimeout(idleTimer);
    hand.removeEventListener('touchstart', start);
    hand.removeEventListener('touchend', end);
    hand.removeEventListener('touchcancel', cancel);
    hand.removeEventListener('scroll', schedule);
  };
}

// A render can replace the hand before ResizeObserver or animation-frame
// callbacks run, especially in background tabs. Release the old view directly
// at replacement; do not depend on a later resize notification for cleanup.
export function attachHandViewport(hand, hint) {
  let disposed = false;
  const disposeSnap = stabilizeHandSnap(hand);
  const updateHint = () => {
    if (disposed || !hand.isConnected) return;
    const overflow = hand.scrollWidth > hand.clientWidth + 2;
    hint.hidden = !overflow;
    const controls = hand.parentElement.querySelector('.hand-scroll-controls');
    if (controls) {
      controls.hidden = !overflow;
      controls.querySelector('[data-hand-direction="previous"]').disabled = hand.scrollLeft <= 2;
      controls.querySelector('[data-hand-direction="next"]').disabled = hand.scrollLeft >= hand.scrollWidth - hand.clientWidth - 2;
    }
    if (!overflow) return;
    const view = hand.getBoundingClientRect();
    const slots = [...hand.querySelectorAll('.hand-card-slot')];
    const right = slots.filter(slot => slot.getBoundingClientRect().right > view.right + 3).length;
    const left = slots.filter(slot => slot.getBoundingClientRect().left < view.left - 3).length;
    hint.textContent = right ? `向左滑动 · 右侧还有 ${right} 张` : `向右滑动 · 左侧还有 ${left} 张`;
  };
  hand.addEventListener('scroll', updateHint, { passive: true });
  const observer = new ResizeObserver(() => {
    if (!hand.isConnected) return observer.disconnect();
    updateHint();
  });
  observer.observe(hand);
  const frame = requestAnimationFrame(updateHint);
  return () => {
    disposed = true;
    observer.disconnect();
    cancelAnimationFrame(frame);
    hand.removeEventListener('scroll', updateHint);
    disposeSnap();
  };
}
