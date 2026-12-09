/**
 * Глобальный хелпер Utils объявлен в static/js/utils/utils.js
 * (см. docs/frontend-global-contract.md) — метод fetchData используется здесь.
 */
interface DashboardPlaylist {
  username: string;
  avatar_url?: string;
  playlist_title?: string;
  tracks_count?: number | string;
  likes_count?: number | string;
}

const PublicPlaylistsDashboard = {
  URL: '/api/playlists/public/trending/?limit=6',

  render(items: DashboardPlaylist[]): void {
    const root = document.getElementById('public-playlists-dashboard');
    const block = document.getElementById('public-playlists-dashboard-block');
    if (!root || !block) return;

    if (!items || !items.length) {
      root.replaceChildren();
      block.style.display = 'none';
      return;
    }

    block.style.display = '';
    root.replaceChildren();
    const fragment = document.createDocumentFragment();

    items.forEach((item) => {
      const col = document.createElement('div');
      col.className = 'col';

      const card = document.createElement('a');
      card.className = 'card h-100 text-decoration-none dashboard-card';
      card.href = `/u/${encodeURIComponent(item.username)}/`;

      const cardBody = document.createElement('div');
      cardBody.className = 'card-body d-flex gap-3 align-items-center';

      const avatar = document.createElement('div');
      avatar.className =
        'dashboard-avatar rounded-circle border d-flex align-items-center justify-content-center flex-shrink-0';

      if (item.avatar_url) {
        const img = document.createElement('img');
        img.src = item.avatar_url;
        img.alt = item.username;
        img.className = 'dashboard-avatar-img';
        avatar.appendChild(img);
      } else {
        const icon = document.createElement('i');
        icon.className = 'bi bi-person-fill text-danger';
        avatar.appendChild(icon);
      }

      const info = document.createElement('div');
      info.className = 'min-w-0 flex-grow-1';

      const kicker = document.createElement('span');
      kicker.className = 'trending-card-kicker';
      kicker.textContent = 'Public playlist';

      const title = document.createElement('div');
      title.className = 'fw-semibold text-dark text-truncate';
      title.textContent = item.username;

      const playlistTitle = document.createElement('div');
      playlistTitle.className = 'small text-body text-truncate';
      playlistTitle.textContent = item.playlist_title || 'Favorites';

      const meta = document.createElement('div');
      meta.className = 'small text-muted';
      meta.textContent = `Треков: ${item.tracks_count || 0} - Лайков: ${item.likes_count || 0}`;

      const badge = document.createElement('span');
      badge.className = 'trending-card-badge';
      badge.setAttribute('aria-hidden', 'true');

      const badgeIcon = document.createElement('i');
      badgeIcon.className = 'bi bi-broadcast';

      const badgeText = document.createElement('span');
      badgeText.textContent = 'Live';

      badge.append(badgeIcon, badgeText);

      info.append(kicker, title, playlistTitle, meta);
      cardBody.append(avatar, info, badge);
      card.appendChild(cardBody);
      col.appendChild(card);
      fragment.appendChild(col);
    });

    root.appendChild(fragment);

    document.dispatchEvent(new Event('publicPlaylists:rendered'));
  },

  async load(): Promise<void> {
    try {
      const data = (await Utils.fetchData(this.URL)) as { results?: unknown };
      const items: DashboardPlaylist[] = Array.isArray(data.results) ? data.results : [];
      this.render(items);
    } catch (error) {
      console.error('Public playlists dashboard load error:', error);
      this.render([]);
    }
  },

  init(): void {
    if (!document.getElementById('public-playlists-dashboard')) return;
    this.load();
  },
};

document.addEventListener('DOMContentLoaded', () => PublicPlaylistsDashboard.init());
