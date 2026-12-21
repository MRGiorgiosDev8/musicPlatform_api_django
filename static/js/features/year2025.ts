/**
 * Чарт «Год 2025» на главной странице.
 * Side-effect модуль: на DOMContentLoaded инициализирует жанровые кнопки,
 * аудио-контролы и загружает треки через глобальный Utils.
 * CJS-мост сохранён без изменений (см. tests/js/helpers/year2025.js).
 */

interface YearTrack {
  name: string;
  artist?: string;
  url?: string;
  image_url?: string;
  mbid?: string;
  popularity?: number | string;
}

interface YearChartResponse {
  tracks?: YearTrack[];
}

const buildYearChartUrl = (baseUrl: string, genre: string = ''): string =>
  genre ? `${baseUrl}?genre=${encodeURIComponent(genre)}` : baseUrl;

const extractYearTracks = (data: YearChartResponse | null | undefined): YearTrack[] => {
  if (!data || typeof data !== 'object') {
    throw new Error('Неверный формат ответа сервера');
  }
  return Array.isArray(data.tracks) ? data.tracks : [];
};

const hasAudioPreview = (url: string | undefined | null): boolean => {
  if (typeof Utils !== 'undefined' && typeof Utils.hasAudioPreview === 'function') {
    return Utils.hasAudioPreview(url);
  }
  return Boolean(url && /\.(mp3|m4a)(\?.*)?$/i.test(url));
};

const resolveTrackPopularity = (track: YearTrack): string | number => {
  const popularity = track?.popularity;
  if (popularity !== undefined && popularity !== null && popularity !== '') {
    return String(popularity);
  }
  return 0;
};

