/**
 * Магнитные CTA-кнопки (`.mag-btn`): сохранение профиля, вход, регистрация.
 *
 * Стили кнопки — static/css/pages/profile.css; здесь только hover/focus
 * анимация на gsap. При reduced motion или отсутствии gsap ничего не делаем:
 * кнопка остаётся рабочей, а hover-состояние описано в CSS.
 */
document.addEventListener('DOMContentLoaded', () => {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.mag-btn');
  if (!buttons.length) return;
  if (typeof gsap === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const PARTICLE_COUNT = 8;
  const PARTICLE_STEP = (Math.PI * 2) / PARTICLE_COUNT;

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

    const playHover = (): void => {
      gsap.to(button, { scale: 1.1, duration: 1, ease: 'elastic.out(1,0.4)' });
      gsap.to(bg, { opacity: 1, duration: 0.3, ease: 'power2.out' });
      gsap.to(text, { color: '#0a0a14', duration: 0.3 });
      gsap.to(ring, { opacity: 1, scale: 1.1, duration: 0.6, ease: 'power2.out' });
      gsap.fromTo(
        dots,
        { scale: 0, opacity: 0 },
        { scale: 1, opacity: 0.7, duration: 0.5, ease: 'back.out(2)', stagger: 0.04 }
      );
    };

    const resetHover = (): void => {
      gsap.to(button, { scale: 1, duration: 0.6, ease: 'elastic.out(1,0.35)' });
      gsap.to(bg, { opacity: 0, duration: 0.25, ease: 'power2.in' });
      gsap.to(text, { color: '#e52f2f', duration: 0.25 });
      gsap.to(ring, { opacity: 0, scale: 0.95, duration: 0.3 });
      gsap.to(dots, { scale: 0, opacity: 0, duration: 0.2, stagger: 0.02 });
    };

    button.addEventListener('mouseenter', playHover);
    button.addEventListener('mouseleave', resetHover);
    button.addEventListener('focus', playHover);
    button.addEventListener('blur', resetHover);
  });
});
