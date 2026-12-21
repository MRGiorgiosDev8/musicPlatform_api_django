/**
 * Тренды артистов на главной странице.
 * Side-effect модуль: на DOMContentLoaded инициализирует жанровые кнопки
 * и загружает тренды через глобальный Utils (static/js/utils/utils.js).
 * CJS-мост сохранён для тестов (см. tests/js/helpers/trending.js).
 */

interface TrendingRelease {
  title?: string;
  cover?: string;
  fans?: number | string;
}

interface TrendingArtist {
  name?: string;
  photo_url?: string;
  releases?: TrendingRelease[];
}

interface TrendingResponse {
  artists?: TrendingArtist[];
}

const buildTrendingUrl = (baseUrl: string, genre: string = ''): string =>
  genre ? `${baseUrl}?genre=${encodeURIComponent(genre)}` : baseUrl;

const extractTrendingArtists = (data: TrendingResponse | null | undefined): TrendingArtist[] => {
  if (!data || typeof data !== 'object') {
    throw new Error('Неверный формат ответа сервера');
  }
  return Array.isArray(data.artists) ? data.artists : [];
};

const TrendingApp = {
  URL: '/music_api/trending/',
  cache: {},

  init(): void {
    Utils.initGenreButtons('trending-genre-container', (genre: string) => this.load(genre));
    this.load();
  },

  render(list: TrendingArtist[]): void {
    const container = document.getElementById('trending-container') as HTMLElement;
    if (!list || !list.length) {
      Utils.renderEmpty('trending-container');
      return;
    }

    container.replaceChildren();

    const fragment = document.createDocumentFragment();
    let rank = 0;

    list.forEach((a) => {
      if (!a || !a.name) return;

      rank += 1;

      const card = document.createElement('article');
      card.className = 'card card-custom trending-card';
      card.style.setProperty('--trending-rank', String(rank));

      // Медиа: фото артиста, инициал-заглушка и номер в чарте
      const media = document.createElement('div');
      media.className = 'trending-card-media';

      const initials = document.createElement('span');
      initials.className = 'trending-card-initials';
      initials.textContent = a.name.charAt(0).toUpperCase();
      initials.setAttribute('aria-hidden', 'true');

      const img = document.createElement('img');
      img.classList.add('trending-card-photo');
      if (a.photo_url) {
        img.src = a.photo_url;
      } else {
        img.classList.add('is-broken');
      }
      img.alt = a.name;
      img.loading = 'lazy';
      img.classList.add('js-artist-bio-image-trigger');
      img.dataset.artistName = a.name;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', `Открыть биографию артиста ${a.name}`);
      img.tabIndex = 0;
      img.onerror = () => {
        img.classList.add('is-broken');
      };

      const rankBadge = document.createElement('span');
      rankBadge.className = 'trending-card-rank';
      rankBadge.textContent = `#${rank.toString().padStart(2, '0')}`;
      rankBadge.setAttribute('aria-label', `Место ${rank}`);

      media.append(initials, img, rankBadge);

      // Контент карточки
      const body = document.createElement('div');
      body.className = 'trending-card-body';

      const top = document.createElement('div');
      top.className = 'trending-card-top';

      const meta = document.createElement('div');
      meta.className = 'trending-card-meta';

      const kicker = document.createElement('span');
      kicker.className = 'trending-card-kicker';
      kicker.textContent = 'Top artist';

      const title = document.createElement('h3');
      title.className = 'trending-card-name';

      const artistButton = document.createElement('button');
      artistButton.type = 'button';
      artistButton.className = 'artist-bio-trigger js-artist-bio-trigger trending-card-link';
      artistButton.dataset.artistName = a.name;
      artistButton.textContent = a.name;

      title.appendChild(artistButton);
      meta.append(kicker, title);

      const badge = document.createElement('span');
      badge.className = 'trending-card-badge';

      const badgeIcon = document.createElement('i');
      badgeIcon.className = 'bi bi-broadcast';
      badgeIcon.setAttribute('aria-hidden', 'true');

      const badgeText = document.createElement('span');
      badgeText.textContent = 'Live';

      badge.append(badgeIcon, badgeText);
      top.append(meta, badge);

      // Популярные релизы
      const releasesWrap = document.createElement('div');
      releasesWrap.className = 'trending-releases';

      const label = document.createElement('p');
      label.className = 'trending-releases-label';

      const labelIcon = document.createElement('i');
      labelIcon.className = 'bi bi-vinyl-fill';
      labelIcon.setAttribute('aria-hidden', 'true');

      const labelText = document.createElement('span');
      labelText.textContent = 'Популярные альбомы';

      label.append(labelIcon, labelText);

      const ul = document.createElement('ul');
      ul.className = 'trending-releases-list list-unstyled mb-0';

      // Защита от отсутствия releases
      const releases = a.releases || [];
      releases.forEach((r) => {
        if (!r || !r.title) return;

        const li = document.createElement('li');
        li.className = 'trending-release';

        const cover = document.createElement('span');
        cover.className = 'trending-release-cover';

        const coverFallback = document.createElement('i');
        coverFallback.className = 'bi bi-music-note-beamed';
        coverFallback.setAttribute('aria-hidden', 'true');

        const coverImg = document.createElement('img');
        coverImg.classList.add('trending-release-cover-img');
        if (r.cover) {
          coverImg.src = r.cover;
        } else {
          coverImg.classList.add('is-broken');
        }
        coverImg.alt = '';
        coverImg.loading = 'lazy';
        coverImg.onerror = () => {
          coverImg.classList.add('is-broken');
        };

        cover.append(coverFallback, coverImg);

        const info = document.createElement('span');
        info.className = 'trending-release-info';

        const releaseTitle = document.createElement('span');
        releaseTitle.className = 'trending-release-title';
        releaseTitle.textContent = r.title;

        const fans = document.createElement('span');
        fans.className = 'trending-release-fans';

        const fansLabel = document.createElement('span');
        fansLabel.textContent = 'DeezerFans:';

        const fansValue = document.createElement('span');
        fansValue.className = 'trending-release-fans-value';
        fansValue.textContent = Number(r.fans || 0).toLocaleString('ru-RU');

        fans.append(fansLabel, fansValue);
        info.append(releaseTitle, fans);

        li.append(cover, info);
        ul.appendChild(li);
      });

      if (ul.children.length) {
        releasesWrap.append(label, ul);
      } else {
        const empty = document.createElement('p');
        empty.className = 'trending-releases-empty';
        empty.textContent = 'Релизы скоро появятся';
        releasesWrap.append(label, empty);
      }

      body.append(top, releasesWrap);
      card.append(media, body);

      fragment.appendChild(card);
    });

    container.appendChild(fragment);

    document.dispatchEvent(new Event('trending:rendered'));
  },

  async load(genre: string = ''): Promise<void> {
    const cached = Utils.getCached(this.cache, genre);
    if (cached) {
      this.render(cached);
      return;
    }

    Utils.showTrendingSpinner(true);
    try {
      const url = buildTrendingUrl(this.URL, genre);
      const data = await Utils.fetchData(url);
      const artists = extractTrendingArtists(data);

      if (!artists.length) {
        console.warn('Нет артистов для жанра:', genre || 'все');
        Utils.setCache(this.cache, genre, artists);
        this.render(artists);
        return;
      }

      Utils.setCache(this.cache, genre, artists);
      this.render(artists);
    } catch (e) {
      console.error('Ошибка загрузки трендов:', e);
      const errorMessage = (e as Error).message || 'Не удалось загрузить данные';
      Utils.showError('trending-container', errorMessage);

      this.render([]);
    } finally {
      Utils.showTrendingSpinner(false);
    }
  },
};

document.addEventListener('DOMContentLoaded', () => TrendingApp.init());

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TrendingApp,
    buildTrendingUrl,
    extractTrendingArtists,
  };
}

export {};
