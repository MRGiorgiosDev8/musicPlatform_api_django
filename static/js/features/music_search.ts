/**
 * Поиск музыки на странице поиска.
 * Side-effect модуль: на DOMContentLoaded инициализирует поиск, если
 * <body data-is-search-page="true">. Работает через глобальный Utils,
 * window.Spinners.search, window.createFavoriteButtonWithCheck и fetch.
 * CJS-мост сохранён (см. tests/js/helpers/music_search.js).
 */

import { showToast } from '../UI/toast.ts';

interface MusicSearchTrack {
  name: string;
  artist?: string;
  mbid?: string | null;
  image_url?: string;
  url?: string;
  popularity?: number | string | null;
}

interface MusicSearchState {
  artistFilter?: string;
  popularitySort?: string;
  groupBy?: string;
}

interface MusicSearchFilters {
  popularitySort: string;
  groupBy: string;
  artistFilter: string;
}

const TREND_CACHE_TTL = 10 * 60 * 1000;

// Локальная реализация escapeHtml: глобальное имя `escapeHtml` уже занято
// одноимённым top-level const в static/js/UI/search_autocomplete.ts (глобальный
// скрипт), поэтому внутренняя привязка переименована; в CJS-мосте сохраняется
// исходный ключ `escapeHtml`.
const escapeHtmlText = (unsafe: string | null | undefined): string => {
  return String(unsafe ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

const getCachedTrend = (key: string): unknown => {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const { ts, data } = JSON.parse(raw) as { ts: number; data?: unknown };
    return Date.now() - ts > TREND_CACHE_TTL ? null : data;
  } catch {
    return null;
  }
};

const setCachedTrend = (key: string, data: unknown): void => {
  localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
};

const hidePopular = (): void => {
  const popular = document.getElementById('popular-block');
  if (popular) popular.style.display = 'none';
};

const showPopular = (): void => {
  const popular = document.getElementById('popular-block');
  if (popular) popular.style.display = '';
};

const parsePopularity = (value: unknown): number => {
  if (typeof value === 'number') return value;
  const cleaned = String(value ?? '').replace(/[^\d]/g, '');
  return cleaned ? Number(cleaned) : 0;
};

const getTrackPopularity = (track: MusicSearchTrack | null | undefined): number => {
  return parsePopularity(track?.popularity);
};

const normalizeArtist = (track: { artist?: string } | null | undefined): string => {
  const artist = String(track?.artist ?? '').trim();
  return artist || 'Unknown artist';
};

const prepareTracks = (
  tracks: MusicSearchTrack[],
  state: MusicSearchState | null | undefined
): MusicSearchTrack[] => {
  const safeTracks = Array.isArray(tracks) ? tracks : [];
  const safeState = state || {};
  const artistFilter = safeState.artistFilter || 'all';
  const popularitySort = safeState.popularitySort || 'default';

  const filtered = safeTracks.filter((track) => {
    if (artistFilter === 'all') return true;
    return normalizeArtist(track).toLowerCase() === artistFilter;
  });

  if (popularitySort === 'default') return filtered;

  return [...filtered].sort((a, b) => {
    const aPopularity = getTrackPopularity(a);
    const bPopularity = getTrackPopularity(b);
    return popularitySort === 'asc' ? aPopularity - bPopularity : bPopularity - aPopularity;
  });
};

const setupMusicSearch = (): void => {
  const searchForm = document.querySelector('.form-search');
  const searchInput = document.querySelector('.input-search') as HTMLInputElement | null;
  if (!searchForm || !searchInput) return;

  const isSearchPage = document.body?.dataset?.isSearchPage === 'true';
  if (!isSearchPage) return;

  const isAuthenticated = document.body?.dataset?.isAuthenticated === 'true';
  const navbarCollapse = document.getElementById('navbarNav');
  const navbarToggler = document.querySelector('.hamburger.hamburger--elastic');
  const resultsContainer = document.getElementById('searchResults') as HTMLElement | null;
  const searchLoader = document.getElementById('searchLoader');
  const searchBreadcrumb = document.getElementById('search-breadcrumb');
  const searchFilterPanel = document.getElementById('search-filter-panel');
  const searchFilterTrigger = document.querySelector<HTMLElement>(
    '.playlist-filter-mobile-trigger'
  );
  if (!resultsContainer) return;

  if (searchLoader && searchBreadcrumb) {
    searchBreadcrumb.insertAdjacentElement('afterend', searchLoader);
  }

  const popularitySortControls = Array.from(
    document.querySelectorAll<HTMLSelectElement>('[data-search-popularity-sort]')
  );
  const groupByControls = Array.from(
    document.querySelectorAll<HTMLSelectElement>('[data-search-group-by]')
  );
  const artistFilterControls = Array.from(
    document.querySelectorAll<HTMLSelectElement>('[data-search-artist-filter]')
  );
  const resetFilterButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-search-reset-filters]')
  );
  const resetSearchButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-search-reset-query]')
  );

  const searchSpinnerControls = (
    window as unknown as {
      Spinners?: { search?: { show?: () => void; hide?: () => void } };
    }
  ).Spinners?.search;
  const showLoader = () => searchSpinnerControls?.show?.();
  const hideLoader = () => searchSpinnerControls?.hide?.();

  const tracksPerPage = 6;
  let currentPage = 1;
  let totalPages = 1;
  let allTracks: MusicSearchTrack[] = [];
  let renderVersion = 0;
  let resultsList: HTMLElement | null = null;
  let currentQuery = '';
  let marqueeResizeRafId: number | null = null;
  let marqueeResizeBound = false;

  const prepareSearchFilters = (): void => {
    [searchFilterPanel, searchFilterTrigger].forEach((el) => {
      if (!el) return;
      el.classList.remove('pre-animation');
      el.classList.add('is-search-hidden');
    });
  };

  const showSearchFilters = (): void => {
    [searchFilterPanel, searchFilterTrigger].forEach((el) => {
      if (!el) return;
      el.classList.remove('is-search-hidden');
      el.classList.remove('pre-animation');
      void el.offsetWidth;
      el.classList.add('pre-animation');
    });
  };

  const hideSearchFilters = (): void => {
    [searchFilterPanel, searchFilterTrigger].forEach((el) => {
      if (!el) return;
      el.classList.add('is-search-hidden');
    });
  };

  const state: MusicSearchFilters = {
    popularitySort: 'desc',
    groupBy: 'none',
    artistFilter: 'all',
  };

  const syncControlValues = (): void => {
    popularitySortControls.forEach((control) => {
      control.value = state.popularitySort;
    });
    groupByControls.forEach((control) => {
      control.value = state.groupBy;
    });
    artistFilterControls.forEach((control) => {
      control.value = state.artistFilter;
    });
  };

  const populateArtistFilterOptions = (): void => {
    const artists = Array.from(new Set(allTracks.map((track) => normalizeArtist(track)))).sort(
      (a, b) => a.localeCompare(b, 'ru')
    );

    artistFilterControls.forEach((control) => {
      control.replaceChildren();
      const allOption = document.createElement('option');
      allOption.value = 'all';
      allOption.textContent = 'Все артисты';
      control.appendChild(allOption);

      artists.forEach((artist) => {
        const option = document.createElement('option');
        option.value = artist.toLowerCase();
        option.textContent = artist;
        control.appendChild(option);
      });
    });

    const hasSelectedArtist = artists.some((artist) => artist.toLowerCase() === state.artistFilter);
    if (state.artistFilter !== 'all' && !hasSelectedArtist) {
      state.artistFilter = 'all';
    }
    syncControlValues();
  };

  const getPreparedTracks = (): MusicSearchTrack[] => {
    return prepareTracks(allTracks, state);
  };

  const ensureResultsList = (): HTMLElement => {
    if (resultsList && resultsContainer.contains(resultsList)) return resultsList;
    resultsList = document.createElement('ul');
    resultsList.className = 'track-list list-unstyled p-0 m-0 search-track-list';
    resultsContainer.appendChild(resultsList);
    return resultsList;
  };

  const createArtistBioButton = (artistName: string, extraClassName = ''): HTMLButtonElement => {
    const safeArtistName = normalizeArtist({ artist: artistName });
    const artistButton = document.createElement('button');
    artistButton.type = 'button';
    artistButton.className =
      `artist-bio-trigger js-artist-bio-trigger color-dark ${extraClassName}`.trim();
    artistButton.dataset.artistName = safeArtistName;

    const artistTrack = document.createElement('span');
    artistTrack.className = 'artist-bio-trigger-track';

    const artistText = document.createElement('span');
    artistText.className = 'artist-bio-trigger-text';
    artistText.textContent = safeArtistName;

    const artistTextClone = document.createElement('span');
    artistTextClone.className = 'artist-bio-trigger-text artist-bio-trigger-text-clone';
    artistTextClone.textContent = safeArtistName;
    artistTextClone.setAttribute('aria-hidden', 'true');

    artistTrack.append(artistText, artistTextClone);
    artistButton.appendChild(artistTrack);
    return artistButton;
  };

  const syncArtistBioMarquee = (): void => {
    if (typeof Utils === 'undefined' || typeof Utils.syncInfiniteMarquee !== 'function') return;
    Utils.syncInfiniteMarquee({
      container: resultsContainer as unknown as Document,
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

  const syncSearchSummaryMarquee = (): void => {
    if (typeof Utils === 'undefined' || typeof Utils.syncInfiniteMarquee !== 'function') return;
    Utils.syncInfiniteMarquee({
      container: resultsContainer as unknown as Document,
      targetSelector: '.search-results-summary-query',
      trackSelector: '.search-results-summary-query-track',
      textSelector: '.search-results-summary-query-text',
      distanceVar: '--search-summary-marquee-distance',
      durationVar: '--search-summary-marquee-duration',
      gapVar: '--search-summary-marquee-gap',
      gap: 16,
      overflowThreshold: 8,
      minDuration: 4,
      maxDuration: 12,
      speed: 40,
    });
  };

  const syncTrackTitleMarquee = (): void => {
    if (typeof Utils === 'undefined' || typeof Utils.syncInfiniteMarquee !== 'function') return;
    Utils.syncInfiniteMarquee({
      container: resultsContainer as unknown as Document,
      targetSelector: '.track-title',
      trackSelector: '.track-title-track',
      textSelector: '.track-title-text',
      distanceVar: '--playlist-track-title-marquee-distance',
      durationVar: '--playlist-track-title-marquee-duration',
      gapVar: '--playlist-track-title-marquee-gap',
      gap: 16,
      overflowThreshold: 8,
      minDuration: 4,
      maxDuration: 12,
      speed: 40,
    });
  };

  const scheduleArtistBioMarqueeSync = (): void => {
    if (marqueeResizeRafId) {
      window.cancelAnimationFrame(marqueeResizeRafId);
    }
    marqueeResizeRafId = window.requestAnimationFrame(() => {
      marqueeResizeRafId = null;
      syncArtistBioMarquee();
      syncSearchSummaryMarquee();
      syncTrackTitleMarquee();
    });
  };

  const resetSearchState = (): void => {
    allTracks = [];
    currentPage = 1;
    totalPages = 1;
    resultsList = null;
    currentQuery = '';
    resultsContainer.replaceChildren();
  };

  const clearSearch = (): void => {
    const searchPageUrl = searchForm.getAttribute('action') || '/';
    window.location.assign(searchPageUrl);
  };

  const buildResultsSummary = (filteredCount: number): HTMLElement => {
    const summary = document.createElement('div');
    summary.className =
      'search-results-summary d-flex flex-wrap align-items-center justify-content-between gap-2';

    const meta = document.createElement('div');
    meta.className = 'search-results-summary-meta small text-dark';
    const queryLabel = currentQuery ? `"${escapeHtmlText(currentQuery)}"` : '—';

    const searchIcon = document.createElement('i');
    searchIcon.className = 'bi bi-search text-danger me-2';
    searchIcon.style.fontSize = '0.875rem';

    const labelText = document.createElement('span');
    labelText.textContent = 'Запрос: ';
    labelText.className = 'text-dark';

    const queryText = document.createElement('strong');
    queryText.textContent = queryLabel;
    queryText.className = 'text-danger';

    const queryMarquee = document.createElement('span');
    queryMarquee.className = 'search-results-summary-query text-danger';

    const queryTrack = document.createElement('span');
    queryTrack.className = 'search-results-summary-query-track';

    const queryTextNode = document.createElement('span');
    queryTextNode.className = 'search-results-summary-query-text';
    queryTextNode.appendChild(queryText);

    const queryTextClone = queryTextNode.cloneNode(true) as HTMLSpanElement;
    queryTextClone.className =
      'search-results-summary-query-text search-results-summary-query-text-clone';
    queryTextClone.setAttribute('aria-hidden', 'true');

    queryTrack.append(queryTextNode, queryTextClone);
    queryMarquee.appendChild(queryTrack);
    meta.append(searchIcon, labelText, queryMarquee);

    const clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'btn btn-sm btn-danger';
    clearButton.textContent = 'Очистить поиск';
    clearButton.addEventListener('click', clearSearch);

    summary.append(meta, clearButton);
    return summary;
  };

  const createFavoriteControl = async (
    track: MusicSearchTrack,
    hasAudioPreviewAvailable = true
  ): Promise<HTMLDivElement> => {
    const container = document.createElement('div');
    container.className = 'd-flex align-items-center search-track-favorite';
    if (!hasAudioPreviewAvailable) return container;

    const createFavoriteButtonWithCheck = (
      window as unknown as {
        createFavoriteButtonWithCheck?: (
          trackName: string | undefined,
          artistName: string | undefined,
          mbid: string | null
        ) => Promise<HTMLElement>;
      }
    ).createFavoriteButtonWithCheck;

    if (!isAuthenticated || typeof createFavoriteButtonWithCheck !== 'function') {
      return container;
    }

    try {
      const favoriteButton = await createFavoriteButtonWithCheck(
        track.name,
        track.artist,
        track.mbid || null
      );
      const syncFavoriteVisualState = () => {
        const isActive = favoriteButton.getAttribute('aria-pressed') === 'true';
        const icon = favoriteButton.querySelector<HTMLElement>('i');
        if (icon) {
          icon.className = 'bi bi-heart-fill';
          icon.style.fontSize = isActive ? '1.1rem' : '1.4rem';
          icon.style.lineHeight = '34px';
          icon.style.display = 'inline-block';
          icon.style.verticalAlign = 'middle';
          icon.style.margin = '0';
        }

        if (isActive) {
          favoriteButton.style.background = '#dc3545';
          favoriteButton.style.color = '#ffffff';
        } else {
          favoriteButton.style.background = 'transparent';
          favoriteButton.style.color = 'rgba(220, 53, 69, 0.72)';
        }

        favoriteButton.style.border = 'none';
        favoriteButton.style.borderRadius = '50%';
        favoriteButton.style.width = '33px';
        favoriteButton.style.height = '33px';
        favoriteButton.style.padding = '0';
        favoriteButton.style.textAlign = 'center';
        favoriteButton.style.paddingTop = '3px';
      };

      const applyIconOnlyStyle = () => {
        favoriteButton.className = 'favorite-icon-btn';
        favoriteButton.style.boxShadow = 'none';
        favoriteButton.style.minWidth = '34px';
        favoriteButton.style.lineHeight = '1';
        favoriteButton.style.display = 'inline-flex';
        favoriteButton.style.alignItems = 'center';
        favoriteButton.style.justifyContent = 'center';
        favoriteButton.style.boxSizing = 'border-box';
        favoriteButton.style.flexShrink = '0';
        favoriteButton.style.aspectRatio = '1 / 1';
        favoriteButton.style.cursor = 'pointer';
        favoriteButton.style.outline = 'none';
        favoriteButton.style.transition = 'background-color 0.2s ease, color 0.2s ease';
        syncFavoriteVisualState();
      };

      applyIconOnlyStyle();
      const styleSyncObserver = new MutationObserver(() => applyIconOnlyStyle());
      styleSyncObserver.observe(favoriteButton, {
        attributes: true,
        attributeFilter: ['aria-pressed'],
        childList: true,
        subtree: true,
      });

      favoriteButton.addEventListener('mouseenter', () => {
        const isActive = favoriteButton.getAttribute('aria-pressed') === 'true';
        if (!isActive) favoriteButton.style.color = 'rgba(220, 53, 69, 0.95)';
      });
      favoriteButton.addEventListener('mouseleave', () => {
        const isActive = favoriteButton.getAttribute('aria-pressed') === 'true';
        if (!isActive) favoriteButton.style.color = 'rgba(220, 53, 69, 0.72)';
      });

      container.appendChild(favoriteButton);
    } catch (error) {
      console.error('Favorite button init error:', error);
    }

    return container;
  };

  const createLoadMoreButton = (): HTMLElement => {
    const loadMoreContainer = document.createElement('div');
    loadMoreContainer.className = 'load-more-container';
    loadMoreContainer.style.textAlign = 'center';
    loadMoreContainer.style.margin = '20px 0';

    const loadMoreButton = Utils.createShowMoreButton();
    loadMoreButton.addEventListener('click', async () => {
      currentPage += 1;
      await displayResults();
    });

    const arrowIcon = Utils.createChevronDownIcon();

    loadMoreButton.appendChild(arrowIcon);
    loadMoreButton.disabled = currentPage >= totalPages;
    loadMoreContainer.appendChild(loadMoreButton);
    return loadMoreContainer;
  };

  const renderTrackCard = async (
    track: MusicSearchTrack,
    currentRenderVersion: number
  ): Promise<HTMLElement | null> => {
    const trackItemWrapper = document.createElement('li');
    trackItemWrapper.className = 'track-item-playlist search-track-item';

    const trackItem = document.createElement('div');
    trackItem.className = 'track-playlist search-track-row';

    const img = document.createElement('img');
    img.src = track.image_url as string;
    img.alt = escapeHtmlText(track.name);
    img.className = 'track-image search-track-image shadow-sm img-fluid';
    img.loading = 'lazy';

    const trackMeta = document.createElement('div');
    trackMeta.className = 'track-meta';

    const h5 = document.createElement('h5');
    h5.className = 'track-title search-track-title text-start';
    h5.style.whiteSpace = 'nowrap';
    h5.style.minWidth = '0';
    h5.style.maxWidth = '100%';
    h5.style.flex = '1 1 0%';
    h5.style.overflow = 'hidden';

    const titleTrack = document.createElement('span');
    titleTrack.className = 'track-title-track';
    titleTrack.style.whiteSpace = 'nowrap';
    titleTrack.style.flexWrap = 'nowrap';

    const titleText = document.createElement('span');
    titleText.className = 'track-title-text';
    titleText.style.whiteSpace = 'nowrap';
    titleText.style.flex = '0 0 auto';
    titleText.textContent = track.name;

    const titleTextClone = titleText.cloneNode(true) as HTMLSpanElement;
    titleTextClone.className = 'track-title-text track-title-text-clone';
    titleTextClone.style.whiteSpace = 'nowrap';
    titleTextClone.style.flex = '0 0 auto';
    titleTextClone.setAttribute('aria-hidden', 'true');

    titleTrack.append(titleText, titleTextClone);
    h5.appendChild(titleTrack);

    const pArtist = document.createElement('p');
    pArtist.className = 'track-artist';

    const artistLabel = document.createElement('span');
    artistLabel.className = 'track-artist-label';
    artistLabel.textContent = 'Артист:';

    const artistButton = createArtistBioButton(normalizeArtist(track));
    pArtist.append(artistLabel, document.createTextNode(' '), artistButton);

    const pPopularity = document.createElement('p');
    pPopularity.className = 'track-popularity mb-0 small text-muted';
    const popularityValue = Number(getTrackPopularity(track) || 0);
    pPopularity.textContent = `Popularity: ${popularityValue.toLocaleString('ru-RU')}`;

    const hasAudio = Utils.hasAudioPreview(track.url);
    const favoriteControl = await createFavoriteControl(track, hasAudio);
    if (currentRenderVersion !== renderVersion) return null;

    const titleRow = document.createElement('div');
    titleRow.className =
      'd-flex align-items-center justify-content-between gap-2 search-track-title-row';
    titleRow.style.flexWrap = 'nowrap';
    titleRow.append(h5);

    const popularityRow = document.createElement('div');
    popularityRow.className = 'search-track-popularity-row d-flex align-items-center gap-2';
    popularityRow.append(pPopularity, favoriteControl);

    trackMeta.append(titleRow, pArtist, popularityRow);

    const trackPlayer = document.createElement('div');
    trackPlayer.className = 'track-player search-track-player';
    if (hasAudio) {
      const previewMount = document.createElement('div');
      previewMount.className = 'audio-preview-mount';
      previewMount.dataset.audioPreviewUrl = track.url as string;
      trackPlayer.appendChild(previewMount);
    } else {
      const noPreview = document.createElement('div');
      noPreview.className = Utils.getNoPreviewBadgeClasses();
      noPreview.textContent = 'Превью недоступно';
      trackPlayer.appendChild(noPreview);
    }

    trackItem.append(img, trackMeta, trackPlayer);
    trackItemWrapper.appendChild(trackItem);
    return trackItemWrapper;
  };

  const displayResults = async (): Promise<void> => {
    const currentRenderVersion = ++renderVersion;
    hidePopular();

    if (currentPage === 1) {
      resultsContainer.replaceChildren();
      resultsList = null;
    }

    const preparedTracks = getPreparedTracks();
    totalPages = Math.max(1, Math.ceil(preparedTracks.length / tracksPerPage));

    if (currentPage === 1) {
      const summary = buildResultsSummary(preparedTracks.length);
      resultsContainer.appendChild(summary);
      const filterTriggerWrap = searchFilterTrigger?.closest<HTMLElement>(
        '.search-mobile-filter-wrap'
      );
      if (filterTriggerWrap) {
        summary.insertAdjacentElement('afterend', filterTriggerWrap);
      }
    }

    if (!preparedTracks.length) {
      hideSearchFilters();
      resultsContainer.insertAdjacentHTML(
        'beforeend',
        `
        <div class="text-center">
          <div class="alert alert-dark mt-5 alert-log d-inline-block">
            <i class="fas fa-info-circle"></i>
            По запросу "${escapeHtmlText(currentQuery || searchInput.value.trim())}" ничего не найдено
          </div>
        </div>
        `
      );
      syncSearchSummaryMarquee();
      window.setTimeout(syncSearchSummaryMarquee, 120);
      return;
    }

    if (currentPage === 1) {
      showSearchFilters();
    }

    const listRoot = ensureResultsList();
    const startIndex = (currentPage - 1) * tracksPerPage;
    const pageTracks = preparedTracks.slice(startIndex, startIndex + tracksPerPage);

    let lastArtist = '';
    for (const track of pageTracks) {
      const artist = normalizeArtist(track);
      if (state.groupBy === 'artist' && artist !== lastArtist) {
        const groupHeader = document.createElement('li');
        groupHeader.className = 'search-group-title';
        const groupArtistButton = createArtistBioButton(artist, 'fw-semibold');
        groupHeader.appendChild(groupArtistButton);
        listRoot.appendChild(groupHeader);
        lastArtist = artist;
      }

      const trackCard = await renderTrackCard(track, currentRenderVersion);
      if (currentRenderVersion !== renderVersion || !trackCard) return;
      listRoot.appendChild(trackCard);
    }

    const oldButton = resultsContainer.querySelector('.load-more-container');
    if (oldButton) oldButton.remove();
    if (currentPage < totalPages) {
      resultsContainer.appendChild(createLoadMoreButton());
    }

    if (typeof Utils !== 'undefined' && typeof Utils.initAudioPreviews === 'function') {
      Utils.initAudioPreviews(resultsContainer as unknown as Document);
    }
    syncArtistBioMarquee();
    syncSearchSummaryMarquee();
    syncTrackTitleMarquee();
    window.setTimeout(() => {
      syncArtistBioMarquee();
      syncSearchSummaryMarquee();
      syncTrackTitleMarquee();
    }, 120);
  };

  const closeMobileNavbar = (): void => {
    if (!navbarCollapse) return;
    if (typeof bootstrap !== 'undefined' && bootstrap.Collapse) {
      const collapseInstance = bootstrap.Collapse.getOrCreateInstance(navbarCollapse);
      // `.is-active` на гамбургере снимает обработчик hide.bs.collapse.
      collapseInstance.hide();
    } else {
      navbarCollapse.classList.remove('show');
      if (navbarToggler) {
        navbarToggler.classList.remove('is-active');
        navbarToggler.setAttribute('aria-expanded', 'false');
      }
    }
  };

  const runSearch = async (query: string): Promise<void> => {
    if (!query) return;
    currentQuery = query;
    currentPage = 1;
    resultsList = null;
    resultsContainer.replaceChildren();
    showLoader();

    const cacheKey = `music_search_${query}`;
    const cached = getCachedTrend(cacheKey);
    if (cached) {
      allTracks = cached as MusicSearchTrack[];
      populateArtistFilterOptions();
      hideLoader();
      await displayResults();
      return;
    }

    try {
      const response = await fetch(`/music_api/search/?q=${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error('Server error');
      const data = await response.json();
      allTracks = Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : [];
      setCachedTrend(cacheKey, allTracks);
      populateArtistFilterOptions();
      await displayResults();
    } catch (error) {
      console.error('Search Error:', error);
      resultsContainer.insertAdjacentHTML(
        'beforeend',
        `
        <div class="text-center">
          <div class="alert alert-danger alert-log mt-4 d-inline-block">
            <i class="fas fa-exclamation-triangle"></i>
            Произошла ошибка при поиске музыки
          </div>
        </div>
        `
      );
    } finally {
      hideLoader();
    }
  };

  searchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = searchInput.value.trim();
    if (!query) {
      const searchPageUrl = searchForm.getAttribute('action') || '/';
      window.location.assign(searchPageUrl);
      return;
    }
    closeMobileNavbar();
    await runSearch(query);
  });

  searchInput.addEventListener('input', () => {
    if (!searchInput.value.trim()) {
      const searchPageUrl = searchForm.getAttribute('action') || '/';
      window.location.assign(searchPageUrl);
    }
  });

  popularitySortControls.forEach((control) => {
    control.addEventListener('change', async () => {
      state.popularitySort = control.value || 'default';
      syncControlValues();
      currentPage = 1;
      if (currentQuery) await displayResults();
      Utils?.closeParentOffcanvas?.(control);
    });
  });

  groupByControls.forEach((control) => {
    control.addEventListener('change', async () => {
      state.groupBy = control.value || 'none';
      syncControlValues();
      currentPage = 1;
      if (currentQuery) await displayResults();
      Utils?.closeParentOffcanvas?.(control);
    });
  });

  artistFilterControls.forEach((control) => {
    control.addEventListener('change', async () => {
      state.artistFilter = control.value || 'all';
      syncControlValues();
      currentPage = 1;
      if (currentQuery) await displayResults();
      Utils?.closeParentOffcanvas?.(control);
    });
  });

  resetFilterButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      state.popularitySort = 'desc';
      state.groupBy = 'none';
      state.artistFilter = 'all';
      syncControlValues();
      currentPage = 1;
      if (currentQuery) await displayResults();
      showToast('Фильтры сброшены');
      Utils?.closeParentOffcanvas?.(button);
    });
  });

  resetSearchButtons.forEach((button) => {
    button.addEventListener('click', clearSearch);
  });

  syncControlValues();
  prepareSearchFilters();
  if (!marqueeResizeBound) {
    window.addEventListener('resize', scheduleArtistBioMarqueeSync);
    marqueeResizeBound = true;
  }

  const initialQuery = new URLSearchParams(window.location.search).get('q');
  if (initialQuery) {
    searchInput.value = initialQuery;
    runSearch(initialQuery);
  }
};

document.addEventListener('DOMContentLoaded', setupMusicSearch);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TREND_CACHE_TTL,
    escapeHtml: escapeHtmlText,
    getCachedTrend,
    setCachedTrend,
    parsePopularity,
    getTrackPopularity,
    normalizeArtist,
    prepareTracks,
  };
}

export {};
