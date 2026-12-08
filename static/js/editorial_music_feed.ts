import {
  getEditorialTranslationKey,
  translateEditorialRoots,
} from './features/editorial_translation.ts';

interface EditorialMusicItem {
  id?: string;
  title?: string;
  guid?: string;
  summary?: string;
  source_url?: string;
  link?: string;
  image_url?: string | null;
  cover_url?: string | null;
  url?: string;
  artist?: string | null;
  release?: string | null;
  published_at?: string;
  rating?: number | string | null;
  source?: string;
  source_name?: string;
  creator?: string;
  category?: string;
}

interface EditorialMusicResponse {
  results?: EditorialMusicItem[];
}

interface EditorialArticleResponse {
  title?: string;
  published_at?: string;
  source_url?: string;
  html?: string;
}

const EDITORIAL_MUSIC_URL = '/music_api/editorial/music/';
const EDITORIAL_ARTICLE_URL = '/music_api/editorial/article/';

const syncEditorialModalTitleMarquee = (): void => {
  const modalElement = document.getElementById('editorialArticleModal');
  if (
    !modalElement ||
    typeof Utils === 'undefined' ||
    typeof Utils.syncInfiniteMarquee !== 'function'
  ) {
    return;
  }

  Utils.syncInfiniteMarquee({
    container: modalElement as unknown as Document,
    targetSelector: '.editorial-modal-title',
    trackSelector: '.editorial-modal-title-track',
    textSelector: '.editorial-modal-title-text',
    distanceVar: '--editorial-modal-title-marquee-distance',
    durationVar: '--editorial-modal-title-marquee-duration',
    gapVar: '--editorial-modal-title-marquee-gap',
    gap: 18,
    overflowThreshold: 8,
    minDuration: 4,
    maxDuration: 12,
    speed: 40,
  });
};

const setEditorialModalTitle = (titleElement: HTMLElement, value: string): void => {
  titleElement.querySelector<HTMLElement>('.editorial-modal-title-text')!.textContent = value;
  titleElement.querySelector<HTMLElement>('.editorial-modal-title-text-clone')!.textContent = value;
};

const formatPublishedAt = (value: string | undefined): string => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('ru-RU');
};

const createText = (tagName: string, className: string, value: string): HTMLElement => {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = value;
  return element;
};

const setArticleCanonical = (sourceUrl: string): (() => void) => {
  const existing = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const originalHref = existing?.href || null;
  const canonical = existing || document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = sourceUrl;
  if (!existing) document.head.appendChild(canonical);

  return () => {
    if (existing && originalHref) {
      existing.href = originalHref;
    } else if (!existing) {
      canonical.remove();
    }
  };
};

const removePitchforkMetadata = (document: Document): void => {
  const metadataPattern = /reader score|no score yet|genre\s*:|label\s*:|release date\s*:/i;
  const readerScoreValuePattern =
    /^(reader score|no score yet,?\s*be the first to add\.?|0(?:\.0+)?)$/i;

  document.querySelectorAll('li').forEach((listItem) => {
    if (metadataPattern.test(listItem.textContent || '')) {
      listItem.remove();
    }
  });

  document
    .querySelectorAll('p, div, span, strong, em, h1, h2, h3, h4, h5, h6')
    .forEach((element) => {
      if (element.children.length > 0) return;
      const text = element.textContent?.replace(/\s+/g, ' ').trim() || '';
      if (readerScoreValuePattern.test(text)) element.remove();
    });

  document.querySelectorAll('ul, ol').forEach((list) => {
    if (!list.textContent?.trim()) list.remove();
  });
};

const renderArticleHtml = (container: HTMLElement, html: string): void => {
  const parsed = new DOMParser().parseFromString(html || '', 'text/html');
  parsed
    .querySelectorAll('script, style, object, embed, form, iframe')
    .forEach((node) => node.remove());
  parsed.querySelectorAll('figure').forEach((figure) => {
    if (figure.querySelector('img')) figure.remove();
  });
  parsed.querySelectorAll('img').forEach((image) => image.remove());
  removePitchforkMetadata(parsed);
  const fragment = document.createDocumentFragment();
  Array.from(parsed.body.childNodes).forEach((node) => {
    fragment.appendChild(document.importNode(node, true));
  });
  container.replaceChildren(fragment);
};

const getEditorialModalVisibleLayers = (layers: Array<HTMLElement | null>): HTMLElement[] =>
  layers.filter((layer): layer is HTMLElement => Boolean(layer && !layer.hidden));

const setEditorialModalLayersInitialState = (layers: Array<HTMLElement | null>): void => {
  if (typeof gsap === 'undefined') return;
  const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark';
  const visibleLayers = getEditorialModalVisibleLayers(layers);
  if (!visibleLayers.length) return;

  gsap.killTweensOf(visibleLayers);
  gsap.set(visibleLayers, {
    autoAlpha: 0,
    y: isDarkTheme ? 14 : 10,
    filter: isDarkTheme ? 'blur(8px)' : 'blur(4px)',
  });
};

