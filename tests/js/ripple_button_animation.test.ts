/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../static/js/animation/ripple_button_animation.ts';

const createGsapMock = () => ({
  to: vi.fn(),
});

const setup = (markup: string) => {
  const gsapMock = createGsapMock();
  (window as any).gsap = gsapMock;
  window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
  document.body.innerHTML = markup;
  return gsapMock;
};

const click = (target: Element) => {
  target.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 12, clientY: 10 })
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

describe('ripple_button_animation', () => {
  it('добавляет ripple и анимирует его для кнопки public-filter-card', () => {
    const gsapMock = setup(`
      <section class="public-filter-card" id="public-filter-panel">
        <button type="button" data-public-reset-filters>Очистить</button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('[data-public-reset-filters]')!;

    click(button);

    const ripple = button.querySelector<HTMLElement>('.btn-ripple-wave');
    expect(ripple).not.toBeNull();
    expect(ripple?.getAttribute('aria-hidden')).toBe('true');
    expect(button.classList.contains('btn-ripple-host')).toBe(true);
    expect(gsapMock.to).toHaveBeenCalledWith(
      ripple,
      expect.objectContaining({ scale: 1, opacity: 0, duration: 0.8 })
    );
  });

  it('работает для кнопок комментариев, созданных динамически', () => {
    const gsapMock = setup(`
      <section id="public-comments-root" data-public-comments-root>
        <button type="submit" id="public-comment-submit">Отправить</button>
      </section>
    `);
    const button = document.getElementById('public-comment-submit')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).not.toBeNull();
    expect(gsapMock.to).toHaveBeenCalledTimes(1);
  });

  it('работает для кнопки «Очистить поиск» в search-results-summary', () => {
    const gsapMock = setup(`
      <div class="search-results-summary">
        <span class="search-results-summary-query-track"></span>
        <button type="button" class="btn btn-sm btn-danger">Очистить поиск</button>
      </div>
    `);
    const button = document.querySelector<HTMLButtonElement>('.search-results-summary .btn')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).not.toBeNull();
    expect(gsapMock.to).toHaveBeenCalledTimes(1);
  });

  it('работает для кнопки «Очистить фильтры» в playlist-filter-card', () => {
    const gsapMock = setup(`
      <section class="playlist-filter-card" id="playlist-filter-panel">
        <button type="button" class="btn btn-sm btn-danger" data-playlist-reset-filters>
          Очистить
        </button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('[data-playlist-reset-filters]')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).not.toBeNull();
    expect(button.classList.contains('btn-ripple-host')).toBe(true);
    expect(gsapMock.to).toHaveBeenCalledTimes(1);
  });

  it('работает для кнопки «Очистить фильтры» в search-filter-panel', () => {
    const gsapMock = setup(`
      <section class="playlist-filter-card" id="search-filter-panel">
        <button type="button" class="btn btn-sm btn-danger" data-search-reset-filters>
          Очистить фильтры
        </button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('[data-search-reset-filters]')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).not.toBeNull();
    expect(gsapMock.to).toHaveBeenCalledTimes(1);
  });

  it('не создаёт ripple для кнопки «Сохранить» в фильтре плейлистов', () => {
    const gsapMock = setup(`
      <section class="playlist-filter-card" id="playlist-filter-panel">
        <button type="button" class="btn btn-sm btn-danger" data-playlist-title-save>
          Сохранить
        </button>
      </section>
    `);
    const button = document.querySelector<HTMLButtonElement>('[data-playlist-title-save]')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).toBeNull();
    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('не трогает кнопки вне целевых контейнеров', () => {
    const gsapMock = setup('<button type="button" id="outside">Снаружи</button>');
    const button = document.getElementById('outside')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).toBeNull();
    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('пропускает disabled-кнопки', () => {
    const gsapMock = setup(`
      <section id="public-comments-root">
        <button type="button" disabled>Лайк</button>
      </section>
    `);
    const button = document.querySelector('button')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).toBeNull();
    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('не анимирует при prefers-reduced-motion', () => {
    const gsapMock = setup(`
      <section class="public-filter-card" id="public-filter-panel">
        <button type="button">Очистить</button>
      </section>
    `);
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const button = document.querySelector('button')!;

    click(button);

    expect(button.querySelector('.btn-ripple-wave')).toBeNull();
    expect(gsapMock.to).not.toHaveBeenCalled();
  });
});
