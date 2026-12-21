/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../static/js/animation/search_button_shimmer_animation.ts';

const createGsapMock = () => ({
  fromTo: vi.fn(),
  killTweensOf: vi.fn(),
});

const setup = (markup: string) => {
  const gsapMock = createGsapMock();
  (window as any).gsap = gsapMock;
  window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
  document.body.innerHTML = markup;
  return gsapMock;
};

const hover = (target: Element, relatedTarget?: Element) => {
  target.dispatchEvent(
    new MouseEvent('mouseover', { bubbles: true, cancelable: true, relatedTarget })
  );
};

beforeEach(() => {
  delete (window as any).gsap;
  document.body.innerHTML = '';
});

afterEach(() => {
  delete (window as any).gsap;
  document.body.innerHTML = '';
});

describe('search_button_shimmer_animation', () => {
  it('добавляет shimmer-блик кнопке поиска в navbar', () => {
    const gsapMock = setup(`
      <form class="form-search">
        <button type="submit" class="btn custom-button">Поиск</button>
      </form>
    `);
    const button = document.querySelector<HTMLButtonElement>('.custom-button')!;

    hover(button);

    const overlay = button.querySelector<HTMLElement>('.btn-shimmer-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.getAttribute('aria-hidden')).toBe('true');
    expect(button.classList.contains('btn-shimmer-host')).toBe(true);
    expect(gsapMock.fromTo).toHaveBeenCalledWith(
      overlay,
      { left: '-100%' },
      expect.objectContaining({ left: '200%', duration: 0.6 })
    );
  });

  it('добавляет shimmer для кнопки public-filter-reset', () => {
    const gsapMock = setup(`
      <section id="public-filter-panel">
        <button type="button" class="btn btn-sm btn-danger public-filter-reset" data-public-reset-filters>
          Очистить
        </button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('[data-public-reset-filters]')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
    expect(gsapMock.fromTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { left: '-100%' },
      expect.objectContaining({ duration: 0.6 })
    );
  });

  it('работает для кнопок комментариев, созданных динамически', () => {
    const gsapMock = setup('<div id="mount"></div>');
    const container = document.getElementById('mount')!;
    container.innerHTML = `
      <section id="public-comments-root" data-public-comments-root>
        <button type="submit" id="public-comment-submit">Отправить</button>
      </section>
    `;
    const button = document.getElementById('public-comment-submit')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
  });

  it('работает для кнопки «Очистить поиск» в search-results-summary', () => {
    const gsapMock = setup(`
      <div class="search-results-summary">
        <button type="button" class="btn btn-sm btn-danger">Очистить поиск</button>
      </div>
    `);
    const button = document.querySelector<HTMLButtonElement>('.search-results-summary .btn')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
  });

  it('работает для кнопок в playlist-filter-card и offcanvas', () => {
    const gsapMock = setup(`
      <section class="playlist-filter-card" id="playlist-filter-panel">
        <button type="button" class="btn btn-sm btn-danger" data-playlist-reset-filters>Очистить</button>
      </section>
      <div class="playlist-filter-offcanvas">
        <button type="button" class="btn btn-sm btn-danger">Сбросить</button>
      </div>
    `);
    const reset = document.querySelector<HTMLButtonElement>('[data-playlist-reset-filters]')!;
    const offcanvas = document.querySelector<HTMLButtonElement>('.playlist-filter-offcanvas .btn')!;

    hover(reset);
    hover(offcanvas);

    expect(reset.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(offcanvas.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(2);
  });

  it('использует увеличенную длительность для стрелок прокрутки жанров', () => {
    const gsapMock = setup(`
      <div class="trending-toolbar">
        <button type="button" class="scroll-left">←</button>
      </div>
    `);
    const button = document.querySelector<HTMLButtonElement>('.scroll-left')!;

    hover(button);

    expect(gsapMock.fromTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { left: '-100%' },
      expect.objectContaining({ duration: 0.8 })
    );
  });

  it('не запускает анимацию повторно при движении курсора внутри кнопки', () => {
    const gsapMock = setup(`
      <section id="public-filter-panel">
        <button type="button" class="btn"><span id="label">Очистить</span></button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('#public-filter-panel .btn')!;
    const label = document.getElementById('label')!;

    hover(button);
    hover(label, button);

    expect(button.querySelectorAll('.btn-shimmer-overlay')).toHaveLength(1);
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
  });

  it('создаёт shimmer для кнопки «Сохранить» в фильтре плейлистов', () => {
    const gsapMock = setup(`
      <section class="playlist-filter-card" id="playlist-filter-panel">
        <button type="button" class="btn btn-sm btn-danger playlist-title-save" data-playlist-title-save>Сохранить</button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('[data-playlist-title-save]')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(button.classList.contains('btn-shimmer-host')).toBe(true);
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
    expect(gsapMock.fromTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { left: '-100%' },
      expect.objectContaining({ duration: 0.6 })
    );
  });

  it('добавляет shimmer для кнопки «О профиле» в публичном профиле', () => {
    const gsapMock = setup(`
      <div class="public-profile-about-trigger public-profile-hero__about" role="button" tabindex="0">
        <i class="bi bi-info-circle me-1"></i>О профиле
      </div>
    `);
    const button = document.querySelector<HTMLElement>('.public-profile-about-trigger')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(button.classList.contains('btn-shimmer-host')).toBe(true);
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
    expect(gsapMock.fromTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { left: '-100%' },
      expect.objectContaining({ duration: 0.6 })
    );
  });

  it('добавляет shimmer для ссылки «Публичная страница» в playlists', () => {
    const gsapMock = setup(`
      <a href="/u/test/" class="playlists-hero__public-link">
        <i class="bi bi-arrow-up-right-square-fill"></i>
        <span>Публичная страница</span>
      </a>
    `);
    const link = document.querySelector<HTMLElement>('.playlists-hero__public-link')!;

    hover(link);

    expect(link.querySelector('.btn-shimmer-overlay')).not.toBeNull();
    expect(link.classList.contains('btn-shimmer-host')).toBe(true);
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
    expect(gsapMock.fromTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { left: '-100%' },
      expect.objectContaining({ duration: 0.6 })
    );
  });

  it('не трогает кнопки вне целевых контейнеров', () => {
    const gsapMock = setup('<button type="button" id="outside">Снаружи</button>');
    const button = document.getElementById('outside')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).toBeNull();
    expect(gsapMock.fromTo).not.toHaveBeenCalled();
  });

  it('пропускает disabled-кнопки и .btn-close', () => {
    const gsapMock = setup(`
      <section id="public-comments-root">
        <button type="button" disabled>Лайк</button>
        <button type="button" class="btn btn-close"></button>
      </section>
    `);
    const disabled = document.querySelector<HTMLButtonElement>('button[disabled]')!;
    const close = document.querySelector<HTMLButtonElement>('.btn-close')!;

    hover(disabled);
    hover(close);

    expect(gsapMock.fromTo).not.toHaveBeenCalled();
  });

  it('не анимирует при prefers-reduced-motion', () => {
    const gsapMock = setup(`
      <section class="public-filter-card" id="public-filter-panel">
        <button type="button" class="btn">Очистить</button>
      </section>
    `);
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const button = document.querySelector<HTMLButtonElement>('button')!;

    hover(button);

    expect(button.querySelector('.btn-shimmer-overlay')).toBeNull();
    expect(gsapMock.fromTo).not.toHaveBeenCalled();
  });
});
