/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

const MARKUP = `
  <ul class="navbar-nav premium-nav-shell">
    <li class="nav-item"><a class="nav-link premium-nav-link" href="/reviews/">Рецензии</a></li>
    <li class="nav-item"><a class="nav-link premium-nav-link is-active" href="/docs/">Документация</a></li>
    <li class="nav-item"><a class="nav-link premium-nav-link" href="/profile/">Профиль</a></li>
  </ul>
`;

const LINK_RECTS: Record<string, { left: number; width: number }> = {
  '/reviews/': { left: 0, width: 100 },
  '/docs/': { left: 100, width: 120 },
  '/profile/': { left: 220, width: 90 },
};

const createGsapMock = () => {
  const timeline = {
    set: vi.fn(),
    to: vi.fn(),
  };
  timeline.set.mockReturnValue(timeline);
  timeline.to.mockReturnValue(timeline);

  return {
    timeline: vi.fn(() => timeline),
    set: vi.fn(),
    to: vi.fn(),
    killTweensOf: vi.fn(),
    getProperty: vi.fn(() => 100),
    __timeline: timeline,
  };
};

const stubLayout = () => {
  const shell = document.querySelector('.premium-nav-shell') as HTMLElement;
  shell.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 60 }) as DOMRect;
  shell.querySelectorAll<HTMLAnchorElement>('.premium-nav-link').forEach((link) => {
    const key = new URL(link.href).pathname;
    const rect = LINK_RECTS[key] ?? { left: 0, width: 80 };
    link.getBoundingClientRect = () =>
      ({ left: rect.left, top: 10, width: rect.width, height: 40 }) as DOMRect;
  });
};

const mockMatchMedia = (matches: boolean, desktop = true) => {
  const media = {
    matches,
    addEventListener: vi.fn(),
  };
  (window as any).matchMedia = vi.fn((query: string) => ({
    ...media,
    matches: query.includes('min-width: 992px') ? desktop : matches,
  }));
  return media;
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  document.body.innerHTML = '';
  (window as any).gsap = undefined;
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  (window as any).gsap = undefined;
  document.body.innerHTML = '';
});

describe('gooey_nav — lava-lamp пилюля навигации', () => {
  it('без gsap не создаёт пилюлю', async () => {
    document.body.innerHTML = MARKUP;
    await import('../../static/js/animation/gooey_nav.ts');
    expect(document.querySelector('.gooey-nav-pill')).toBeNull();
  });

  it('создаёт пилюлю и ставит её на активную ссылку', async () => {
    document.body.innerHTML = MARKUP;
    stubLayout();
    mockMatchMedia(false);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const shell = document.querySelector('.premium-nav-shell') as HTMLElement;
    const pill = shell.querySelector('.gooey-nav-pill') as HTMLElement;
    expect(pill).not.toBeNull();
    expect(shell.classList.contains('has-gooey-nav')).toBe(true);
    expect(pill.getAttribute('aria-hidden')).toBe('true');

    const placed = gsapMock.set.mock.calls.find((call) => call[0] === pill);
    expect(placed?.[1]).toMatchObject({ x: 100, y: 10, width: 120, height: 40, opacity: 1 });
  });

  it('по клику переносит is-active и запускает растягивающуюся анимацию', async () => {
    document.body.innerHTML = MARKUP;
    stubLayout();
    mockMatchMedia(false);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.premium-nav-link'));
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    links[2].dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(links[2].classList.contains('is-active')).toBe(true);
    expect(links[1].classList.contains('is-active')).toBe(false);
    expect(gsapMock.killTweensOf).toHaveBeenCalled();
    expect(gsapMock.timeline).toHaveBeenCalled();
    expect(
      gsapMock.__timeline.to.mock.calls.some((call) => typeof (call[1] as any).scaleX === 'number')
    ).toBe(true);
  });

  it('prefers-reduced-motion: без timeline, только мгновенное перемещение', async () => {
    document.body.innerHTML = MARKUP;
    stubLayout();
    mockMatchMedia(true);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.premium-nav-link'));
    const beforeCount = gsapMock.set.mock.calls.length;
    links[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));

    expect(gsapMock.timeline).not.toHaveBeenCalled();
    expect(gsapMock.set.mock.calls.length).toBeGreaterThan(beforeCount);
  });

  it('на hover пилюля перетекает к ссылке, а после ухода — назад к активной', async () => {
    document.body.innerHTML = MARKUP;
    stubLayout();
    mockMatchMedia(false);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const shell = document.querySelector('.premium-nav-shell') as HTMLElement;
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.premium-nav-link'));

    links[2].dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(gsapMock.timeline).toHaveBeenCalledTimes(1);
    expect(gsapMock.__timeline.to.mock.calls.some((call) => (call[1] as any).x === 220)).toBe(true);

    shell.dispatchEvent(new Event('pointerleave'));
    expect(gsapMock.timeline).toHaveBeenCalledTimes(2);
    expect(gsapMock.__timeline.to.mock.calls.some((call) => (call[1] as any).x === 100)).toBe(true);
  });

  it('без активной ссылки пилюля скрыта, пока нет hover', async () => {
    document.body.innerHTML = MARKUP.replace(' is-active', '');
    stubLayout();
    mockMatchMedia(false);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const shell = document.querySelector('.premium-nav-shell') as HTMLElement;
    const pill = shell.querySelector('.gooey-nav-pill') as HTMLElement;
    expect(gsapMock.set.mock.calls.some((call) => call[0] === pill)).toBe(false);
    expect(gsapMock.to.mock.calls.some((call) => call[0] === pill && call[1].opacity === 0)).toBe(
      true
    );
  });

  it('после transient layout во время scroll устаревший fade-out не скрывает пилюлю', async () => {
    document.body.innerHTML = MARKUP;
    stubLayout();
    mockMatchMedia(false);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const shell = document.querySelector('.premium-nav-shell') as HTMLElement;
    const pill = shell.querySelector('.gooey-nav-pill') as HTMLElement;
    const originalShellRect = shell.getBoundingClientRect;

    shell.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 }) as DOMRect;
    shell.dispatchEvent(new Event('pointerleave'));

    shell.getBoundingClientRect = originalShellRect;
    window.dispatchEvent(new Event('scroll'));
    vi.runOnlyPendingTimers();

    const lastSet = [...gsapMock.set.mock.calls].reverse().find((call) => call[0] === pill);
    expect(lastSet?.[1]).toMatchObject({ x: 100, y: 10, width: 120, height: 40, opacity: 1 });
    expect(gsapMock.killTweensOf.mock.calls.length).toBeGreaterThan(1);
  });

  it('на мобильных GooeyNav отключён: пилюля скрыта, клик не перехватывается', async () => {
    document.body.innerHTML = MARKUP;
    stubLayout();
    mockMatchMedia(false, false);
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;

    await import('../../static/js/animation/gooey_nav.ts');

    const shell = document.querySelector('.premium-nav-shell') as HTMLElement;
    const pill = shell.querySelector('.gooey-nav-pill') as HTMLElement;
    expect(shell.classList.contains('has-gooey-nav')).toBe(false);
    expect(gsapMock.set.mock.calls.some((call) => call[0] === pill)).toBe(false);
    expect(gsapMock.to.mock.calls.some((call) => call[0] === pill && call[1].opacity === 0)).toBe(
      true
    );

    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.premium-nav-link'));
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    links[2].dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(gsapMock.timeline).not.toHaveBeenCalled();
  });
});
