/* @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as musicSearch from './helpers/music_search.js';

describe('music_search P0', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('escapeHtml escapes dangerous symbols', () => {
    const unsafe = `<div class="x">Tom & 'Jerry'</div>`;
    expect(musicSearch.escapeHtml(unsafe)).toBe(
      '&lt;div class=&quot;x&quot;&gt;Tom &amp; &#039;Jerry&#039;&lt;/div&gt;'
    );
  });

  it('parsePopularity parses numbers from formatted strings and nullable values', () => {
    expect(musicSearch.parsePopularity('1,234')).toBe(1234);
    expect(musicSearch.parsePopularity('1 234')).toBe(1234);
    expect(musicSearch.parsePopularity('')).toBe(0);
    expect(musicSearch.parsePopularity(null)).toBe(0);
    expect(musicSearch.parsePopularity(42)).toBe(42);
  });

  it('getTrackPopularity reads popularity (rank Deezer)', () => {
    expect(musicSearch.getTrackPopularity({ popularity: '9,999' })).toBe(9999);
    expect(musicSearch.getTrackPopularity({ popularity: '0' })).toBe(0);
    expect(musicSearch.getTrackPopularity({ popularity: 42 })).toBe(42);
    expect(musicSearch.getTrackPopularity({ popularity: null })).toBe(0);
    expect(musicSearch.getTrackPopularity({})).toBe(0);
  });

  it('setCachedTrend/getCachedTrend returns cached data within TTL', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    musicSearch.setCachedTrend('trend:key', [{ name: 'A' }]);

    vi.spyOn(Date, 'now').mockReturnValue(1_000 + musicSearch.TREND_CACHE_TTL - 1);
    expect(musicSearch.getCachedTrend('trend:key')).toEqual([{ name: 'A' }]);
  });

  it('getCachedTrend returns null for expired cache and invalid JSON', () => {
    vi.spyOn(Date, 'now').mockReturnValue(musicSearch.TREND_CACHE_TTL + 2_000);
    localStorage.setItem(
      'trend:expired',
      JSON.stringify({
        ts: 1,
        data: [{ name: 'old' }],
      })
    );
    expect(musicSearch.getCachedTrend('trend:expired')).toBeNull();

    localStorage.setItem('trend:broken', '{not-json');
    expect(musicSearch.getCachedTrend('trend:broken')).toBeNull();
  });

  it('prepareTracks filters by artist and sorts by popularity asc/desc', () => {
    const tracks = [
      { name: 'Track A', artist: 'Adele', popularity: '1,000' },
      { name: 'Track B', artist: 'Bowie', popularity: '4,000' },
      { name: 'Track C', artist: 'Adele', popularity: '2,000' },
      { name: 'Track D', artist: '', popularity: '300' },
    ];

    const filteredAdele = musicSearch.prepareTracks(tracks, {
      artistFilter: 'adele',
      popularitySort: 'default',
    });
    expect(filteredAdele.map((t: any) => t.name)).toEqual(['Track A', 'Track C']);

    const asc = musicSearch.prepareTracks(tracks, {
      artistFilter: 'all',
      popularitySort: 'asc',
    });
    expect(asc.map((t: any) => t.name)).toEqual(['Track D', 'Track A', 'Track C', 'Track B']);

    const desc = musicSearch.prepareTracks(tracks, {
      artistFilter: 'all',
      popularitySort: 'desc',
    });
    expect(desc.map((t: any) => t.name)).toEqual(['Track B', 'Track C', 'Track A', 'Track D']);
  });
});
