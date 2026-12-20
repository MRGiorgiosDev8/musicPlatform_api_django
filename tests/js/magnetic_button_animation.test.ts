/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

// Vite-режим: импорт TS-источника (side-effect) регистрирует DOMContentLoaded-listener.
import '../../static/js/animation/magnetic_button_animation.ts';

const MARKUP = `
  <div class="btn-scene">
    <button class="mag-btn">
      <span class="btn-bg"></span>
      <span class="btn-ring"></span>
      <span class="btn-particles"></span>
      <span class="btn-text">Войти</span>
    </button>
  </div>
`;

const createGsapMock = () => ({
  to: vi.fn(),
  fromTo: vi.fn(),
  killTweensOf: vi.fn(),
});

const setup = () => {
  const gsapMock = createGsapMock();
  (window as any).gsap = gsapMock;
  window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
  document.body.innerHTML = MARKUP;

  document.dispatchEvent(new Event('DOMContentLoaded'));

  const button = document.querySelector<HTMLButtonElement>('.mag-btn')!;
  return { gsapMock, button };
};

const fire = (target: EventTarget, type: string) => {
  target.dispatchEvent(new Event(type));
};

const resetCalls = (gsapMock: ReturnType<typeof createGsapMock>) =>
  gsapMock.to.mock.calls.filter((call) => call[1]?.scale === 1 && call[1]?.opacity === undefined);

beforeEach(() => {
  document.body.innerHTML = '';
  delete (window as any).gsap;
});

afterEach(() => {
  delete (window as any).gsap;
  document.body.innerHTML = '';
});

describe('magnetic_button_animation — hover/focus state', () => {
  it('создаёт частицы и запускает hover по pointerenter', async () => {
    const { gsapMock, button } = setup();

    expect(button.querySelectorAll('.btn-particles span')).toHaveLength(8);

    fire(button, 'pointerenter');

    expect(gsapMock.to.mock.calls[0][1]).toMatchObject({
      scale: 1.1,
      overwrite: true,
    });
    expect(gsapMock.fromTo).toHaveBeenCalledTimes(1);
    expect(gsapMock.killTweensOf).toHaveBeenCalledTimes(1);
  });

  it('быстрый pointerenter → pointerleave отменяет твины и возвращает кнопку в исходное состояние', async () => {
    const { gsapMock, button } = setup();

    fire(button, 'pointerenter');
    fire(button, 'pointerleave');

    // Отмена незавершённых hover-твинов перед reset.
    expect(gsapMock.killTweensOf).toHaveBeenCalledTimes(2);

    const resets = resetCalls(gsapMock);
    expect(resets.length).toBeGreaterThan(0);
    expect(resets.at(-1)?.[1]).toMatchObject({
      scale: 1,
      overwrite: true,
    });
  });

  it('повторный pointerenter не перезапускает анимацию', async () => {
    const { gsapMock, button } = setup();

    fire(button, 'pointerenter');
    const callsAfterFirst = gsapMock.to.mock.calls.length;

    fire(button, 'pointerenter');

    expect(gsapMock.to.mock.calls.length).toBe(callsAfterFirst);
    expect(gsapMock.killTweensOf).toHaveBeenCalledTimes(1);
  });

  it('focus без :focus-visible не включает hover', async () => {
    const { gsapMock, button } = setup();

    fire(button, 'focus');

    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('pointerleave не сбрасывает кнопку, пока она в :focus-visible', async () => {
    const { gsapMock, button } = setup();

    fire(button, 'pointerenter');
    const callsAfterEnter = gsapMock.to.mock.calls.length;

    const originalMatches = button.matches.bind(button);
    button.matches = ((selector: string) =>
      selector === ':focus-visible' ? true : originalMatches(selector)) as typeof button.matches;

    fire(button, 'pointerleave');

    expect(gsapMock.to.mock.calls.length).toBe(callsAfterEnter);
  });

  it('уход курсора за пределы окна и blur окна сбрасывают состояние', async () => {
    const { gsapMock, button } = setup();

    fire(button, 'pointerenter');
    fire(document, 'pointerleave');

    const resetsAfterDocumentLeave = resetCalls(gsapMock).length;
    expect(resetsAfterDocumentLeave).toBeGreaterThan(0);

    fire(button, 'pointerenter');
    fire(window, 'blur');

    expect(resetCalls(gsapMock).length).toBeGreaterThan(resetsAfterDocumentLeave);
  });
});

const firePointer = (
  target: EventTarget,
  type: string,
  props: Record<string, unknown> = {}
) => {
  const event = new Event(type, { cancelable: true });
  Object.defineProperties(event, {
    pointerType: { value: 'touch' },
    pointerId: { value: 1 },
    clientX: { value: 10 },
    clientY: { value: 10 },
    ...Object.fromEntries(
      Object.entries(props).map(([key, value]) => [key, { value }])
    ),
  });
  target.dispatchEvent(event);
  return event;
};

describe('magnetic_button_animation — touch long-press', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('короткий тап не запускает анимацию', () => {
    const { gsapMock, button } = setup();

    firePointer(button, 'pointerdown');
    vi.advanceTimersByTime(399);
    firePointer(button, 'pointerup');
    vi.advanceTimersByTime(500);

    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('длинное нажатие запускает hover-анимацию и сбрасывает её при отпускании', () => {
    const { gsapMock, button } = setup();

    firePointer(button, 'pointerdown');
    vi.advanceTimersByTime(400);

    expect(gsapMock.to.mock.calls[0][1]).toMatchObject({
      scale: 1.1,
      overwrite: true,
    });

    const callsWhileActive = gsapMock.to.mock.calls.length;
    firePointer(button, 'pointerup');

    expect(gsapMock.to.mock.calls.length).toBeGreaterThan(callsWhileActive);
    const reset = gsapMock.to.mock.calls
      .slice(callsWhileActive)
      .find((call) => call[0] === button && call[1]?.scale === 1);
    expect(reset?.[1]).toMatchObject({ scale: 1, overwrite: true });
  });

  it('сдвиг пальца больше порога отменяет запуск', () => {
    const { gsapMock, button } = setup();

    firePointer(button, 'pointerdown', { clientX: 10, clientY: 10 });
    vi.advanceTimersByTime(200);
    firePointer(button, 'pointermove', { clientX: 30, clientY: 10 });
    vi.advanceTimersByTime(400);

    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('pointercancel отменяет запуск', () => {
    const { gsapMock, button } = setup();

    firePointer(button, 'pointerdown');
    vi.advanceTimersByTime(200);
    firePointer(button, 'pointercancel');
    vi.advanceTimersByTime(400);

    expect(gsapMock.to).not.toHaveBeenCalled();
  });

  it('отпускание пальца вне кнопки сбрасывает анимацию', () => {
    const { gsapMock, button } = setup();

    firePointer(button, 'pointerdown');
    vi.advanceTimersByTime(400);
    const callsWhileActive = gsapMock.to.mock.calls.length;
    firePointer(window, 'pointerup');

    const reset = gsapMock.to.mock.calls
      .slice(callsWhileActive)
      .find((call) => call[0] === button && call[1]?.scale === 1);
    expect(reset).toBeTruthy();
  });

  it('подавляет контекстное меню во время удержания', () => {
    const { button } = setup();

    firePointer(button, 'pointerdown');
    const event = firePointer(button, 'contextmenu');

    expect(event.defaultPrevented).toBe(true);
  });
});
