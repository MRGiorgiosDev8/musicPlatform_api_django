/**
 * Ripple-эффект для кнопок публичного профиля и результатов поиска.
 *
 * Обработчик делегируется на document: кнопки комментариев и блок «Очистить
 * поиск» создаются динамически, поэтому статический querySelector до них не
 * достаёт. Клик по кнопке внутри одного из контейнеров добавляет временный
 * span, который GSAP растворяет и увеличивает (см. запрошенный эффект).
 *
 * Фаза capture нужна кнопке «Сохранить» в фильтре плейлистов: её собственный
 * обработчик сразу выставляет disabled, и в bubble-фазе ripple уже не создать.
 *
 * При reduced motion или отсутствии gsap ничего не делаем: кнопки остаются
 * полностью рабочими.
 */
const RIPPLE_CONTAINERS =
  '#public-filter-panel, #public-comments-root, .search-results-summary, .playlist-filter-card, .playlist-filter-offcanvas';
const RIPPLE_TARGETS = 'button, .btn';
const RIPPLE_DURATION = 0.8;
const RIPPLE_MIN_SIZE = 48;

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

document.addEventListener(
  'click',
  (event) => {
    if (typeof gsap === 'undefined' || prefersReducedMotion()) return;

    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;

    const button = target.closest<HTMLElement>(RIPPLE_TARGETS);
    if (!button || button.matches(':disabled') || button.classList.contains('btn-close')) return;
    // У «Сохранить» в фильтре плейлистов ripple визуально меняет форму кнопки.
    if (button.hasAttribute('data-playlist-title-save')) return;
    if (!button.closest(RIPPLE_CONTAINERS)) return;

    button.classList.add('btn-ripple-host');

    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height, RIPPLE_MIN_SIZE) * 2;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const ripple = document.createElement('span');
    ripple.className = 'btn-ripple-wave';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.cssText = `
    position: absolute;
    left: ${x}px;
    top: ${y}px;
    width: ${size}px;
    height: ${size}px;
    margin-left: ${-size / 2}px;
    margin-top: ${-size / 2}px;
    border-radius: 50%;
    background: #ff3b3b;
    pointer-events: none;
    transform: scale(0);
    opacity: 1;
  `;

    button.appendChild(ripple);

    gsap.to(ripple, {
      scale: 1,
      opacity: 0,
      duration: RIPPLE_DURATION,
      ease: 'power2.out',
      onComplete: () => ripple.remove(),
    });
  },
  true
);

export {};
