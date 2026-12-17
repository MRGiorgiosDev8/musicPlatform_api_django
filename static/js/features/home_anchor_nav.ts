/**
 * Мобильная якорная навигация главной страницы (.home-mobile-nav .home-chips).
 *
 * Отслеживает текущую секцию при скролле, переключает активный чип
 * (класс is-active + aria-current) и двигает CSS-индикатор-пилюлю через
 * CSS-переменные --chip-x/--chip-y/--chip-w/--chip-h. Сама анимация переезда
 * описана в static/css/pages/home-mobile.css.
 */
(() => {
  const NAV_SELECTOR = '.home-mobile-nav';
  const CHIPS_SELECTOR = '.breadcrumb.home-chips';
  const LINK_SELECTOR = 'a[href^="#"]';
  const INDICATOR_CLASS = 'home-chips-indicator';
  const ACTIVE_CLASS = 'is-active';
  const READY_CLASS = 'is-indicator-ready';
  const INSTANT_CLASS = 'is-indicator-instant';
  const DEFAULT_SCROLL_OFFSET = 148;
  const SCROLL_LOCK_MS = 900;

  const initHomeAnchorNav = () => {
    const nav = document.querySelector<HTMLElement>(NAV_SELECTOR);
    const chips = nav?.querySelector<HTMLElement>(CHIPS_SELECTOR);
    if (!nav || !chips) return;

    const links = Array.from(chips.querySelectorAll<HTMLAnchorElement>(LINK_SELECTOR));
    if (!links.length) return;

    const items = links
      .map((link) => {
        let target: HTMLElement | null = null;
        try {
          target = document.querySelector<HTMLElement>(link.hash);
        } catch {
          target = null;
        }
        return { link, target };
      })
      .filter((item): item is { link: HTMLAnchorElement; target: HTMLElement } =>
        Boolean(item.target)
      );

    if (!items.length) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let indicator = chips.querySelector<HTMLElement>(`.${INDICATOR_CLASS}`);
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = INDICATOR_CLASS;
      indicator.setAttribute('aria-hidden', 'true');
      // Добавляем индикатор в конец, чтобы не нарушать :first-child у первого
      // .breadcrumb-item (на нём держится иконка домика на десктопе).
      chips.append(indicator);
    }

    let activeLink: HTMLAnchorElement | null = null;
    let hasPlacedIndicator = false;
    let scrollLockedLink: HTMLAnchorElement | null = null;
    let scrollLockTimer = 0;
    let scrollFrame = 0;

    const getScrollOffset = (target: HTMLElement): number => {
      const raw = window.getComputedStyle(target).scrollMarginTop;
      const parsed = Number.parseFloat(raw);
      return Number.isFinite(parsed) ? parsed : DEFAULT_SCROLL_OFFSET;
    };

    const placeIndicator = (link: HTMLAnchorElement | null, animate: boolean) => {
      if (!link) return;
      const chipsRect = chips.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      if (chipsRect.width < 1 || linkRect.width < 1 || linkRect.height < 1) return;

      const x = linkRect.left - chipsRect.left - chips.clientLeft;
      const y = linkRect.top - chipsRect.top - chips.clientTop;

      const animateNow = animate && hasPlacedIndicator && !reduceMotion.matches;
      chips.classList.toggle(INSTANT_CLASS, !animateNow);
      chips.style.setProperty('--chip-x', `${x}px`);
      chips.style.setProperty('--chip-y', `${y}px`);
      chips.style.setProperty('--chip-w', `${linkRect.width}px`);
      chips.style.setProperty('--chip-h', `${linkRect.height}px`);

      if (!animateNow) {
        // Принудительно фиксируем финальную позицию до включения transition.
        void indicator?.offsetWidth;
      }
      chips.classList.remove(INSTANT_CLASS);
      chips.classList.add(READY_CLASS);
      hasPlacedIndicator = true;
    };

    const setActiveLink = (link: HTMLAnchorElement | null, animate: boolean) => {
      if (!link) return;
      const changed = activeLink !== link;
      activeLink = link;
      items.forEach((item) => {
        const isActive = item.link === link;
        item.link.classList.toggle(ACTIVE_CLASS, isActive);
        if (isActive) item.link.setAttribute('aria-current', 'true');
        else item.link.removeAttribute('aria-current');
      });
      if (changed || !hasPlacedIndicator) {
        placeIndicator(link, animate);
      }
    };

    const findLinkByHash = (hash: string): HTMLAnchorElement | null => {
      if (!hash) return null;
      const item = items.find((entry) => entry.link.hash === hash);
      return item?.link ?? null;
    };

    const syncActiveByScroll = () => {
      if (scrollLockedLink) return;

      const scrollY = window.scrollY || window.pageYOffset;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const docHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body?.scrollHeight ?? 0
      );

      if (docHeight > viewportHeight && viewportHeight + scrollY >= docHeight - 2) {
        setActiveLink(items[items.length - 1].link, true);
        return;
      }

      let current: { link: HTMLAnchorElement; target: HTMLElement } | null = null;
      items.forEach((item) => {
        const offset = getScrollOffset(item.target);
        if (item.target.getBoundingClientRect().top <= offset + 4) {
          current = item;
        }
      });

      const next = (current ?? items[0]) as { link: HTMLAnchorElement; target: HTMLElement };
      setActiveLink(next.link, true);
    };

    const scheduleScrollSync = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        syncActiveByScroll();
      });
    };

    const unlockScroll = () => {
      scrollLockedLink = null;
      if (scrollLockTimer) {
        window.clearTimeout(scrollLockTimer);
        scrollLockTimer = 0;
      }
    };

    items.forEach(({ link, target }) => {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        const top = Math.max(
          0,
          target.getBoundingClientRect().top +
            (window.scrollY || window.pageYOffset) -
            getScrollOffset(target)
        );
        window.scrollTo({
          top,
          behavior: reduceMotion.matches ? 'auto' : 'smooth',
        });
        if (window.location.hash !== link.hash) {
          window.history.replaceState(null, '', link.hash);
        }

        unlockScroll();
        scrollLockedLink = link;
        scrollLockTimer = window.setTimeout(unlockScroll, SCROLL_LOCK_MS);
        setActiveLink(link, true);
      });
    });

    window.addEventListener('scroll', scheduleScrollSync, { passive: true });
    window.addEventListener('scrollend', () => {
      if (!scrollLockedLink) return;
      unlockScroll();
      scheduleScrollSync();
    });
    window.addEventListener('resize', () => {
      if (activeLink) placeIndicator(activeLink, false);
    });
    window.addEventListener('hashchange', () => {
      const link = findLinkByHash(window.location.hash);
      if (link) setActiveLink(link, true);
    });

    const reposition = () => {
      if (activeLink) placeIndicator(activeLink, false);
    };
    if (typeof window.ResizeObserver !== 'undefined') {
      const resizeObserver = new window.ResizeObserver(reposition);
      resizeObserver.observe(chips);
      items.forEach(({ link }) => resizeObserver.observe(link));
    }
    if (document.fonts?.ready) {
      document.fonts.ready.then(reposition).catch(() => undefined);
    }

    const initialLink = findLinkByHash(window.location.hash) ?? items[0].link;
    setActiveLink(initialLink, false);
    syncActiveByScroll();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHomeAnchorNav, { once: true });
  } else {
    initHomeAnchorNav();
  }
})();

export {};