const animateEditorialModalLayersIn = (layers: Array<HTMLElement | null>): void => {
  if (typeof gsap === 'undefined') return;
  const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark';
  const visibleLayers = getEditorialModalVisibleLayers(layers);
  if (!visibleLayers.length) return;

  setEditorialModalLayersInitialState(visibleLayers);

  gsap.to(visibleLayers, {
    autoAlpha: 1,
    y: 0,
    filter: 'blur(0px)',
    duration: isDarkTheme ? 0.28 : 0.22,
    ease: 'power2.out',
    stagger: isDarkTheme ? 0.2 : 0.18,
    overwrite: 'auto',
    clearProps: 'filter',
  });
};

const showArticleError = (sourceUrl: string): void => {
  const error = document.getElementById('editorialArticleError');
  if (!error) return;
  const link = document.createElement('a');
  link.href = sourceUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = 'alert-link d-block text-center mt-2';
  link.textContent = 'Открыть рецензию на Pitchfork';
  error.replaceChildren(
    document.createTextNode('Не удалось загрузить полный текст рецензии.'),
    link
  );
  error.removeAttribute('hidden');
};

const openEditorialReview = async (item: EditorialMusicItem): Promise<void> => {
  const sourceUrl = item.source_url || item.url || item.link;
  const modalElement = document.getElementById('editorialArticleModal');
  if (!sourceUrl || !modalElement || typeof bootstrap === 'undefined' || !bootstrap.Modal) return;

  const title = document.getElementById('editorialArticleModalTitle');
  const cover = document.getElementById('editorialArticleCover') as HTMLImageElement | null;
  const artist = document.getElementById('editorialArticleArtist');
  const albumTitle = document.getElementById('editorialArticleTitle');
  const meta = document.getElementById('editorialArticleMeta');
  const summary = document.getElementById('editorialArticleSummary');
  const rating = document.getElementById('editorialArticleRating');
  const articleHtml = document.getElementById('editorialArticleHtml');
  const articleContent = document.getElementById('editorialArticleContent');
  const articleActions = articleContent?.querySelector<HTMLElement>('.editorial-article__actions');
  const error = document.getElementById('editorialArticleError');
  const original = document.getElementById('editorialArticleOriginal') as HTMLAnchorElement | null;
  const translationNotice = document.getElementById('editorialArticleTranslationNotice');
  if (
    !title ||
    !cover ||
    !artist ||
    !albumTitle ||
    !meta ||
    !summary ||
    !rating ||
    !articleHtml ||
    !error ||
    !original
  )
    return;

  const restoreCanonical = setArticleCanonical(sourceUrl);
  modalElement.addEventListener('hidden.bs.modal', restoreCanonical, { once: true });
  setEditorialModalTitle(title, item.title || 'Рецензия Pitchfork');
  albumTitle.textContent = item.release || item.title || 'Без названия';
  artist.textContent = item.artist || '';
  artist.toggleAttribute('hidden', !item.artist);
  if (item.cover_url || item.image_url) {
    cover.src = item.cover_url || item.image_url || '';
    cover.alt = item.release || item.title || 'Обложка альбома';
    cover.removeAttribute('hidden');
  } else {
    cover.removeAttribute('src');
    cover.alt = '';
    cover.setAttribute('hidden', '');
  }
  if (item.rating !== null && item.rating !== undefined && item.rating !== '') {
    rating.textContent = `Оценка: ${item.rating}`;
    rating.removeAttribute('hidden');
  } else {
    rating.textContent = '';
    rating.setAttribute('hidden', '');
  }
  meta.textContent = formatPublishedAt(item.published_at);
  summary.textContent = item.summary || '';
  original.href = sourceUrl;
  articleHtml.replaceChildren();
  error.setAttribute('hidden', '');
  translationNotice?.setAttribute('hidden', '');

  const animationLayers = [
    title,
    cover,
    artist,
    albumTitle,
    meta,
    summary,
    rating,
    articleHtml,
    articleActions || null,
  ];
  setEditorialModalLayersInitialState(animationLayers);

  const modal = bootstrap.Modal.getOrCreateInstance(modalElement);
  modalElement.addEventListener('shown.bs.modal', syncEditorialModalTitleMarquee, { once: true });
  modal.show();

  try {
    const data = (await Utils.fetchData(
      `${EDITORIAL_ARTICLE_URL}?url=${encodeURIComponent(sourceUrl)}`
    )) as EditorialArticleResponse;
    setEditorialModalTitle(title, data.title || item.title || 'Рецензия Pitchfork');
    meta.textContent = formatPublishedAt(data.published_at);
    original.href = data.source_url || sourceUrl;
    renderArticleHtml(articleHtml, data.html || '');
    void translateEditorialRoots(
      [
        { root: summary, cacheKey: getEditorialTranslationKey(item) },
        { root: articleHtml, cacheKey: getEditorialTranslationKey(item) },
      ],
      document.getElementById('editorialArticleTranslationNotice')
    );
  } catch {
    showArticleError(sourceUrl);
  } finally {
    animateEditorialModalLayersIn(animationLayers);
    syncEditorialModalTitleMarquee();
    window.setTimeout(syncEditorialModalTitleMarquee, 120);
  }
};

