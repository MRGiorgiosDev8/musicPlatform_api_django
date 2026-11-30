/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';

// Vite-режим: импорт TS-источника (side-effect) регистрирует DOMContentLoaded-listener.
import '../../static/js/animation/profile_stagger_animation.ts';

const MARKUP = `
  <div class="account-profile-page">
    <form>
    <button class="btn-ruby-profile" type="submit">Сохранить</button>
    </form>
    <input id="avatar" type="file">
    <div class="profile-avatar-wrap"></div>

    <div id="blcok-avatar" class="profile-widget pre-animation profile-avatar-card"></div>
    <div id="block-info" class="profile-widget pre-animation"></div>
    <div id="block-info-two" class="profile-widget pre-animation"></div>
    <div id="block-password" class="profile-widget pre-animation"></div>
    <div id="block-like-notifications" class="profile-widget pre-animation"></div>
  </div>
`;

const WIDGET_IDS = ['block-info', 'block-info-two', 'block-password', 'block-like-notifications'];

const createGsapMock = () => {
  return { fromTo: vi.fn() };
};

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  readonly callback: IntersectionObserverCallback;
  readonly observed: Element[] = [];

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }

  observe(element: Element): void {
    this.observed.push(element);
  }

  unobserve(element: Element): void {
    const index = this.observed.indexOf(element);
    if (index !== -1) this.observed.splice(index, 1);
  }

  disconnect(): void {}

  trigger(entries: Array<{ target: Element; isIntersecting: boolean }>): void {
    this.callback(
      entries.map((entry) => entry as IntersectionObserverEntry),
      this as unknown as IntersectionObserver
    );
  }
}

afterEach(() => {
  (window as any).gsap = undefined;
  delete (window as any).IntersectionObserver;
  MockIntersectionObserver.instances = [];
  window.sessionStorage.clear();
  document.body.innerHTML = '';
});

describe('profile_stagger_animation — оба режима загрузки', () => {
  it('Vite-режим: без gsap блоки показываются без анимации', () => {
    document.body.innerHTML = MARKUP;
    document.dispatchEvent(new Event('DOMContentLoaded'));

    WIDGET_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        expect(el.style.opacity).toBe('1');
        expect(el.style.transform).toBe('none');
      }
    });
  });

  it('Vite-режим: skip-ключ отключает анимацию и удаляется', () => {
    document.body.innerHTML = MARKUP;
    window.sessionStorage.setItem('skipProfileAnimationOnce', '1');

    document.dispatchEvent(new Event('DOMContentLoaded'));

    WIDGET_IDS.forEach((id) => {
      const widget = document.getElementById(id);
      if (!widget) return;
      expect(widget.style.opacity).toBe('1');
      expect(widget.style.transform).toBe('none');
    });
    expect(window.sessionStorage.getItem('skipProfileAnimationOnce')).toBeNull();
  });

  it('Vite-режим: запускает fromTo для блоков при входе в viewport', () => {
    const gsapMock = createGsapMock();
    (window as any).gsap = gsapMock;
    (window as any).IntersectionObserver = MockIntersectionObserver;
    document.body.innerHTML = MARKUP;
    WIDGET_IDS.forEach((id) => {
      const widget = document.getElementById(id);
      if (widget) {
        vi.spyOn(widget, 'getBoundingClientRect').mockReturnValue({
          top: window.innerHeight + 100,
          bottom: window.innerHeight + 300,
          left: 0,
          right: 100,
          width: 100,
          height: 200,
          x: 0,
          y: window.innerHeight + 100,
          toJSON: () => ({}),
        });
      }
    });

    document.dispatchEvent(new Event('DOMContentLoaded'));

    const observer = MockIntersectionObserver.instances[0];
    expect(observer.observed).toHaveLength(WIDGET_IDS.length);

    observer.trigger(observer.observed.map((target) => ({ target, isIntersecting: true })));

    expect(gsapMock.fromTo).toHaveBeenCalledTimes(WIDGET_IDS.length);
    expect(gsapMock.fromTo.mock.calls[0][0]).toBe(document.getElementById('block-info'));
    expect(gsapMock.fromTo.mock.calls[0][1]).toMatchObject({
      y: 34,
      scale: 0.97,
      opacity: 0,
    });
    expect(gsapMock.fromTo.mock.calls[0][2]).toMatchObject({
      y: 0,
      scale: 1,
      opacity: 1,
    });
  });

  it('Vite-режим: выбор изображения создаёт превью-аватар', () => {
    const createObjectURL = vi.fn(() => 'blob:mock');
    (window as any).URL.createObjectURL = createObjectURL;
    document.body.innerHTML = MARKUP;
    document.dispatchEvent(new Event('DOMContentLoaded'));

    const input = document.getElementById('avatar');
    if (!input) return;
    const file = new window.File(['abc'], 'photo.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));

    const img = document.querySelector('.profile-avatar') as HTMLImageElement;
    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(img).toBeTruthy();
    if (img) {
      expect(img.src).toBe('blob:mock');
      expect(img.classList.contains('profile-avatar-fallback')).toBe(false);
    }
  });
});
