/**
 * Общие всплывающие уведомления (Bootstrap Toast).
 *
 * Используется на страницах плейлистов, поиска и публичного профиля, поэтому
 * контейнер и показ тостов вынесены из UI/playlists.ts в отдельный модуль.
 */

const TOAST_CONTAINER_ID = 'app-toast-container';
const TOAST_DELAY = 2500;

interface BootstrapToastOptions {
  delay: number;
}

interface BootstrapToastApi {
  show(): void;
}

interface BootstrapToastCtor {
  new (element: HTMLElement, options: BootstrapToastOptions): BootstrapToastApi;
}

const getBootstrapToast = (): BootstrapToastCtor | undefined =>
  (window as unknown as { bootstrap?: { Toast?: BootstrapToastCtor } }).bootstrap?.Toast;

const getToastContainer = (): HTMLElement => {
  let container = document.getElementById(TOAST_CONTAINER_ID);
  if (container) return container;

  container = document.createElement('div');
  container.id = TOAST_CONTAINER_ID;
  container.className = 'toast-container position-fixed top-0 end-0 p-3';
  container.style.zIndex = '1080';
  document.body.appendChild(container);
  return container;
};

export const showToast = (message: string, isError = false): void => {
  const container = getToastContainer();
  const toastEl = document.createElement('div');
  toastEl.className = `toast align-items-center text-white border-0 ${isError ? 'bg-danger' : 'bg-danger'}`;
  toastEl.setAttribute('role', 'alert');
  toastEl.setAttribute('aria-live', 'assertive');
  toastEl.setAttribute('aria-atomic', 'true');
  const dFlex = document.createElement('div');
  dFlex.className = 'd-flex';

  const toastBody = document.createElement('div');
  toastBody.className = 'toast-body';
  toastBody.textContent = message;

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'btn-close btn-close-white me-2 m-auto';
  closeButton.setAttribute('data-bs-dismiss', 'toast');
  closeButton.setAttribute('aria-label', 'Close');

  dFlex.appendChild(toastBody);
  dFlex.appendChild(closeButton);
  toastEl.appendChild(dFlex);
  container.appendChild(toastEl);

  const BootstrapToast = getBootstrapToast();
  if (BootstrapToast) {
    const instance = new BootstrapToast(toastEl, { delay: TOAST_DELAY });
    toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove(), { once: true });
    instance.show();
    return;
  }

  setTimeout(() => toastEl.remove(), TOAST_DELAY);
};
