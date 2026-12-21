document.addEventListener('DOMContentLoaded', () => {
  const hero = document.getElementById('playlist-card');
  const root = document.getElementById('playlists-root');
  const filterPanel = document.querySelector<HTMLElement>(
    '#playlist-filter-panel, #search-filter-panel'
  );
  const mobileFilterTrigger = document.querySelector<HTMLElement>(
    '.playlist-filter-mobile-trigger'
  );

  const showWithoutAnimation = (): void => {
    if (hero) {
      hero.style.opacity = '1';
      hero.style.transform = 'none';
    }
    if (filterPanel) {
      filterPanel.style.opacity = '1';
      filterPanel.style.transform = 'none';
    }
    if (mobileFilterTrigger) {
      mobileFilterTrigger.style.opacity = '1';
      mobileFilterTrigger.style.transform = 'none';
    }
    if (root) {
      root.querySelectorAll<HTMLElement>('.track-item-playlist').forEach((item) => {
        item.style.opacity = '1';
        item.style.transform = 'none';
      });
    }
  };

  const animateHero = (): void => {
    if (!hero) return;
    if (typeof gsap === 'undefined') {
      hero.style.opacity = '1';
      hero.style.transform = 'none';
      return;
    }

    gsap.killTweensOf(hero);
    gsap.fromTo(
      hero,
      { autoAlpha: 0, scale: 0.8, transformOrigin: 'center center' },
      { autoAlpha: 1, scale: 1, duration: 0.48, ease: 'power2.out', overwrite: 'auto' }
    );
  };

  animateHero();

  if (typeof gsap === 'undefined') {
    showWithoutAnimation();
    return;
  }

  const getVisibleUnanimatedItems = (): HTMLElement[] => {
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>('.track-item-playlist')).filter(
      (item) => item.style.display !== 'none' && !item.dataset.staggerAnimated
    );
  };

  const animateVisibleItems = (): void => {
    const items = getVisibleUnanimatedItems();
    if (!items.length) return;

    items.forEach((item) => {
      item.dataset.staggerAnimated = '1';
    });

    gsap.fromTo(
      items,
      { autoAlpha: 0, y: 24 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.55,
        ease: 'power2.out',
        stagger: 0.12,
      }
    );
  };

  const animateFilterPanel = (): void => {
    if (!filterPanel) return;
    if (getComputedStyle(filterPanel).display === 'none') {
      filterPanel.style.opacity = '1';
      filterPanel.style.transform = 'none';
      return;
    }

    gsap.fromTo(
      filterPanel,
      { autoAlpha: 0, x: -18 },
      { autoAlpha: 1, x: 0, duration: 0.5, ease: 'power2.out' }
    );
  };

  const animateMobileFilterTrigger = (): void => {
    if (!mobileFilterTrigger) return;
    if (getComputedStyle(mobileFilterTrigger).display === 'none') {
      mobileFilterTrigger.style.opacity = '1';
      mobileFilterTrigger.style.transform = 'none';
      return;
    }

    gsap.fromTo(
      mobileFilterTrigger,
      { autoAlpha: 0, scale: 0, transformOrigin: 'center center' },
      { autoAlpha: 1, scale: 1, duration: 0.45, ease: 'power2.out' }
    );
  };

  const runInitialAnimations = (): void => {
    requestAnimationFrame(() => {
      animateMobileFilterTrigger();
      animateFilterPanel();
      animateVisibleItems();
    });
  };

  if (!root || typeof window.IntersectionObserver === 'undefined') {
    runInitialAnimations();
  } else {
    const observer = new window.IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          runInitialAnimations();
          observer.unobserve(entry.target);
        });
      },
      { root: null, rootMargin: '100px 0px', threshold: 0.05 }
    );
    observer.observe(root);
  }

  if (root) {
    root.addEventListener('click', (event) => {
      const loadMoreButton = (event.target as Element).closest('.btn-show-more');
      if (!loadMoreButton) return;
      requestAnimationFrame(animateVisibleItems);
    });
  }
});
