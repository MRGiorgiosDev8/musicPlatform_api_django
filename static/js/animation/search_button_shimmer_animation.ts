/**
 * Shimmer-блик на кнопках: поиск (`.form-search .custom-button`) и
 * стрелки прокрутки жанров (`.trending-toolbar .scroll-left/right`).
 *
 * Базовый цвет фона кнопки не меняется: при наведении по ней пробегает
 * световой градиент. Стили блика — static/css/components.css, здесь только
 * gsap-анимация. При reduced motion или отсутствии gsap ничего не делаем:
 * кнопка остаётся полностью рабочей.
 */
document.addEventListener('DOMContentLoaded', () => {
  const buttons = document.querySelectorAll<HTMLButtonElement>(
    '.form-search .custom-button, .trending-toolbar .scroll-left, .trending-toolbar .scroll-right'
  );
  if (!buttons.length) return;
  if (typeof gsap === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  buttons.forEach((button) => {
    const isScrollButton =
      button.classList.contains('scroll-left') || button.classList.contains('scroll-right');

    button.addEventListener('mouseenter', () => {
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
  });
});

export {};
