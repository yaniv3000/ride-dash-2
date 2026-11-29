// Swiping up and down between the speedometer and the ride map.
window.RD = window.RD || {};

(() => {
  const KEY = 'ride-dash2.slide';
  const DISTANCE = 70;   // points the finger must travel
  const TIME_MS = 900;   // a flick or swipe, not a slow drag
  let leaving = false;

  // The page being opened slides in from the same side the finger came from.
  try {
    const way = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (way) document.documentElement.dataset.slide = way;
    setTimeout(() => { delete document.documentElement.dataset.slide; }, 600);
  } catch (e) { /* storage blocked: no animation */ }

  // A page restored by the browser's Back button must not stay slid away.
  window.addEventListener('pageshow', () => {
    leaving = false;
    delete document.documentElement.dataset.leave;
  });

  function go(url, way) {
    if (leaving) return;
    leaving = true;
    try { sessionStorage.setItem(KEY, way); } catch (e) { /* fine */ }
    document.documentElement.dataset.leave = way;
    setTimeout(() => { location.assign(url); }, 160);
  }

  // way: 'up' or 'down'. allowed(element) says whether a swipe may start there.
  function listen({ way, url, allowed }) {
    let from = null;
    const begin = (x, y, target) => {
      const page = document.scrollingElement;
      // Only at the end of the page, so ordinary scrolling still works.
      const atEdge = way === 'down'
        ? window.scrollY <= 2
        : window.scrollY + window.innerHeight >= page.scrollHeight - 2;
      from = atEdge && allowed(target) ? { x, y, at: Date.now() } : null;
    };
    const end = (x, y) => {
      if (!from) return;
      const dx = x - from.x;
      const dy = y - from.y;
      const quick = Date.now() - from.at < TIME_MS;
      from = null;
      const along = way === 'up' ? -dy : dy;
      if (quick && along > DISTANCE && along > Math.abs(dx) * 1.5) go(url, way);
    };

    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { from = null; return; }
      begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0];
      if (t) end(t.clientX, t.clientY);
    }, { passive: true });
    document.addEventListener('touchcancel', () => { from = null; }, { passive: true });
    // A mouse drag does the same on a computer.
    document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) begin(e.clientX, e.clientY, e.target); });
    document.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') end(e.clientX, e.clientY); });
  }

  RD.swipe = { listen };
})();
