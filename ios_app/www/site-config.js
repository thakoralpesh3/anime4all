(function () {
  const ANILIST_URL = 'https://graphql.anilist.co';

  async function gql(query, variables = {}) {
    const res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error('AniList HTTP ' + res.status);
    const json = await res.json();
    return json.data;
  }

  const MEDIA_FIELDS = `
    id
    title { romaji english native }
    coverImage { extraLarge large medium }
    bannerImage
    averageScore
    seasonYear
    episodes
    format
    genres
    description(asHtml: false)
  `;

  function mapAnime(m) {
    const title = (m.title && (m.title.english || m.title.romaji || m.title.native)) || 'Anime';
    const isMovie = m.format === 'MOVIE';
    return {
      id: m.id,
      mediaType: isMovie ? 'movie' : 'tv',
      episodes: m.episodes || (isMovie ? 1 : 12),
      title,
      year: m.seasonYear ? String(m.seasonYear) : '',
      rating: m.averageScore ? (m.averageScore / 10).toFixed(1) : '',
      subtitle: [m.format, m.episodes ? `${m.episodes} Ep` : ''].filter(Boolean).join(' • '),
      overview: (m.description || '').replace(/<[^>]+>/g, ''),
      poster: (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large || m.coverImage.medium)) || '',
      backdrop: m.bannerImage || (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || '',
    };
  }

  const HOME_QUERY = `
    query ($genre: String) {
      trending: Page(page: 1, perPage: 16) { media(sort: TRENDING_DESC, type: ANIME, isAdult: false, genre: $genre) { ${MEDIA_FIELDS} } }
      popular: Page(page: 1, perPage: 16) { media(sort: POPULARITY_DESC, type: ANIME, isAdult: false, genre: $genre) { ${MEDIA_FIELDS} } }
      topRated: Page(page: 1, perPage: 16) { media(sort: SCORE_DESC, type: ANIME, isAdult: false, genre: $genre) { ${MEDIA_FIELDS} } }
      movies: Page(page: 1, perPage: 16) { media(sort: POPULARITY_DESC, type: ANIME, format: MOVIE, isAdult: false, genre: $genre) { ${MEDIA_FIELDS} } }
    }
  `;

  window.SITE_CONFIG = {
    id: 'anime4all',
    name: 'Anime4All',
    sourceDomain: 'anime4all.gt.tc',
    githubRepo: 'thakoralpesh3/anime4all',
    seriesLabel: 'Anime Series',
    accent: '#ec4899',
    accent2: '#8be9fd',
    categories: [
      { id: 'all', label: 'All Anime' },
      { id: 'Action', label: 'Action' },
      { id: 'Fantasy', label: 'Fantasy' },
      { id: 'Sci-Fi', label: 'Sci-Fi' },
      { id: 'Romance', label: 'Romance' },
      { id: 'Comedy', label: 'Comedy' },
    ],
    servers: [
      { id: 'aniembed', label: 'AniEmbed' },
      { id: 'anixo', label: 'Anixo' },
      { id: 'filmu', label: 'Filmu' },
      { id: 'megaplay', label: 'MegaPlay' },
    ],
    languages: [
      { id: 'sub', label: 'SUB' },
      { id: 'dub', label: 'DUB' },
    ],
    async fetchHomeRails(category) {
      const vars = category === 'all' ? {} : { genre: category };
      const data = await gql(HOME_QUERY, vars);
      return [
        { title: 'Trending Anime Now', ranked: true, items: (data.trending.media || []).map(mapAnime) },
        { title: 'Most Popular Series', items: (data.popular.media || []).map(mapAnime) },
        { title: 'Top Rated Classics', ranked: true, items: (data.topRated.media || []).map(mapAnime) },
        { title: 'Anime Movies', items: (data.movies.media || []).map(mapAnime) },
      ];
    },
    async fetchGrid(tab, page) {
      const format = tab === 'movies' ? 'MOVIE' : 'TV';
      const q = `query ($page: Int, $format: MediaFormat) { Page(page: $page, perPage: 24) { pageInfo { hasNextPage } media(sort: POPULARITY_DESC, type: ANIME, format: $format, isAdult: false) { ${MEDIA_FIELDS} } } }`;
      const data = await gql(q, { page, format });
      return {
        items: (data.Page.media || []).map(mapAnime),
        hasMore: !!(data.Page.pageInfo && data.Page.pageInfo.hasNextPage),
      };
    },
    async search(query) {
      const q = `query ($search: String) { Page(page: 1, perPage: 24) { media(search: $search, type: ANIME, isAdult: false) { ${MEDIA_FIELDS} } } }`;
      const data = await gql(q, { search: query });
      return (data.Page.media || []).map(mapAnime);
    },
    async fetchSeriesDetails(item) {
      return { seasons: [{ season_number: 1, episode_count: item.episodes || 12 }] };
    },
    getStreamUrl(item, server, _s, ep, lang) {
      const track = lang || 'sub';
      switch (server) {
        case 'aniembed': return `https://aniembed.se/e/${item.id}/${ep}?lang=${track}&autoplay=1&t=0`;
        case 'anixo': return `https://anixo.buzz/embed/ani/${item.id}/${ep}?track=${track}`;
        case 'filmu': return `https://embed.filmu.in/anime/${item.id}/1/${ep}`;
        case 'megaplay': return `https://megaplay.buzz/stream/ani/${item.id}/${ep}/${track}`;
        default: return `https://aniembed.se/e/${item.id}/${ep}?lang=${track}&autoplay=1&t=0`;
      }
    },
  };
})();