const Year2025App = {
  URL: '/music_api/apple-chart/',
  cache: {},
  activeAudio: null as HTMLAudioElement | null,
  audioControlsInitialized: false,
  renderVersion: 0,
  isAuthenticated: false,
  marqueeResizeRafId: null as number | null,
  marqueeResizeBound: false,

  shouldEnableDesktopTooltips(): boolean {
    return Boolean(
      window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches
    );
  },

  init(): void {
    this.isAuthenticated = document.body?.dataset?.isAuthenticated === 'true';
    Utils.initGenreButtons('year-genre-container', (genre: string) => this.load(genre), true);
    this.initAudioControls();
    if (!this.marqueeResizeBound) {
      window.addEventListener('resize', () => this.scheduleTitleMarqueeSync());
      this.marqueeResizeBound = true;
    }
    this.load();
  },

  scheduleTitleMarqueeSync(): void {
    if (this.marqueeResizeRafId) {
      window.cancelAnimationFrame(this.marqueeResizeRafId);
    }
    this.marqueeResizeRafId = window.requestAnimationFrame(() => {
      this.marqueeResizeRafId = null;
      this.syncTitleMarquee();
      this.syncArtistBioMarquee();
    });
  },

  syncTitleMarquee(
    container: HTMLElement | null = document.getElementById('year2025-container')
  ): void {
    if (
      !container ||
      typeof Utils === 'undefined' ||
      typeof Utils.syncInfiniteMarquee !== 'function'
    ) {
      return;
    }
    Utils.syncInfiniteMarquee({
      container: container as unknown as Document,
      targetSelector: '.year-track-title',
      trackSelector: '.year-track-title-track',
      textSelector: '.year-track-title-text',
      distanceVar: '--year-title-marquee-distance',
      durationVar: '--year-title-marquee-duration',
      gapVar: '--year-title-marquee-gap',
      gap: 18,
      overflowThreshold: 8,
      minDuration: 4,
      maxDuration: 12,
      speed: 40,
    });
  },

  syncArtistBioMarquee(
    container: HTMLElement | null = document.getElementById('year2025-container')
  ): void {
    if (
      !container ||
      typeof Utils === 'undefined' ||
      typeof Utils.syncInfiniteMarquee !== 'function'
    ) {
      return;
    }
    Utils.syncInfiniteMarquee({
      container: container as unknown as Document,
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
  },

  async createFavoriteControl(
    track: YearTrack,
    hasAudioPreviewAvailable = true
  ): Promise<HTMLDivElement> {
    const container = document.createElement('div');
    container.className = 'd-flex align-items-center';

    const createFavoriteButtonWithCheck = (
      window as unknown as {
        createFavoriteButtonWithCheck?: (
          trackName: string,
          artistName: string,
          mbid: string | null
        ) => Promise<HTMLElement>;
      }
    ).createFavoriteButtonWithCheck;

    if (!hasAudioPreviewAvailable) return container;
    if (!this.isAuthenticated) return container;
    if (typeof createFavoriteButtonWithCheck !== 'function') return container;
    if (!track?.name || !track?.artist) return container;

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
          icon.style.fontSize = isActive ? '1.0rem' : '1.2rem';
          icon.style.lineHeight = '1';
        }

        favoriteButton.style.background = isActive ? '#dc3545' : 'transparent';
        favoriteButton.style.border = 'none';
        favoriteButton.style.color = isActive ? '#fff' : 'rgba(220, 53, 69, 0.72)';
        favoriteButton.style.borderRadius = '50%';
        favoriteButton.style.width = '31px';
        favoriteButton.style.height = '31px';
        favoriteButton.style.padding = '0';
        favoriteButton.style.paddingTop = '3px';
        favoriteButton.style.display = 'inline-flex';
        favoriteButton.style.alignItems = 'center';
        favoriteButton.style.justifyContent = 'center';
        favoriteButton.style.boxShadow = 'none';
      };

      favoriteButton.className = 'favorite-icon-btn';
      favoriteButton.style.minWidth = '31px';
      favoriteButton.style.flexShrink = '0';
      favoriteButton.style.transition = 'background-color 0.2s ease, color 0.2s ease';

      syncFavoriteVisualState();

      const styleSyncObserver = new MutationObserver(() => {
        syncFavoriteVisualState();
      });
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
      console.error('Year2025 favorite button init error:', error);
    }

    return container;
  },

  async render(list: YearTrack[]): Promise<void> {
    const currentRenderVersion = ++this.renderVersion;
    const container = document.getElementById('year2025-container') as HTMLElement;
    if (!list.length) {
      Utils.renderEmpty('year2025-container');
      return;
    }

    container.replaceChildren();

    const fragment = document.createDocumentFragment();
    let rank = 0;

    for (const t of list) {
      if (currentRenderVersion !== this.renderVersion) return;
      const col = document.createElement('div');
      col.className = 'col';

      const cover =
        t.image_url && t.image_url !== '/static/images/default.svg'
          ? t.image_url
          : '/static/images/default.svg';

      const card = document.createElement('div');
      card.className = 'card h-100 rounded-sm card-year year-track-card';

      const img = document.createElement('img');
      img.src = cover;
      img.alt = t.name;
      img.loading = 'lazy';
      img.className = 'card-img-top shadow year-track-image';
      img.onerror = () => {
        img.src = '/static/images/default.svg';
      };

      const hasAudio = hasAudioPreview(t.url);
      if (!hasAudio) continue;

      rank += 1;

      const rankBadge = document.createElement('span');
      rankBadge.className = 'trending-card-rank';
      rankBadge.textContent = `#${String(rank).padStart(2, '0')}`;
      rankBadge.setAttribute('aria-label', `Место ${rank}`);

      const media = document.createElement('div');
      media.className = 'year-track-media';
      media.append(img, rankBadge);

      const cardBody = document.createElement('div');
      cardBody.className = 'card-body year-track-body';

      const metaWrap = document.createElement('div');
      metaWrap.className = 'year-track-meta';

      const meta = document.createElement('div');
      meta.className = 'trending-card-meta';

      const kicker = document.createElement('span');
      kicker.className = 'trending-card-kicker';
      kicker.textContent = 'Top track';

      const title = document.createElement('h6');
      title.className = 'card-title mb-2 year-track-title flex-grow-1';
      title.setAttribute('title', t.name);

      const titleTrack = document.createElement('span');
      titleTrack.className = 'year-track-title-track';

      const titleText = document.createElement('span');
      titleText.className = 'year-track-title-text';
      titleText.textContent = t.name;

      const titleTextClone = document.createElement('span');
      titleTextClone.className = 'year-track-title-text year-track-title-text-clone';
      titleTextClone.textContent = t.name;
      titleTextClone.setAttribute('aria-hidden', 'true');

      titleTrack.append(titleText, titleTextClone);
      title.appendChild(titleTrack);

      if (
        this.shouldEnableDesktopTooltips() &&
        typeof bootstrap !== 'undefined' &&
        bootstrap.Tooltip
      ) {
        new bootstrap.Tooltip(title);
      }

      const favoriteControl = await this.createFavoriteControl(t, hasAudio);
      if (currentRenderVersion !== this.renderVersion) return;

      const liveBadge = document.createElement('span');
      liveBadge.className = 'trending-card-badge';
      liveBadge.setAttribute('aria-hidden', 'true');

      const liveBadgeIcon = document.createElement('i');
      liveBadgeIcon.className = 'bi bi-broadcast';

      const liveBadgeText = document.createElement('span');
      liveBadgeText.textContent = 'Live';

      liveBadge.append(liveBadgeIcon, liveBadgeText);
      meta.append(kicker, title);

      const actions = document.createElement('div');
      actions.className = 'd-flex align-items-center gap-1';
      actions.append(liveBadge, favoriteControl);

      const titleRow = document.createElement('div');
      titleRow.className = 'd-flex align-items-start justify-content-between gap-2 mb-1';
      titleRow.append(meta, actions);

      const artistName = t.artist || 'Unknown artist';
      img.classList.add('js-artist-bio-image-trigger');
      img.dataset.artistName = artistName;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', `Открыть биографию артиста ${artistName}`);
      img.tabIndex = 0;

      const artistP = document.createElement('p');
      artistP.className = 'card-text small mb-2 year-track-artist';
      artistP.style.borderLeft = '3px solid rgba(255, 13, 0, 0.73)';
      artistP.style.borderRadius = '3px';
      artistP.style.paddingLeft = '4px';
      const artistLabel = document.createElement('span');
      artistLabel.textContent = 'Артист: ';

      const artistButton = document.createElement('button');
      artistButton.type = 'button';
      artistButton.className = 'artist-bio-trigger js-artist-bio-trigger color-dark fw-medium';
      artistButton.dataset.artistName = artistName;
      artistButton.setAttribute('data-bs-toggle', 'tooltip');
      artistButton.setAttribute('data-bs-placement', 'top');
      artistButton.setAttribute('data-bs-title', artistName);

      const artistTrack = document.createElement('span');
      artistTrack.className = 'artist-bio-trigger-track';

      const artistText = document.createElement('span');
      artistText.className = 'artist-bio-trigger-text';
      artistText.textContent = artistName;

      const artistTextClone = document.createElement('span');
      artistTextClone.className = 'artist-bio-trigger-text artist-bio-trigger-text-clone';
      artistTextClone.textContent = artistName;
      artistTextClone.setAttribute('aria-hidden', 'true');

      artistTrack.append(artistText, artistTextClone);
      artistButton.appendChild(artistTrack);
      artistP.append(artistLabel, artistButton);
      if (
        this.shouldEnableDesktopTooltips() &&
        typeof bootstrap !== 'undefined' &&
        bootstrap.Tooltip
      ) {
        new bootstrap.Tooltip(artistButton);
      }

      metaWrap.appendChild(titleRow);
      metaWrap.appendChild(artistP);

      cardBody.appendChild(metaWrap);

      const previewMount = document.createElement('div');
      previewMount.className = 'audio-preview-mount year-track-audio';
      previewMount.dataset.audioPreviewUrl = t.url as string;
      cardBody.appendChild(previewMount);

      card.appendChild(media);
      card.appendChild(cardBody);
      col.appendChild(card);
      fragment.appendChild(col);
    }

    container.appendChild(fragment);

    if (typeof Utils !== 'undefined' && typeof Utils.initAudioPreviews === 'function') {
      Utils.initAudioPreviews(container as unknown as Document);
    }
    this.syncTitleMarquee(container);
    this.syncArtistBioMarquee(container);
    window.setTimeout(() => this.syncTitleMarquee(container), 120);
    window.setTimeout(() => this.syncArtistBioMarquee(container), 120);

    document.dispatchEvent(new Event('year2025:rendered'));
  },

  initAudioControls(): void {},

  async load(genre: string = ''): Promise<void> {
    const isGenre = Boolean(genre);
    const cacheKey = genre || 'all';
    const cached = Utils.getCached(this.cache, cacheKey);
    if (cached) {
      await this.render(cached);
      return;
    }

    Utils.showYearSpinner(true);
    try {
      const url = isGenre
        ? buildYearChartUrl('/music_api/year-chart/', genre)
        : buildYearChartUrl(this.URL);
      const data = await Utils.fetchData(url);
      const tracks = extractYearTracks(data);

      if (!tracks.length) {
        console.warn('Нет данных для жанра:', genre || 'все');
        Utils.setCache(this.cache, cacheKey, tracks);
        await this.render(tracks);
        return;
      }

      Utils.setCache(this.cache, cacheKey, tracks);
      await this.render(tracks);
    } catch (e) {
      console.error('Ошибка загрузки чарта:', e);
      const errorMessage = (e as Error).message || 'Не удалось загрузить данные';
      Utils.showError('year2025-container', errorMessage);

      await this.render([]);
    } finally {
      Utils.showYearSpinner(false);
    }
  },
};

document.addEventListener('DOMContentLoaded', () => Year2025App.init());

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    Year2025App,
    buildYearChartUrl,
    extractYearTracks,
    hasAudioPreview,
    resolveTrackPopularity,
  };
}

export {};
