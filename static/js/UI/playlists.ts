/**
 * UI плейлиста «Favorites»: сортировка, фильтр по артистам, пагинация,
 * сохранение названия, удаление треков, marquee-анимации и тосты.
 *
 * Side-effect модуль: вся работа — в DOMContentLoaded-обработчике. В window
 * ничего не пишет. Для CommonJS-загрузки сохранён CJS-мост module.exports
 * (чистые функции-хелперы). ESM-экспортов намеренно нет.
 */
const normalizePlaylistArtist = (value: unknown): string => String(value || '').trim();

interface TrackRecord {
  element: HTMLElement;
  artist: string;
  artistKey: string;
  index: number;
}

const buildTrackRecords = (items: HTMLElement[] = []): TrackRecord[] =>
  Array.from(items).map((item, idx) => {
    const card = item.querySelector<HTMLElement>('.track-playlist');
    const artist = normalizePlaylistArtist(card?.dataset?.trackArtist);
    const indexRaw = Number(item.dataset.trackIndex);
    return {
      element: item,
      artist,
      artistKey: artist.toLowerCase(),
      index: Number.isNaN(indexRaw) ? idx : indexRaw,
    };
  });

interface PlaylistState {
  sortMode?: string;
  artistFilter?: string;
}

interface PlaylistView {
  filtered: TrackRecord[];
  sorted: TrackRecord[];
  visible: TrackRecord[];
  hidden: TrackRecord[];
  maxVisible: number;
  hasMatches: boolean;
}

const computePlaylistView = (
  trackRecords: TrackRecord[] = [],
  state: PlaylistState = {},
  visibleTracksCount = 6
): PlaylistView => {
  const sortMode = state.sortMode || 'new';
  const artistFilter = state.artistFilter || 'all';

  const filtered = trackRecords.filter(
    (record) => artistFilter === 'all' || record.artistKey === artistFilter
  );

  const sorted = [...filtered].sort((a, b) =>
    sortMode === 'old' ? a.index - b.index : b.index - a.index
  );

  const maxVisible = Math.min(Math.max(0, visibleTracksCount), sorted.length);
  const visible = sorted.slice(0, maxVisible);
  const hidden = sorted.slice(maxVisible);

  return {
    filtered,
    sorted,
    visible,
    hidden,
    maxVisible,
    hasMatches: sorted.length > 0,
  };
};

// Внешние контракты (см. docs/frontend-global-contract.md):
// - window.buildAuthHeaders — из UI/favorite-button.ts (guard'ы на месте);
// - window.bootstrap.Toast — из node_modules (bootstrap), выставляется
//   vendor-globals.js (Vite-бандл);
// - bare Utils — из static/js/utils/utils.js (top-level global).
type BuildAuthHeadersFn = (
  includeJsonContentType?: boolean,
  includeCsrf?: boolean
) => Record<string, string>;

const authHeaders = (window as unknown as { buildAuthHeaders?: BuildAuthHeadersFn })
  .buildAuthHeaders;

interface BootstrapToastOptions {
  delay: number;
}

interface BootstrapToastApi {
  show(): void;
}

interface BootstrapToastCtor {
  new (element: HTMLElement, options: BootstrapToastOptions): BootstrapToastApi;
}

const bootstrapToast = (window as unknown as { bootstrap?: { Toast?: BootstrapToastCtor } })
  .bootstrap;

/**
 * Типизированная проекция Utils (static/js/utils/utils.js) только для методов,
 * которые реально используются модулем. Вычисляется в рантайме (DOMContentLoaded),
 * когда весь граф уже загружен — как и bare-обращения Utils в оригинале.
 */
