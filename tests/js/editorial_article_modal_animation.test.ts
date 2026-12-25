/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';

// Vite-режим: импорт TS-источника (side-effect) регистрирует DOMContentLoaded-listener.
import '../../static/js/animation/editorial_article_modal_animation.ts';

const MARKUP = `
  <div id="editorialArticleModal">
    <div class="modal-dialog">
      <div class="modal-content"></div>
    </div>
  </div>
`;

const createGsapMock = () => {
  const tl = { to: vi.fn() };
  return { set: vi.fn(), killTweensOf: vi.fn(), timeline: vi.fn((...args: any[]) => tl), tl };
};

afterEach(() => {
  (window as any).gsap = undefined;
  (window as any).bootstrap = undefined;
  document.body.innerHTML = '';
});

describe('editorial_article_modal_animation', () => {
  it('hide.bs.modal анимирует закрытие, onComplete прячет модалку с флагом', () => {
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;
    const hide = vi.fn();
    function Modal() {}
    (Modal as any).getInstance = vi.fn(() => ({ hide }));
    (window as any).bootstrap = { Modal };
    document.body.innerHTML = MARKUP;

    document.dispatchEvent(new Event('DOMContentLoaded'));

    const modal = document.getElementById('editorialArticleModal');
    if (!modal) return;
    const content = modal.querySelector('.modal-content');

    const firstHide = new Event('hide.bs.modal', { cancelable: true });
    const preventDefault = vi.spyOn(firstHide, 'preventDefault');
    modal.dispatchEvent(firstHide);

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(gsapMock.killTweensOf).toHaveBeenCalledWith([content]);

    const timelineConfig = gsapMock.timeline.mock.calls[0][0] as any;
    expect(typeof timelineConfig.onComplete).toBe('function');
    expect(gsapMock.tl.to).toHaveBeenCalledWith(
      [content],
      expect.objectContaining({ scale: 0.5, opacity: 0 }),
      0
    );

    timelineConfig.onComplete();
    expect(window.bootstrap.Modal.getInstance).toHaveBeenCalledWith(modal);
    expect(modal.dataset.gsapClosing).toBe('1');
    expect(hide).toHaveBeenCalledTimes(1);

    const secondHide = new Event('hide.bs.modal', { cancelable: true });
    const preventDefault2 = vi.spyOn(secondHide, 'preventDefault');
    modal.dispatchEvent(secondHide);

    expect(preventDefault2).not.toHaveBeenCalled();
    expect(gsapMock.tl.to).toHaveBeenCalledTimes(1);
    expect(modal.dataset.gsapClosing).toBeUndefined();
  });

  it('hidden.bs.modal сбрасывает анимированные стили', () => {
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;
    function Modal() {}
    (Modal as any).getInstance = vi.fn(() => null);
    (window as any).bootstrap = { Modal };
    document.body.innerHTML = MARKUP;
    document.dispatchEvent(new Event('DOMContentLoaded'));

    const modal = document.getElementById('editorialArticleModal');
    if (!modal) return;
    modal.dispatchEvent(new Event('hidden.bs.modal'));

    const dialog = modal.querySelector('.modal-dialog');
    const content = modal.querySelector('.modal-content');
    expect(gsapMock.set).toHaveBeenCalledWith([dialog, content], {
      clearProps: 'transform,opacity,filter,backdropFilter,boxShadow',
    });
  });

  it('без gsap обработчики не навешиваются', () => {
    document.body.innerHTML = MARKUP;
    document.dispatchEvent(new Event('DOMContentLoaded'));

    const event = new Event('hide.bs.modal', { cancelable: true });
    const modal = document.getElementById('editorialArticleModal');
    if (modal) modal.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
