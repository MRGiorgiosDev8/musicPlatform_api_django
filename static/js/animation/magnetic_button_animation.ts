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
  const LONG_PRESS_DELAY = 400;
  const LONG_PRESS_MOVE_TOLERANCE = 10;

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
    const resetTextColor =
      button.closest('.auth-widget, .signup-widget') || button.matches('[data-profile-save]')
        ? '#fff'
        : '#e52f2f';
    let isActive = false;
    let longPressTimer: number | null = null;
    let touchPressing = false;
    let touchPointerId: number | null = null;
    let touchStartX = 0;
    let touchStartY = 0;

    const playHover = (): void => {
      gsap.to(button, { scale: 1.1, duration: 1, ease: 'elastic.out(1,0.4)', overwrite: true });
      gsap.to(bg, { opacity: 1, duration: 0.3, ease: 'power2.out', overwrite: true });
      gsap.to(text, { color: '#fff', duration: 0.3, overwrite: true });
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

    const resetHover = (syncAfter = true): void => {
      gsap.to(button, {
        scale: 1,
        duration: 0.6,
        ease: 'elastic.out(1,0.35)',
        overwrite: true,
        onComplete: syncAfter ? () => syncState() : undefined,
      });
      gsap.to(bg, { opacity: 0, duration: 0.25, ease: 'power2.in', overwrite: true });
      gsap.to(text, { color: resetTextColor, duration: 0.25, overwrite: true });
      gsap.to(ring, { opacity: 0, scale: 0.95, duration: 0.3, overwrite: true });
      gsap.to(dots, { scale: 0, opacity: 0, duration: 0.2, stagger: 0.02, overwrite: true });
    };

    const setActive = (next: boolean, syncAfterReset = true): void => {
      if (next === isActive) return;
      isActive = next;
      gsap.killTweensOf([button, bg, ring, text, dots]);
      if (next) {
        playHover();
      } else {
        resetHover(syncAfterReset);
      }
    };

    const isActiveNow = (): boolean =>
      matches(button, ':hover') || matches(button, ':focus-visible');

    const syncState = (): void => setActive(isActiveNow());

    const clearLongPressTimer = (): void => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const cancelTouchPress = (): void => {
      clearLongPressTimer();
      touchPressing = false;
      touchPointerId = null;
    };

    const endTouchPress = (): void => {
      if (!touchPressing) return;
      cancelTouchPress();
      // На тач-устройствах :hover может «залипнуть» после отпускания,
      // поэтому не синхронизируем состояние с CSS после сброса.
      setActive(false, false);
    };

    button.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      setActive(true);
    });
    button.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch') return;
      syncState();
    });
    button.addEventListener('focus', syncState);
    button.addEventListener('blur', syncState);

    button.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch' || touchPressing) return;
      touchPressing = true;
      touchPointerId = event.pointerId;
      touchStartX = event.clientX;
      touchStartY = event.clientY;
      clearLongPressTimer();
      longPressTimer = window.setTimeout(() => {
        longPressTimer = null;
        if (touchPressing) setActive(true);
      }, LONG_PRESS_DELAY);
    });

    button.addEventListener('pointermove', (event) => {
      if (!touchPressing || event.pointerId !== touchPointerId) return;
      const deltaX = event.clientX - touchStartX;
      const deltaY = event.clientY - touchStartY;
      if (Math.hypot(deltaX, deltaY) > LONG_PRESS_MOVE_TOLERANCE) {
        if (longPressTimer !== null) cancelTouchPress();
      }
    });

    button.addEventListener('pointerup', (event) => {
      if (event.pointerType === 'touch' && event.pointerId === touchPointerId) {
        endTouchPress();
      }
    });
    button.addEventListener('pointercancel', (event) => {
      if (event.pointerId === touchPointerId) endTouchPress();
    });

    window.addEventListener('pointerup', (event) => {
      if (event.pointerType === 'touch' && event.pointerId === touchPointerId) {
        endTouchPress();
      }
    });
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === touchPointerId) endTouchPress();
    });

    button.addEventListener('contextmenu', (event) => {
      if (touchPressing || isActive) event.preventDefault();
    });

    // Страховки от «потерянного» pointerleave: уход курсора из окна,
    // потеря фокуса окна и скрытие вкладки.
    document.addEventListener('pointerleave', () => {
      cancelTouchPress();
      setActive(false);
    });
    window.addEventListener('blur', () => {
      cancelTouchPress();
      setActive(false);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelTouchPress();
        setActive(false);
      }
    });
  });
});

export {};
