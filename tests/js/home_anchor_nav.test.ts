/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

const MARKUP = `
  <nav class="ruby-breadcrumb home-mobile-nav">
    <ol class="breadcrumb home-chips">
      <li class="breadcrumb-item"><a href="#trending-heading">Артисты</a></li>
      <li class="breadcrumb-item"><a href="#year2026-chart">Чарт</a></li>
      <li class="breadcrumb-item"><a href="#public-playlists-heading">Плейлисты</a></li>
    </ol>
  </nav>
  <h2 id="trending-heading">Топ Артисты</h2>
  <h2 id="year2026-chart">Глобальный чарт</h2>
  <h2 id="public-playlists-heading">Публичные плейлисты</h2>
`;

const LINK_LEFT: Record<string, number> = {
  '#trending-heading': 10,
  '#year2026-chart': 110,
  '#public-playlists-heading': 210,
};

let targetTops: Record<string, number>;
let rafQueue: FrameRequestCallback[];

const stubLayout = () => {
  const chips = document.querySelector('.home-chips') as HTMLElement;
  chips.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 310, height: 50, right: 310, bottom: 50 }) as DOMRect;

  document.querySelectorAll<HTMLAnchorElement>('.home-chips a').forEach((link) => {
    link.getBoundingClientRect = () =>
      ({
        left: LINK_LEFT[link.hash],
        top: 12,
        width: 90,
        height: 36,
        right: LINK_LEFT[link.hash] + 90,
        bottom: 48,
      }) as DOMRect;
  });

  document.querySelectorAll<HTMLElement>('h2[id]').forEach((heading) => {
    heading.getBoundingClientRect = () =>
      ({
        left: 0,
        top: targetTops[`#${heading.id}`] ?? 0,
        width: 300,
        height: 40,
        right: 300,
        bottom: (targetTops[`#${heading.id}`] ?? 0) + 40,
      }) as DOMRect;
  });
};

const flushRaf = () => {
  const callbacks = rafQueue.splice(0);
  callbacks.forEach((callback) => callback(0));
};

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = MARKUP;
  targetTops = {
    '#trending-heading': 200,
    '#year2026-chart': 900,
    '#public-playlists-heading': 1600,
  };
  rafQueue = [];
  window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
    rafQueue.push(callback);
    return rafQueue.length;
  });
  window.cancelAnimationFrame = vi.fn();
  window.scrollTo = vi.fn();
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
  window.history.replaceState(null, '', '/');
  stubLayout();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('home_anchor_nav — активный чип и индикатор', () => {
  it('по умолчанию активирует первый чип и ставит индикатор на него', async () => {
    await import('../../static/js/features/home_anchor_nav.ts');
    const chips = document.querySelector('.home-chips') as HTMLElement;
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.home-chips a'));

    expect(links[0].classList.contains('is-active')).toBe(true);
    expect(links[0].getAttribute('aria-current')).toBe('true');
    expect(links[1].classList.contains('is-active')).toBe(false);
    expect(chips.classList.contains('is-indicator-ready')).toBe(true);
    expect(chips.style.getPropertyValue('--chip-x')).toBe('10px');
    expect(chips.style.getPropertyValue('--chip-w')).toBe('90px');
    // Индикатор не должен ломать :first-child у первого пункта (иконка домика).
    expect(chips.firstElementChild?.matches('.breadcrumb-item')).toBe(true);
  });

  it('по клику переключает активный чип, hash и индикатор', async () => {
    await import('../../static/js/features/home_anchor_nav.ts');
    const chips = document.querySelector('.home-chips') as HTMLElement;
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.home-chips a'));

    links[2].click();

    expect(links[2].classList.contains('is-active')).toBe(true);
    expect(links[2].getAttribute('aria-current')).toBe('true');
    expect(links[0].classList.contains('is-active')).toBe(false);
    expect(links[0].hasAttribute('aria-current')).toBe(false);
    expect(window.location.hash).toBe('#public-playlists-heading');
    expect(window.scrollTo).toHaveBeenCalled();
    expect(chips.style.getPropertyValue('--chip-x')).toBe('210px');
  });

  it('переключает активный чип при прокрутке (scroll spy)', async () => {
    await import('../../static/js/features/home_anchor_nav.ts');
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.home-chips a'));

    targetTops['#trending-heading'] = -400;
    targetTops['#year2026-chart'] = 40;
    window.dispatchEvent(new Event('scroll'));
    flushRaf();

    expect(links[1].classList.contains('is-active')).toBe(true);
    expect(links[0].classList.contains('is-active')).toBe(false);

    targetTops['#public-playlists-heading'] = 60;
    window.dispatchEvent(new Event('scroll'));
    flushRaf();

    expect(links[2].classList.contains('is-active')).toBe(true);
    expect(links[1].classList.contains('is-active')).toBe(false);
  });

  it('активирует чип по hash при загрузке', async () => {
    window.history.replaceState(null, '', '#year2026-chart');
    targetTops['#trending-heading'] = -800;
    targetTops['#year2026-chart'] = 50;
    await import('../../static/js/features/home_anchor_nav.ts');
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.home-chips a'));

    expect(links[1].classList.contains('is-active')).toBe(true);
    expect(links[0].classList.contains('is-active')).toBe(false);
  });
});
