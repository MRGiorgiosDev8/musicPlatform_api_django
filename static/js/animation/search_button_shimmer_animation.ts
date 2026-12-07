/**
 * Shimmer-блик на кнопке поиска (`.form-search .custom-button`).
 *
 * Базовый цвет фона кнопки не меняется: при наведении по ней пробегает
 * световой градиент. Стили блика — static/css/components.css, здесь только
 * gsap-анимация. При reduced motion или отсутствии gsap ничего не делаем:
 * кнопка остаётся полностью рабочей.
 */
document.addEventListener('DOMContentLoaded', () => {
  const buttons = document.querySelectorAll<HTMLButtonElement>(
    '.form-search .custom-button'
  );
  if (!buttons.length) return;
  if (typeof gsap === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  buttons.forEach((button) => {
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
          duration: 0.6,
          ease: 'power2.out',
          overwrite: true,
          onComplete: () => overlay.remove(),
        }
      );
    });
  });
});

export {};
