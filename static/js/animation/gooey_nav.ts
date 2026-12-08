/**
 * GooeyNav / lava-lamp навигация.
 *
 * Единственная "пилюля" (.gooey-nav-pill) лежит позади активной ссылки.
 * Пилюля следует за hover/focus, а при клике фиксируется на выбранной ссылке.
 * Перемещение — GSAP timeline: морфинг размеров + лёгкое растяжение в сторону
 * движения и упругий отскок. При prefers-reduced-motion всё происходит без
 * анимации.
 */
interface Window {
  gsap: any;
}

const SHELL_SELECTOR = '.premium-nav-shell';
const LINK_SELECTOR = '.premium-nav-link';
const PILL_CLASS = 'gooey-nav-pill';
const NAVIGATION_DELAY = 340;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

(() => {
  const initGooeyNav = () => {
    const shell = document.querySelector<HTMLElement>(SHELL_SELECTOR);
    const gsap = window.gsap;

    if (!shell || typeof gsap === 'undefined') return;
    if (shell.dataset.gooeyNav === 'true') return;

    const links = Array.from(shell.querySelectorAll<HTMLAnchorElement>(LINK_SELECTOR));
    if (!links.length) return;

    shell.dataset.gooeyNav = 'true';
    shell.classList.add('has-gooey-nav');

    const pill = document.createElement('li');
    pill.className = PILL_CLASS;
    pill.setAttribute('role', 'presentation');
    pill.setAttribute('aria-hidden', 'true');
    shell.prepend(pill);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hasHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    // GooeyNav работает только на десктопе; на мобильных — обычная навигация.
    const desktopQuery = window.matchMedia('(min-width: 992px)');

    let activeLink: HTMLAnchorElement | null =
      links.find((link) => link.classList.contains('is-active')) ?? null;
    let hoverLink: HTMLAnchorElement | null = null;
    let activeRect: Rect | null = null;
    let navigationTimer = 0;
    let resizeTimer = 0;
    let layoutFrame = 0;
    let pillVisible = false;
    let userInteracted = false;
    let enabled = desktopQuery.matches;

    // Позиция ссылки относительно padding-box оболочки — именно она является
    // containing block для абсолютно позиционированной пилюли.
    const measure = (link: HTMLElement | null): Rect | null => {
      if (!link || !link.isConnected) return null;

      const shellRect = shell.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      // During a fast scroll/collapse the browser may expose one intermediate
      // layout where either box is empty. Do not turn that transient state
      // into a bogus (0, 0) pill position.
      if (
        shellRect.width < 1 ||
        shellRect.height < 1 ||
        linkRect.width < 1 ||
        linkRect.height < 1
      ) {
        return null;
      }

      const x = linkRect.left - shellRect.left - shell.clientLeft;
      const y = linkRect.top - shellRect.top - shell.clientTop;
      const borderX = Math.max(0, shell.offsetWidth - shell.clientWidth);
      const borderY = Math.max(0, shell.offsetHeight - shell.clientHeight);
      const maxX = Math.max(0, shellRect.width - borderX - linkRect.width);
      const maxY = Math.max(0, shellRect.height - borderY - linkRect.height);

      return {
        x: Math.min(Math.max(0, x), maxX),
        y: Math.min(Math.max(0, y), maxY),
        width: linkRect.width,
        height: linkRect.height,
      };
    };

    const show = (rect: Rect) => {
      // A previous transient measurement can have scheduled a fade-out. It
      // must not be allowed to finish after the pill has been placed again.
      gsap.killTweensOf(pill);
      pillVisible = true;
      gsap.set(pill, { ...rect, scaleX: 1, scaleY: 1, opacity: 1 });
    };

    const hide = () => {
      pillVisible = false;
      activeRect = null;
      gsap.killTweensOf(pill);
      gsap.to(pill, { opacity: 0, duration: reducedMotion.matches ? 0 : 0.18 });
    };

    const glide = (rect: Rect) => {
      const currentX =
        typeof gsap.getProperty === 'function'
          ? Number(gsap.getProperty(pill, 'x')) || 0
          : (activeRect?.x ?? 0);
      const direction = rect.x >= currentX ? 1 : -1;
      const distance = Math.abs(rect.x - currentX);
      // Растяжение намеренно небольшое: пилюля не должна вылезать за ссылку.
      const stretch = 1.04 + (Math.min(distance, 240) / 240) * 0.07;

      gsap.killTweensOf(pill);

      const timeline = gsap.timeline();
      timeline.set(pill, { transformOrigin: direction > 0 ? 'left center' : 'right center' }, 0);
      timeline.to(
        pill,
        {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          opacity: 1,
          duration: 0.38,
          ease: 'power3.out',
        },
        0
      );
      timeline.to(pill, { scaleX: stretch, duration: 0.14, ease: 'power2.out' }, 0);
      timeline.to(pill, { scaleX: 1, duration: 0.5, ease: 'elastic.out(1, 0.5)' }, 0.14);
      timeline.to(pill, { scaleY: 0.92, duration: 0.12, ease: 'power2.out' }, 0);
      timeline.to(pill, { scaleY: 1, duration: 0.42, ease: 'elastic.out(1, 0.55)' }, 0.12);

      pillVisible = true;
    };

    const moveTo = (link: HTMLAnchorElement | null, animate = true) => {
      if (!enabled) return;
      const rect = measure(link);
      if (!rect) {
        hide();
        return;
      }

      activeRect = rect;
      if (!animate || !pillVisible || reducedMotion.matches) {
        show(rect);
        return;
      }
      glide(rect);
    };

    const moveToDefault = (animate = true) => {
      if (hoverLink) {
        moveTo(hoverLink, animate);
      } else if (activeLink) {
        moveTo(activeLink, animate);
      } else {
        hide();
      }
    };

    const moveToInitial = () => {
      if (userInteracted) return;
      moveToDefault(false);
    };

    const setActive = (link: HTMLAnchorElement) => {
      links.forEach((item) => item.classList.toggle('is-active', item === link));
      activeLink = link;
    };

    const navigate = (url: URL) => {
      window.clearTimeout(navigationTimer);
      navigationTimer = window.setTimeout(
        () => window.location.assign(url.href),
        reducedMotion.matches ? 0 : NAVIGATION_DELAY
      );
    };

    const handleLinkClick = (event: MouseEvent, link: HTMLAnchorElement) => {
      if (!enabled) return;
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      if (link.target && link.target !== '_self') return;
      if (link.hasAttribute('download')) return;

      let url: URL;
      try {
        url = new URL(link.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;

      event.preventDefault();
      window.clearTimeout(navigationTimer);

      const target = measure(link);
      const alreadyPlaced =
        target !== null &&
        activeRect !== null &&
        Math.abs(target.x - activeRect.x) < 2 &&
        Math.abs(target.width - activeRect.width) < 2;

      setActive(link);
      hoverLink = null;
      moveTo(link);

      // Если пилюля уже стоит на месте (обычный mouse-hover перед кликом),
      // не задерживаем переход. Иначе даём анимации доиграть.
      if (reducedMotion.matches || (hasHover.matches && alreadyPlaced)) {
        window.location.assign(url.href);
        return;
      }
      navigate(url);
    };

    shell.addEventListener('pointerover', (event) => {
      if (!enabled) return;
      const target = event.target as Element | null;
      const link = target?.closest<HTMLAnchorElement>(LINK_SELECTOR);
      if (!link || !shell.contains(link) || link === hoverLink) return;
      userInteracted = true;
      hoverLink = link;
      moveTo(link);
    });

    shell.addEventListener('pointerleave', () => {
      if (!enabled) return;
      hoverLink = null;
      moveToDefault();
    });

    shell.addEventListener('focusin', (event) => {
      if (!enabled) return;
      const target = event.target as Element | null;
      const link = target?.closest<HTMLAnchorElement>(LINK_SELECTOR);
      if (!link || !shell.contains(link)) return;
      userInteracted = true;
      hoverLink = link;
      moveTo(link);
    });

    shell.addEventListener('focusout', (event) => {
      if (!enabled) return;
      const next = event.relatedTarget as Element | null;
      if (next && shell.contains(next)) return;
      hoverLink = null;
      moveToDefault();
    });

    shell.addEventListener('click', (event) => {
      if (!enabled) return;
      const target = event.target as Element | null;
      const link = target?.closest<HTMLAnchorElement>(LINK_SELECTOR);
      if (!link || !shell.contains(link)) return;
      userInteracted = true;
      handleLinkClick(event as MouseEvent, link);
    });

    // После раскрытия мобильного меню раскладка появляется — выравниваем пилюлю.
    const navbarNav = document.getElementById('navbarNav');
    navbarNav?.addEventListener('shown.bs.collapse', () => {
      if (enabled) moveToDefault(false);
    });

    const handleResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (enabled) moveToDefault(false);
      }, 120);
    };

    const scheduleLayoutSync = () => {
      if (!enabled || layoutFrame) return;
      const requestFrame =
        window.requestAnimationFrame ??
        ((callback: FrameRequestCallback) => window.setTimeout(callback, 0));
      layoutFrame = requestFrame(() => {
        layoutFrame = 0;
        if (enabled) moveToDefault(false);
      });
    };

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('scroll', scheduleLayoutSync, { passive: true, capture: true });

    // Следим за реальными размерами оболочки (адаптивность, скрытие меню).
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => {
        if (enabled) moveToDefault(false);
      });
      observer.observe(shell);
    }

    // Переключение gooey-режима при переходе через брейкпоинт 992px.
    const applyMode = () => {
      enabled = desktopQuery.matches;
      shell.classList.toggle('has-gooey-nav', enabled);

      if (!enabled) {
        window.clearTimeout(navigationTimer);
        window.clearTimeout(resizeTimer);
        hoverLink = null;
        hide();
        return;
      }

      userInteracted = false;
      moveToDefault(false);
    };

    if (typeof desktopQuery.addEventListener === 'function') {
      desktopQuery.addEventListener('change', applyMode);
    }

    // Стартовое положение и коррекция после загрузки веб-шрифтов.
    applyMode();
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      document.fonts.ready.then(moveToInitial).catch(() => undefined);
    }
    window.addEventListener('load', moveToInitial, { once: true });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGooeyNav, { once: true });
  } else {
    initGooeyNav();
  }
})();

export {};
