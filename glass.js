/* Glass jelly buttons: light follows the finger, slight 3D tilt, squash on press, wobble on release. */
(() => {
  const MAX_TILT = 7; // degrees
  function setPos(el, e) {
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    el.style.setProperty('--ry', `${((x - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${((0.5 - y) * 2 * MAX_TILT).toFixed(2)}deg`);
  }
  function reset(el) {
    el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--mx', '50%'); el.style.setProperty('--my', '30%');
    el.classList.remove('is-active');
  }
  function splash(el, e) {
    const r = el.getBoundingClientRect(); const d = Math.max(r.width, r.height) * 1.6;
    const s = document.createElement('span'); s.className = 'gb-splash';
    s.style.width = s.style.height = `${d}px`; s.style.left = `${e.clientX - r.left}px`; s.style.top = `${e.clientY - r.top}px`;
    el.appendChild(s); setTimeout(() => s.remove(), 720);
  }
  const target = (e) => e.target.closest && e.target.closest('.gb');
  let raf = 0; let last = null;
  // one style write per frame at most (keeps taps smooth on low-end phones)
  document.addEventListener('pointermove', (e) => { last = e; if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const el = target(last); if (el) { el.classList.add('is-active'); setPos(el, last); } }); }, { passive: true });
  document.addEventListener('pointerover', (e) => { const el = target(e); if (el) el.classList.add('is-active'); });
  document.addEventListener('pointerout', (e) => { const el = target(e); if (el && !el.contains(e.relatedTarget)) { el.classList.remove('is-press'); reset(el); } });
  document.addEventListener('pointerdown', (e) => {
    const el = target(e); if (!el || el.disabled) return;
    setPos(el, e); el.classList.remove('is-jelly'); el.classList.add('is-press', 'is-active'); splash(el, e);
    if (navigator.vibrate) navigator.vibrate(8);
  });
  const release = (e) => {
    document.querySelectorAll('.gb.is-press').forEach((el) => {
      el.classList.remove('is-press');
      void el.offsetWidth; // restart animation
      el.classList.add('is-jelly');
      setTimeout(() => { el.classList.remove('is-jelly'); if (e.pointerType !== 'mouse') reset(el); }, 650);
    });
  };
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
})();
