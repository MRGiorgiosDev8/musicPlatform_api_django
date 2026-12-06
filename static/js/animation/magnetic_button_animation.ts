/**
 * Магнитные CTA-кнопки (`.mag-btn`): сохранение профиля, вход, регистрация.
 *
 * Стили кнопки — static/css/pages/profile.css; здесь только hover/focus
 * анимация на gsap. При reduced motion или отсутствии gsap ничего не делаем:
 * кнопка остаётся рабочей, а hover-состояние описано в CSS.
 *
 * Быстрый hover не должен оставлять кнопку «залипшей»: перед каждым переходом
 * отменяем незавершённые твины и сверяем состояние с фактическим `:hover` /
 * `:focus-visible`, чтобы пережить потерянные или лишние pointer-события.
 */
document.addEventListener('DOMContentLoaded', () => {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.mag-btn');
  if (!buttons.length) return;
  if (typeof gsap === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const PARTICLE_COUNT = 8;
  const PARTICLE_STEP = (Math.PI * 2) / PARTICLE_COUNT;

  const matches = (element: Element, selector: string): boolean => {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  };

  buttons.forEach((button) => {
    const bg = button.querySelector<HTMLElement>('.btn-bg');
    const ring = button.querySelector<HTMLElement>('.btn-ring');
    const text = button.querySelector<HTMLElement>('.btn-text');
    const particleBox = button.querySelector<HTMLElement>('.btn-particles');

    if (!bg || !ring || !text || !particleBox) return;

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
      const dot = document.createElement('span');
      dot.style.left = `${50 + Math.cos(index * PARTICLE_STEP) * 40}%`;
      dot.style.top = `${50 + Math.sin(index * PARTICLE_STEP) * 40}%`;
      particleBox.appendChild(dot);
    }

    const dots = particleBox.querySelectorAll<HTMLElement>('span');
    let isActive = false;

    const playHover = (): void => {
      gsap.to(button, { scale: 1.1, duration: 1, ease: 'elastic.out(1,0.4)', overwrite: true });
      gsap.to(bg, { opacity: 1, duration: 0.3, ease: 'power2.out', overwrite: true });
      gsap.to(text, { color: '#0a0a14', duration: 0.3, overwrite: true });
      gsap.to(ring, {
        opacity: 1,
        scale: 1.1,
        duration: 0.6,
        ease: 'power2.out',
        overwrite: true,
      });
      gsap.fromTo(
        dots,
        { scale: 0, opacity: 0 },
        {
          scale: 1,
          opacity: 0.7,
          duration: 0.5,
          ease: 'back.out(2)',
          stagger: 0.04,
          overwrite: true,
        }
      );
    };

    const resetHover = (): void => {
      gsap.to(button, {
        scale: 1,
        duration: 0.6,
        ease: 'elastic.out(1,0.35)',
        overwrite: true,
        onComplete: () => syncState(),
      });
      gsap.to(bg, { opacity: 0, duration: 0.25, ease: 'power2.in', overwrite: true });
      gsap.to(text, { color: '#e52f2f', duration: 0.25, overwrite: true });
      gsap.to(ring, { opacity: 0, scale: 0.95, duration: 0.3, overwrite: true });
      gsap.to(dots, { scale: 0, opacity: 0, duration: 0.2, stagger: 0.02, overwrite: true });
    };

    const setActive = (next: boolean): void => {
      if (next === isActive) return;
      isActive = next;
      gsap.killTweensOf([button, bg, ring, text, dots]);
      if (next) {
        playHover();
      } else {
        resetHover();
      }
    };

    const isActiveNow = (): boolean =>
      matches(button, ':hover') || matches(button, ':focus-visible');

    const syncState = (): void => setActive(isActiveNow());

    button.addEventListener('pointerenter', () => setActive(true));
    button.addEventListener('pointerleave', syncState);
    button.addEventListener('focus', syncState);
    button.addEventListener('blur', syncState);

    // Страховки от «потерянного» pointerleave: уход курсора из окна,
    // потеря фокуса окна и скрытие вкладки.
    document.addEventListener('pointerleave', () => setActive(false));
    window.addEventListener('blur', () => setActive(false));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) setActive(false);
    });
  });
});

export {};
