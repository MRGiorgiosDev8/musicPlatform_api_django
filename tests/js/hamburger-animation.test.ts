/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';

// Vite-режим: импорт TS-источника (side-effect) регистрирует DOMContentLoaded-listener
// ровно один раз на глобальном document тестового окружения.
import '../../static/js/animation/hamburger_animation.ts';

const HAMBURGER_MARKUP = '<button class="hamburger hamburger--elastic">Меню</button>';

const BOOTSTRAP_MARKUP = `
  <button class="hamburger hamburger--elastic" data-bs-target="#navbarNav">
    <span class="hamburger-box"><span class="hamburger-inner"></span></span>
  </button>
  <div class="collapse" id="navbarNav"></div>
`;

const setupBootstrap = () => {
  (window as any).bootstrap = { Collapse: class {} };
  document.body.innerHTML = BOOTSTRAP_MARKUP;
  document.dispatchEvent(new Event('DOMContentLoaded'));

  const button = document.querySelector<HTMLElement>('.hamburger')!;
  const collapse = document.getElementById('navbarNav')!;
  return { button, collapse };
};

afterEach(() => {
  delete (window as any).bootstrap;
  document.body.innerHTML = '';
});

describe('hamburger_animation — поведение в обоих режимах загрузки', () => {
  it('Vite-режим: TS-источник переключает .is-active и возвращает обратно', () => {
    document.body.innerHTML = HAMBURGER_MARKUP;
    // Ровно один DOMContentLoaded: обработчик модуля сработает один раз,
    // повторного навешивания click-обработчиков не будет.
    document.dispatchEvent(new Event('DOMContentLoaded'));

    const button = document.querySelector('.hamburger');
    if (!button) return;
    expect(button.classList.contains('is-active')).toBe(false);

    (button as HTMLElement).click();
    expect(button.classList.contains('is-active')).toBe(true);

    (button as HTMLElement).click();
    expect(button.classList.contains('is-active')).toBe(false);
  });

  it('с Bootstrap синхронизирует .is-active по событиям Collapse, а не по клику', () => {
    const { button, collapse } = setupBootstrap();

    // Bootstrap сам управляет состоянием: клик не должен переключать класс.
    button.click();
    expect(button.classList.contains('is-active')).toBe(false);

    collapse.dispatchEvent(new Event('show.bs.collapse'));
    expect(button.classList.contains('is-active')).toBe(true);

    collapse.dispatchEvent(new Event('shown.bs.collapse'));
    expect(button.classList.contains('is-active')).toBe(true);

    collapse.dispatchEvent(new Event('hide.bs.collapse'));
    expect(button.classList.contains('is-active')).toBe(false);

    collapse.dispatchEvent(new Event('hidden.bs.collapse'));
    expect(button.classList.contains('is-active')).toBe(false);
  });

  it('быстрые клики не рассинхронизируют иконку и открытое меню', () => {
    const { button, collapse } = setupBootstrap();

    // Клик открытия: Bootstrap шлёт show.bs.collapse, затем мы получаем клики,
    // которые Bootstrap игнорирует во время анимации.
    collapse.dispatchEvent(new Event('show.bs.collapse'));
    button.click();
    button.click();

    expect(button.classList.contains('is-active')).toBe(true);
    expect(collapse.classList.contains('show')).toBe(false);

    // Завершение открытия.
    collapse.classList.add('show');
    collapse.dispatchEvent(new Event('shown.bs.collapse'));
    expect(button.classList.contains('is-active')).toBe(true);
  });
});
