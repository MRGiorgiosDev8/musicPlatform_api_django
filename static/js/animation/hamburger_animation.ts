/**
 * Гамбургер навигации (`.hamburger.hamburger--elastic`).
 *
 * Класс `.is-active` управляет CSS-анимацией из библиотеки `hamburgers`.
 * Раньше он переключался напрямую на каждый click, из-за чего при быстрых
 * кликах расходился с фактическим состоянием Bootstrap Collapse: Bootstrap
 * игнорирует повторные клики во время перехода, а наш обработчик — нет.
 * Теперь класс синхронизируется с событиями Collapse, поэтому меню и иконка
 * всегда в одном состоянии. Без Bootstrap сохраняется прежнее поведение.
 */
document.addEventListener('DOMContentLoaded', () => {
  const hamburgerTogglers = document.querySelectorAll<HTMLElement>('.hamburger.hamburger--elastic');
  const hasBootstrapCollapse = typeof bootstrap !== 'undefined' && Boolean(bootstrap.Collapse);

  const resolveCollapse = (toggler: HTMLElement): HTMLElement | null => {
    const selector =
      toggler.getAttribute('data-bs-target') || toggler.getAttribute('aria-controls');
    if (!selector) return null;
    const target = selector.startsWith('#') ? selector : `#${selector}`;
    try {
      return document.querySelector<HTMLElement>(target);
    } catch {
      return null;
    }
  };

  hamburgerTogglers.forEach((toggler) => {
    const setActive = (active: boolean): void => {
      toggler.classList.toggle('is-active', active);
    };

    const collapse = resolveCollapse(toggler);
    if (!hasBootstrapCollapse || !collapse) {
      toggler.addEventListener('click', () => setActive(!toggler.classList.contains('is-active')));
      return;
    }

    collapse.addEventListener('show.bs.collapse', () => setActive(true));
    collapse.addEventListener('shown.bs.collapse', () => setActive(true));
    collapse.addEventListener('hide.bs.collapse', () => setActive(false));
    collapse.addEventListener('hidden.bs.collapse', () => setActive(false));

    // Начальное состояние — на случай, если меню отрисовано открытым.
    if (collapse.classList.contains('show')) setActive(true);
  });
});

export {};
