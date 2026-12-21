/**
 * Shimmer-блик на кнопках: поиск (`.form-search .custom-button`),
 * стрелки прокрутки жанров (`.trending-toolbar .scroll-left/right`),
 * кнопки фильтров/комментариев/очистки поиска, «О профиле» и ссылка
 * «Публичная страница».
 *
 * Базовый цвет фона кнопки не меняется: при наведении по ней пробегает
 * световой градиент. Стили блика — static/css/components.css, здесь только
 * gsap-анимация. Обработчик делегируется на document, потому что кнопки
 * комментариев и очистки поиска создаются динамически. При reduced motion или
 * отсутствии gsap ничего не делаем: кнопки остаются полностью рабочими.
 */
const SHIMMER_BUTTONS =
  '.form-search .custom-button, .trending-toolbar .scroll-left, .trending-toolbar .scroll-right, .public-profile-about-trigger, .playlists-hero__public-link, .audio-preview-toggle';
const SHIMMER_CONTAINERS =
  '#public-filter-panel, #public-comments-root, .search-results-summary, .playlist-filter-card, .playlist-filter-offcanvas';
const SHIMMER_TARGETS = 'button, .btn';

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const resolveShimmerButton = (target: Element | null): HTMLElement | null => {
  if (!target || typeof target.closest !== 'function') return null;

  const directButton = target.closest<HTMLElement>(SHIMMER_BUTTONS);
  if (directButton) return directButton;

  const button = target.closest<HTMLElement>(SHIMMER_TARGETS);
  if (!button || !button.closest(SHIMMER_CONTAINERS)) return null;
  return button;
};

document.addEventListener('mouseover', (event) => {
  if (typeof gsap === 'undefined' || prefersReducedMotion()) return;

  const target = event.target as Element | null;
  const button = resolveShimmerButton(target);
  if (!button || button.matches(':disabled') || button.classList.contains('btn-close')) return;

  // Движение курсора внутри самой кнопки не должно перезапускать блик.
  if (event.relatedTarget instanceof Node && button.contains(event.relatedTarget)) return;

  const isScrollButton =
    button.classList.contains('scroll-left') || button.classList.contains('scroll-right');

  button.classList.add('btn-shimmer-host');

  // Быстрый повторный hover не должен оставлять несколько бликов.
  const stale = button.querySelectorAll('.btn-shimmer-overlay');
  gsap.killTweensOf(stale);
  stale.forEach((node) => node.remove());

  const overlay = document.createElement('span');
  overlay.className = 'btn-shimmer-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  button.appendChild(overlay);

  gsap.fromTo(
    overlay,
    { left: '-100%' },
    {
      left: '200%',
      duration: isScrollButton ? 0.8 : 0.6,
      ease: 'power2.out',
      overwrite: true,
      onComplete: () => overlay.remove(),
    }
  );
});

export {};