interface PlaylistsUtilsApi {
  initAudioPreviews(root: HTMLElement): void;
  syncInfiniteMarquee(options: Record<string, unknown>): void;
  createShowMoreButton(): HTMLElement;
  createChevronDownIcon(): HTMLElement;
  closeParentOffcanvas?(element: HTMLElement): void;
}

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('playlists-root');
  if (!root) return;
  const trackList = root.querySelector('.track-list');
  const filterCard = document.getElementById('playlist-filter-panel');
  const filterAside = filterCard?.closest<HTMLElement>('aside') || null;
  const mobileFilterTrigger = document.querySelector<HTMLElement>('.playlist-mobile-filter-wrap');
  const mobileFilterOffcanvas = document.getElementById('playlistFilterOffcanvas');
  const sortControls = Array.from(
    document.querySelectorAll<HTMLSelectElement>('[data-playlist-sort]')
  );
  const artistControls = Array.from(
    document.querySelectorAll<HTMLSelectElement>('[data-playlist-artist-filter]')
  );
  const titleInputs = Array.from(
    document.querySelectorAll<HTMLInputElement>('[data-playlist-title-input]')
  );
  const titleSaveButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-playlist-title-save]')
  );
  const resetFilterButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-playlist-reset-filters]')
  );
  const countDisplays = Array.from(
    document.querySelectorAll<HTMLElement>('[data-playlist-count-display]')
  );
  const filterMetaBlocks = Array.from(
    document.querySelectorAll<HTMLElement>('[data-playlist-filter-meta]')
  );
  const pageSize = 6;
  let visibleTracksCount = pageSize;
  let loadMoreContainer: HTMLElement | null = null;
  let noMatchesAlert: HTMLElement | null = null;
  let activeAudio: HTMLAudioElement | null = null;
  let marqueeResizeRafId: number | null = null;
  let marqueeResizeBound = false;
  const state = {
    sortMode: sortControls[0]?.value || 'new',
    artistFilter: artistControls[0]?.value || 'all',
    title: titleInputs[0]?.value?.trim() || 'Favorites',
  };
  // Рантайм-доступ к глобальному Utils (window.Utils, устанавливается utils.js):
  // как и bare `Utils` в оригинале, вычисляется к моменту DOMContentLoaded.
  const playlistsUtils = (globalThis as unknown as { Utils?: PlaylistsUtilsApi }).Utils;

  if (
    typeof playlistsUtils !== 'undefined' &&
    typeof playlistsUtils.initAudioPreviews === 'function'
  ) {
    playlistsUtils.initAudioPreviews(root);
  }

  const toastContainerId = 'playlist-toast-container';
  const getToastContainer = () => {
    let container = document.getElementById(toastContainerId);
    if (container) return container;

    container = document.createElement('div');
    container.id = toastContainerId;
    container.className = 'toast-container position-fixed top-0 end-0 p-3';
    container.style.zIndex = '1080';
    document.body.appendChild(container);
    return container;
  };

  const showToast = (message: string, isError = false) => {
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

    if (bootstrapToast && bootstrapToast.Toast) {
      const instance = new bootstrapToast.Toast(toastEl, { delay: 2500 });
      toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove(), { once: true });
      instance.show();
      return;
    }

    setTimeout(() => toastEl.remove(), 2500);
  };

  const syncFilterVisibility = (hasTracks: boolean) => {
    [filterAside, filterCard, mobileFilterTrigger, mobileFilterOffcanvas].forEach((element) => {
      element?.toggleAttribute('hidden', !hasTracks);
    });
  };

  const showEmptyStateIfNeeded = () => {
    syncFilterVisibility(false);
    if (trackList && trackList.querySelector('.track-item-playlist')) return;
    if (root.querySelector('.playlist-empty-alert')) return;
    if (loadMoreContainer) {
      loadMoreContainer.remove();
      loadMoreContainer = null;
    }
    const alert = document.createElement('div');
    alert.className = 'alert alert-danger playlist-empty-alert mb-0 opacity-75';
    alert.textContent = 'У вас пока нет избранных треков.';
    root.appendChild(alert);
  };

  const getTrackItems = (): HTMLElement[] =>
    trackList ? Array.from(trackList.querySelectorAll<HTMLElement>('.track-item-playlist')) : [];

  const trackRecords = buildTrackRecords(getTrackItems());
  syncFilterVisibility(trackRecords.length > 0);

  const buildArtistFilterOptions = () => {
    if (!artistControls.length) return;
    const artists = Array.from(
      new Set(trackRecords.map((record) => record.artist).filter((artist) => artist.length > 0))
    ).sort((a, b) => a.localeCompare(b, 'ru'));

    artistControls.forEach((control) => {
      artists.forEach((artist) => {
        const option = document.createElement('option');
        option.value = artist.toLowerCase();
        option.textContent = artist;
        control.appendChild(option);
      });
    });
  };

  const syncControlValues = () => {
    sortControls.forEach((control) => {
      control.value = state.sortMode;
    });
    artistControls.forEach((control) => {
      control.value = state.artistFilter;
    });
    titleInputs.forEach((input) => {
      input.value = state.title;
    });
  };

  const savePlaylistTitle = async () => {
    const nextTitle = titleInputs[0]?.value?.trim() || '';
    if (!nextTitle) {
      showToast('Название не может быть пустым', true);
      syncControlValues();
      return;
    }
    if (nextTitle.length > 255) {
      showToast('Слишком длинное название', true);
      return;
    }

    titleSaveButtons.forEach((button) => {
      button.disabled = true;
    });
    try {
      const response = await fetch('/api/playlists/me/', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers:
          typeof authHeaders === 'function'
            ? authHeaders(true, true)
            : { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: nextTitle }),
      });

      if (!response.ok) {
        throw new Error(`Failed with status ${response.status}`);
      }

      const payload = await response.json().catch(() => ({}));
      state.title = String(payload.title || nextTitle);
      syncControlValues();
      showToast('Название плейлиста обновлено');
    } catch (error) {
      showToast('Ошибка обновления названия', true);
      syncControlValues();
    } finally {
      titleSaveButtons.forEach((button) => {
        button.disabled = false;
      });
    }
  };

  const clearNoMatchesState = () => {
    if (!noMatchesAlert) return;
    noMatchesAlert.remove();
    noMatchesAlert = null;
  };

  const resetStaggerAnimationState = () => {
    if (!trackList) return;
    trackList.querySelectorAll<HTMLElement>('.track-item-playlist').forEach((item) => {
      delete item.dataset.staggerAnimated;
    });
  };

  const markVisibleItemsAsAnimated = () => {
    if (!trackList) return;
    trackList.querySelectorAll<HTMLElement>('.track-item-playlist').forEach((item) => {
      if (item.style.display !== 'none') {
        item.dataset.staggerAnimated = '1';
      }
    });
  };

  const showNoMatchesState = () => {
    if (noMatchesAlert) return;
    noMatchesAlert = document.createElement('div');
    noMatchesAlert.className = 'alert alert-light border mb-0';
    noMatchesAlert.textContent = 'По выбранному фильтру треки не найдены.';
    root.appendChild(noMatchesAlert);
  };

  const syncArtistBioMarquee = () => {
    if (
      typeof playlistsUtils === 'undefined' ||
      typeof playlistsUtils.syncInfiniteMarquee !== 'function'
    )
      return;
    playlistsUtils.syncInfiniteMarquee({
      container: root,
      targetSelector: '.js-artist-bio-trigger',
      trackSelector: '.artist-bio-trigger-track',
      textSelector: '.artist-bio-trigger-text',
      distanceVar: '--artist-bio-marquee-distance',
      durationVar: '--artist-bio-marquee-duration',
      gapVar: '--artist-bio-marquee-gap',
      gap: 16,
      overflowThreshold: 8,
      minDuration: 4,
      maxDuration: 12,
      speed: 40,
    });
  };

  const syncTrackTitleMarquee = () => {
    const titleNodes = root.querySelectorAll<HTMLElement>('.track-title');
    if (!titleNodes.length) return;

    const charThreshold = 23;
    const gap = 16;
    const minDuration = 4;
    const maxDuration = 12;
    const speed = 40;

    titleNodes.forEach((titleNode) => {
      const trackNode = titleNode.querySelector('.track-title-track');
      const textNode = titleNode.querySelector('.track-title-text');
      if (!trackNode || !textNode) return;

      const textValue = (textNode.textContent || '').trim();
      const byLength = textValue.length > charThreshold;
      const byOverflow = Math.ceil(textNode.scrollWidth - titleNode.clientWidth) > 0;
      const shouldMarquee = byLength || byOverflow;

      titleNode.classList.remove('is-marquee');
      titleNode.style.removeProperty('--playlist-track-title-marquee-distance');
      titleNode.style.removeProperty('--playlist-track-title-marquee-duration');
      titleNode.style.removeProperty('--playlist-track-title-marquee-gap');

      if (!shouldMarquee || titleNode.clientWidth <= 0) return;

      const distance = Math.ceil(textNode.scrollWidth + gap);
      const duration = Math.max(minDuration, Math.min(maxDuration, distance / speed));

      titleNode.classList.add('is-marquee');
      titleNode.style.setProperty('--playlist-track-title-marquee-distance', `${distance}px`);
      titleNode.style.setProperty('--playlist-track-title-marquee-duration', `${duration}s`);
      titleNode.style.setProperty('--playlist-track-title-marquee-gap', `${gap}px`);
    });
  };

  const scheduleMarqueeSync = () => {
    if (marqueeResizeRafId) {
      window.cancelAnimationFrame(marqueeResizeRafId);
    }
    marqueeResizeRafId = window.requestAnimationFrame(() => {
      marqueeResizeRafId = null;
      syncArtistBioMarquee();
      syncTrackTitleMarquee();
    });
  };

  const animateTrackRemoval = (element: HTMLElement | null): Promise<void> =>
    new Promise((resolve) => {
      if (!element) {
        resolve();
        return;
      }

      if (typeof gsap === 'undefined') {
        resolve();
        return;
      }

      gsap.killTweensOf(element);
      gsap.fromTo(
        element,
        { autoAlpha: 1, y: 0, scale: 1, height: element.offsetHeight },
        {
          autoAlpha: 0,
          y: -8,
          scale: 0.97,
          height: 0,
          marginTop: 0,
          marginBottom: 0,
          paddingTop: 0,
          paddingBottom: 0,
          duration: 0.32,
          ease: 'power2.inOut',
          onComplete: resolve,
        }
      );
    });

  const createLoadMoreButton = (): HTMLElement => {
    const container = document.createElement('div');
    container.className = 'load-more-container text-center';
    container.style.margin = '12px 0 8px';

    const button = playlistsUtils!.createShowMoreButton();
    button.addEventListener('click', () => {
      visibleTracksCount += pageSize;
      renderTrackPagination();
    });

    const arrowIcon = playlistsUtils!.createChevronDownIcon();

    button.appendChild(arrowIcon);
    container.appendChild(button);
    return container;
  };

  const renderTrackPagination = ({ animate = false }: { animate?: boolean } = {}) => {
    if (!trackList || !trackRecords.length) {
      showEmptyStateIfNeeded();
      return;
    }

    clearNoMatchesState();
    const view = computePlaylistView(trackRecords, state, visibleTracksCount);
    const sorted = view.sorted;

    trackRecords.forEach((record) => {
      record.element.style.display = 'none';
    });

    if (!sorted.length) {
      if (loadMoreContainer) loadMoreContainer.style.display = 'none';
      showNoMatchesState();
      countDisplays.forEach((block) => {
        block.textContent = '0';
      });
      filterMetaBlocks.forEach((block) => {
        block.textContent = 'Найдено: 0 треков';
      });
      return;
    }

    sorted.forEach((record) => {
      trackList.appendChild(record.element);
    });

    const maxVisible = view.maxVisible;
    sorted.forEach((record, idx) => {
      record.element.style.display = idx < maxVisible ? '' : 'none';
      if (idx < maxVisible) {
        record.element.style.opacity = '1';
        record.element.style.transform = 'none';
      }
    });

    if (animate && typeof gsap !== 'undefined') {
      const visibleItems = sorted.slice(0, maxVisible).map((record) => record.element);
      if (visibleItems.length) {
        gsap.killTweensOf(visibleItems);
        gsap.fromTo(
          visibleItems,
          { autoAlpha: 0, y: 14, scale: 0.985 },
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            duration: 0.32,
            stagger: 0.055,
            ease: 'power2.out',
            overwrite: 'auto',
          }
        );
      }
    }

    if (!loadMoreContainer) {
      loadMoreContainer = createLoadMoreButton();
      root.appendChild(loadMoreContainer);
    }

    loadMoreContainer.style.display = maxVisible < sorted.length ? '' : 'none';

    countDisplays.forEach((block) => {
      block.textContent = `${sorted.length}`;
    });
    filterMetaBlocks.forEach((block) => {
      block.textContent = `Показано: ${maxVisible} из ${sorted.length}`;
    });

    syncArtistBioMarquee();
    syncTrackTitleMarquee();
  };

  if (trackList) {
    buildArtistFilterOptions();
    syncControlValues();
    renderTrackPagination({ animate: false });
    window.setTimeout(() => {
      syncArtistBioMarquee();
      syncTrackTitleMarquee();
    }, 100);
    if (!marqueeResizeBound) {
      window.addEventListener('resize', scheduleMarqueeSync);
      marqueeResizeBound = true;
    }
  }

  root.addEventListener(
    'play',
    (event) => {
      const audio = event.target;
      if (!(audio instanceof HTMLAudioElement)) return;

      if (activeAudio && activeAudio !== audio) {
        activeAudio.pause();
      }

      activeAudio = audio;
    },
    true
  );

  root.addEventListener(
    'ended',
    (event) => {
      const audio = event.target;
      if (!(audio instanceof HTMLAudioElement)) return;
      if (activeAudio === audio) activeAudio = null;
    },
    true
  );

  root.addEventListener(
    'pause',
    (event) => {
      const audio = event.target;
      if (!(audio instanceof HTMLAudioElement)) return;
      if (activeAudio === audio) activeAudio = null;
    },
    true
  );

  sortControls.forEach((control) => {
    control.addEventListener('change', () => {
      state.sortMode = control.value || 'new';
      syncControlValues();
      visibleTracksCount = pageSize;
      renderTrackPagination({ animate: false });
      resetStaggerAnimationState();
      markVisibleItemsAsAnimated();
      playlistsUtils?.closeParentOffcanvas?.(control);
    });
  });

  artistControls.forEach((control) => {
    control.addEventListener('change', () => {
      state.artistFilter = control.value || 'all';
      syncControlValues();
      visibleTracksCount = pageSize;
      renderTrackPagination({ animate: false });
      resetStaggerAnimationState();
      markVisibleItemsAsAnimated();
      playlistsUtils?.closeParentOffcanvas?.(control);
    });
  });

  resetFilterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      state.sortMode = 'new';
      state.artistFilter = 'all';
      syncControlValues();
      visibleTracksCount = pageSize;
      renderTrackPagination({ animate: false });
      resetStaggerAnimationState();
      markVisibleItemsAsAnimated();
      showToast('Фильтры сброшены');
      playlistsUtils?.closeParentOffcanvas?.(button);
    });
  });

  titleInputs.forEach((input) => {
    input.addEventListener('input', () => {
      titleInputs.forEach((other) => {
        if (other !== input) other.value = input.value;
      });
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      savePlaylistTitle();
    });
  });

  titleSaveButtons.forEach((button) => {
    button.addEventListener('click', savePlaylistTitle);
  });

  root.addEventListener('click', async (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
      '.remove-favorite-btn'
    );
    if (!button) return;

    const trackItem = button.closest<HTMLElement>('.track-playlist');
    const cardWrapper = button.closest<HTMLElement>('.track-item-playlist');
    if (!trackItem || !cardWrapper) return;

    const trackName = (trackItem.dataset.trackName || '').trim();
    const trackArtist = (trackItem.dataset.trackArtist || '').trim();
    const trackMbid = (trackItem.dataset.trackMbid || '').trim();
    if (!trackName || !trackArtist) return;

    const deletePayload: { name: string; artist: string; mbid?: string } = {
      name: trackName,
      artist: trackArtist,
    };
    if (trackMbid) deletePayload.mbid = trackMbid;

    button.disabled = true;
    try {
      const response = await fetch('/api/playlists/me/tracks/', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers:
          typeof authHeaders === 'function'
            ? authHeaders(true, true)
            : { 'Content-Type': 'application/json' },
        body: JSON.stringify(deletePayload),
      });

      if (!response.ok) {
        throw new Error(`Failed with status ${response.status}`);
      }

      await animateTrackRemoval(cardWrapper);
      const audio = cardWrapper.querySelector('audio');
      if (audio && activeAudio === audio) {
        activeAudio.pause();
        activeAudio = null;
      }
      cardWrapper.remove();
      const removedIndex = trackRecords.findIndex((record) => record.element === cardWrapper);
      if (removedIndex > -1) {
        trackRecords.splice(removedIndex, 1);
      }
      renderTrackPagination({ animate: false });
      showEmptyStateIfNeeded();
      showToast('Трек удалён');
    } catch (error) {
      showToast('Ошибка удаления трека', true);
      button.disabled = false;
    }
  });
});

// CJS-мост: инертен в браузере (module не определён), нужен для CommonJS-загрузки.
// Декларация `module` уже глобальна (favorite-button.ts), повторно не объявляем.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizePlaylistArtist,
    buildTrackRecords,
    computePlaylistView,
  };
}

export {};