const createEditorialPlaceholder = (): HTMLElement => {
  const placeholder = document.createElement('div');
  placeholder.className = 'editorial-card__placeholder';
  const icon = document.createElement('i');
  icon.className = 'bi bi-music-note-beamed';
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = 'Обложка недоступна';
  placeholder.append(icon, label);
  return placeholder;
};

const createEditorialCard = (item: EditorialMusicItem, index: number): HTMLElement => {
  const title = item.title || 'Без названия';

  const card = document.createElement('article');
  card.className = 'editorial-card';
  card.style.setProperty('--editorial-card-delay', `${Math.min(index, 8) * 45}ms`);
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.setAttribute('aria-label', `Открыть рецензию: ${title}`);
  card.addEventListener('click', () => void openEditorialReview(item));
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      void openEditorialReview(item);
    }
  });

  const media = document.createElement('div');
  media.className = 'editorial-card__media';

  const coverUrl = item.cover_url || item.image_url;
  if (coverUrl) {
    const image = document.createElement('img');
    image.src = coverUrl;
    image.alt = item.release || title || 'Обложка альбома';
    image.className = 'editorial-card__cover';
    image.loading = 'lazy';
    image.onerror = () => {
      image.replaceWith(createEditorialPlaceholder());
    };
    media.appendChild(image);
  } else {
    media.appendChild(createEditorialPlaceholder());
  }

  if (item.rating !== null && item.rating !== undefined && item.rating !== '') {
    const score = document.createElement('span');
    score.className = 'editorial-card__score';
    score.textContent = String(item.rating);
    score.title = 'Оценка Pitchfork';
    media.appendChild(score);
  }

  const body = document.createElement('div');
  body.className = 'editorial-card__body';
  body.dataset.editorialTranslationKey = getEditorialTranslationKey(item, `card-${index}`);

  if (item.artist) {
    body.appendChild(createText('div', 'editorial-card__artist', item.artist));
  }

  const heading = document.createElement('h3');
  heading.className = 'editorial-card__title';
  heading.textContent = title;
  body.appendChild(heading);

  if (item.summary) {
    body.appendChild(createText('p', 'editorial-card__summary', item.summary));
  }

  const footer = document.createElement('div');
  footer.className = 'editorial-card__footer';

  const meta = document.createElement('div');
  meta.className = 'editorial-card__meta';

  const publishedAt = formatPublishedAt(item.published_at);
  const sourceName = item.source_name || 'Pitchfork';

  if (publishedAt) {
    meta.append(publishedAt, ' · ');
  }

  const source = document.createElement('span');
  source.className = 'editorial-source-name';
  source.textContent = sourceName;
  meta.appendChild(source);

  const arrow = document.createElement('i');
  arrow.className = 'bi bi-arrow-up-right';
  arrow.setAttribute('aria-hidden', 'true');

  footer.append(meta, arrow);
  body.appendChild(footer);

  card.append(media, body);
  return card;
};

const removeEditorialAlerts = (container: HTMLElement): void => {
  container.querySelectorAll('.alert-log').forEach((element) => element.remove());
};

const ensureEditorialFeedStructure = (): {
  container: HTMLElement;
  grid: HTMLElement;
} | null => {
  const container = document.getElementById('editorial-music-container');
  if (!container) return null;

  let grid = document.getElementById('editorial-music-grid');

  if (!grid) {
    container.replaceChildren();
    grid = document.createElement('div');
    grid.id = 'editorial-music-grid';
    grid.className = 'editorial-grid';
    container.appendChild(grid);
  }

  return { container, grid };
};

const renderEditorialMusic = (items: EditorialMusicItem[]): void => {
  const feed = ensureEditorialFeedStructure();
  if (!feed) return;

  removeEditorialAlerts(feed.container);
  document.getElementById('editorialTranslationNotice')?.setAttribute('hidden', '');

  feed.grid.replaceChildren();

  if (!items.length) {
    Utils.renderEmpty('editorial-music-container');
    return;
  }

  const fragment = document.createDocumentFragment();
  items.forEach((item, index) => {
    fragment.appendChild(createEditorialCard(item, index));
  });
  feed.grid.appendChild(fragment);

  const translationNotice = document.getElementById('editorialTranslationNotice');
  Array.from(
    feed.container.querySelectorAll<HTMLElement>('[data-editorial-translation-key]')
  ).forEach((root) => {
    void translateEditorialRoots(
      [{ root, cacheKey: root.dataset.editorialTranslationKey || 'unknown' }],
      translationNotice
    );
  });
  document.dispatchEvent(new Event('editorial:rendered'));
};

const loadEditorialMusic = async (): Promise<void> => {
  const spinner = document.getElementById('editorial-music-spinner');
  spinner?.removeAttribute('hidden');

  try {
    const data = (await Utils.fetchData(EDITORIAL_MUSIC_URL)) as EditorialMusicResponse;
    renderEditorialMusic(Array.isArray(data.results) ? data.results : []);
  } catch {
    Utils.showError('editorial-music-container');
  } finally {
    spinner?.setAttribute('hidden', '');
  }
};

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('editorial-music-container')) {
    void loadEditorialMusic();
  }
});
