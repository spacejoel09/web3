const GUARDIAN_API_KEY = 'ee54e400-61c5-4f53-865d-34b964721994';
const GUARDIAN_API_URL = 'https://content.guardianapis.com/search';

const SECTIONS = {
  world: { label: 'World News', section: 'world' },
  politics: { label: 'Politics', section: 'politics' },
  business: { label: 'Business', section: 'business' },
  technology: { label: 'Technology', section: 'technology' },
  health: { label: 'Health', section: 'society', query: 'health OR NHS OR medical' },
  sports: { label: 'Sports', section: 'sport' },
  culture: { label: 'Culture', section: 'culture' },
  podcasts: { label: 'Podcasts', tag: 'tone/podcasts' }
};

const news = {};
let activePage = 'home';
let visibleCount = 6;
let toastTimer;

const escapeHTML = value => String(value || '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const articleId = article => article.url;

const allArticles = () => {
  const seen = new Set();
  return Object.values(news).flat().filter(article => {
    if (!article.url || seen.has(article.url)) return false;
    seen.add(article.url);
    return true;
  });
};

function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-US', options).format(date);
}

function stripHTML(html = '') {
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.textContent || div.innerText || '').trim();
}

function cleanArticle(item, section) {
  const fields = item.fields || {};
  const plainDescription = stripHTML(fields.trailText || '');
  const plainContent = stripHTML(fields.bodyText || fields.trailText || '');

  return {
    title: item.webTitle || '',
    url: item.webUrl || '',
    publishedAt: item.webPublicationDate || '',
    section,
    sourceName: 'The Guardian',
    authorName: stripHTML(fields.byline || '') || 'The Guardian',
    description: plainDescription,
    content: plainContent,
    image: fields.thumbnail || ''
  };
}

async function fetchSection(key) {
  const cfg = SECTIONS[key];
  const params = new URLSearchParams({
    'api-key': GUARDIAN_API_KEY,
    'page-size': '30',
    'order-by': 'newest',
    'show-fields': 'thumbnail,trailText,bodyText,byline'
  });

  if (cfg.section) params.set('section', cfg.section);
  if (cfg.tag) params.set('tag', cfg.tag);
  if (cfg.query) params.set('q', cfg.query);

  const requestUrl = `${GUARDIAN_API_URL}?${params}`;
  const response = await fetch(requestUrl);
  const data = await response.json();

  if (!response.ok || data.response?.status !== 'ok') {
    throw new Error(data.response?.message || data.message || 'Guardian request failed');
  }

  const results = Array.isArray(data.response.results) ? data.response.results : [];
  news[key] = results
    .filter(item => item.webTitle && item.webUrl)
    .map(item => cleanArticle(item, key))
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
}

function imageMarkup(article, className = '') {
  return article.image
    ? `<img class="${className}" src="${escapeHTML(article.image)}" alt="${escapeHTML(article.title)}" loading="lazy" onerror="this.onerror=null;this.remove()">`
    : `<div class="${className} image-empty" aria-hidden="true"></div>`;
}

function cardMarkup(article, className = 'news-card') {
  return `<article class="${className}" tabindex="0" data-story="${escapeHTML(articleId(article))}">
    ${imageMarkup(article)}
    <h3>${escapeHTML(article.title)}</h3>
    <div class="byline">${escapeHTML(article.authorName)} &nbsp; — &nbsp; ${escapeHTML(formatDate(article.publishedAt))}</div>
  </article>`;
}

function miniCardMarkup(article) {
  return `<article class="mini-story" tabindex="0" data-story="${escapeHTML(articleId(article))}">
    ${imageMarkup(article)}<div><span class="category">${escapeHTML(SECTIONS[article.section].label.toUpperCase())}</span><strong>${escapeHTML(article.title)}</strong></div>
  </article>`;
}

function setStatus(message = '', isError = false) {
  const status = document.querySelector('#news-status');
  status.classList.toggle('error', isError);
  status.innerHTML = message ? `${escapeHTML(message)}${isError ? ' <button class="retry-button" id="retry-news">Try again</button>' : ''}` : '';
}

function renderHero(article) {
  const hero = document.querySelector('#hero-story');
  if (!article) {
    hero.hidden = true;
    return;
  }

  hero.hidden = false;
  hero.dataset.story = articleId(article);
  hero.innerHTML = `<div class="hero-image-wrap">
    ${imageMarkup(article)}
    <span class="live-badge"><i></i>Live Updates</span>
  </div>
  <div class="hero-meta"><div class="hero-tags"><span>${escapeHTML(SECTIONS[article.section].label.toUpperCase())}</span><span>${escapeHTML(article.authorName.toUpperCase())}</span></div>
    <div class="hero-date">${escapeHTML(formatDate(article.publishedAt))} &nbsp; — &nbsp; ${readMinutes(article)} Minutes<a href="${escapeHTML(article.url)}" target="_blank" rel="noopener">Read Article&nbsp; ⊙</a></div>
  </div>
  <h1 class="hero-title">${escapeHTML(article.title)}</h1>`;
}

function readMinutes(article) {
  const words = `${article.description} ${article.content || ''}`.trim().split(/\s+/).filter(Boolean).length;
  return String(Math.max(1, Math.ceil(words / 200))).padStart(2, '0');
}

function renderLatest() {
  const latest = [...(news.world || []), ...(news.politics || []), ...(news.business || []), ...(news.health || []), ...(news.sports || [])]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
  const [feature, ...rest] = latest;
  const featureHost = document.querySelector('#latest-feature-layout');

  if (!feature) {
    featureHost.innerHTML = '';
    document.querySelector('#latest-grid').innerHTML = '';
    return;
  }

  const side = rest.slice(0, 2);
  featureHost.innerHTML = `<article class="feature-card" tabindex="0" data-story="${escapeHTML(articleId(feature))}">
      ${imageMarkup(feature)}<button class="play-button" aria-label="Open article">▶</button>
      <div class="feature-overlay"><span class="feature-title">${escapeHTML(feature.title)}</span><small>${escapeHTML(SECTIONS[feature.section].label)} &nbsp; — &nbsp; ${escapeHTML(formatDate(feature.publishedAt))}</small></div>
    </article>
    <div class="latest-side">${side.map(article => `<div class="side-copy" tabindex="0" data-story="${escapeHTML(articleId(article))}"><h3>${escapeHTML(article.title)}</h3><p>${escapeHTML(SECTIONS[article.section].label)} &nbsp; — &nbsp; ${escapeHTML(formatDate(article.publishedAt))}</p></div>${imageMarkup(article, 'side-image')}`).join('')}</div>`;
  document.querySelector('#latest-grid').innerHTML = rest.slice(2, 5).map(article => cardMarkup(article)).join('');
}

function renderWorld() {
  const [feature, ...rest] = news.world || [];
  const host = document.querySelector('#world-layout');
  if (!feature) { host.innerHTML = ''; return; }
  host.innerHTML = `<article class="world-feature" tabindex="0" data-story="${escapeHTML(articleId(feature))}">
      ${imageMarkup(feature)}<div class="world-feature-copy"><time>${escapeHTML(formatDate(feature.publishedAt))}</time><h3>${escapeHTML(feature.title)}</h3></div>
    </article><div class="world-list">${rest.slice(0, 4).map(article => cardMarkup(article)).join('')}</div>`;
}

function renderHome() {
  const headlines = [...(news.world || []), ...(news.technology || []), ...(news.health || []), ...(news.sports || [])]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
  document.querySelector('#headline-strip').innerHTML = headlines.slice(0, 4).map(miniCardMarkup).join('');

  const hero = (news.world || [])[0] || (news.business || [])[0] || (news.technology || [])[0];
  renderHero(hero);
  renderLatest();
  renderWorld();
  document.querySelector('#technology-grid').innerHTML = (news.technology || []).slice(0, 4).map(article => cardMarkup(article)).join('');
  document.querySelector('#podcast-grid').innerHTML = (news.podcasts || []).slice(0, 6).map(article => `<article class="podcast-card" tabindex="0" data-story="${escapeHTML(articleId(article))}">
    ${imageMarkup(article)}<div><h3>${escapeHTML(article.title)}</h3><p>${escapeHTML(article.description)}</p><span class="byline">${readMinutes(article)} Minutes &nbsp; — &nbsp; ${escapeHTML(article.authorName)}</span></div>
  </article>`).join('');
}

function renderCategory() {
  const articles = news[activePage] || [];
  document.querySelector('#category-heading').textContent = `${SECTIONS[activePage].label.toUpperCase()}${activePage === 'podcasts' ? '' : ' NEWS'}`;
  document.querySelector('#category-grid').innerHTML = articles.slice(0, visibleCount).map(article => cardMarkup(article)).join('');
  document.querySelector('#load-more').hidden = visibleCount >= articles.length;
}

function showPage(key) {
  activePage = key;
  document.querySelector('#home-page').hidden = key !== 'home';
  document.querySelector('#category-page').hidden = key === 'home';
  document.querySelectorAll('.main-nav a').forEach(link => link.classList.toggle('active', link.dataset.section === key));
  if (key !== 'home') {
    visibleCount = 6;
    renderCategory();
    document.querySelector('#category-page').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function openArticle(article) {
  const content = document.querySelector('#article-content');
  content.innerHTML = `<span class="byline">${escapeHTML(SECTIONS[article.section].label)} &nbsp; — &nbsp; ${escapeHTML(formatDate(article.publishedAt))} &nbsp; — &nbsp; ${escapeHTML(article.sourceName)}</span>
    <h1>${escapeHTML(article.title)}</h1><div class="byline">By ${escapeHTML(article.authorName)}</div>
    ${article.image ? `<img src="${escapeHTML(article.image)}" alt="${escapeHTML(article.title)}">` : ''}
    <p>${escapeHTML(article.description || article.content)}</p>
    <a class="source-link" href="${escapeHTML(article.url)}" target="_blank" rel="noopener">Continue reading at ${escapeHTML(article.sourceName)} ↗</a>`;
  document.querySelector('#article-dialog').showModal();
}

function searchArticles(query) {
  const term = query.trim().toLowerCase();
  const results = document.querySelector('#search-results');
  if (!term) { results.innerHTML = ''; return; }
  const matches = allArticles().filter(article => `${article.title} ${article.description} ${article.sourceName}`.toLowerCase().includes(term)).slice(0, 8);
  results.innerHTML = matches.length ? matches.map(article => `<article class="search-result" data-story="${escapeHTML(articleId(article))}">${imageMarkup(article)}<h3>${escapeHTML(article.title)}</h3></article>`).join('') : '<p>No matching stories.</p>';
}

function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
}

async function loadNews() {
  setStatus('Loading live headlines…');
  const keys = Object.keys(SECTIONS);
  const results = await Promise.allSettled(keys.map(fetchSection));
  const failed = results.filter(result => result.status === 'rejected').length;
  const loaded = results.length - failed;

  renderHome();
  if (activePage !== 'home') renderCategory();

  if (!loaded) {
    setStatus('The Guardian API could not load the news. Check the API key or connection and try again.', true);
    return;
  }
  setStatus(failed ? 'Some news sections could not be loaded.' : '', failed > 0);
}

document.querySelector('#today').textContent = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
loadNews();

document.addEventListener('click', event => {
  const sectionLink = event.target.closest('[data-section]');
  if (sectionLink) { event.preventDefault(); showPage(sectionLink.dataset.section); return; }
  if (event.target.closest('[data-home]')) { event.preventDefault(); showPage('home'); return; }
  if (event.target.closest('#retry-news')) { loadNews(); return; }
  if (event.target.closest('a')) return;
  const storyNode = event.target.closest('[data-story]');
  if (storyNode) {
    const article = allArticles().find(item => articleId(item) === storyNode.dataset.story);
    if (article) openArticle(article);
  }
});

document.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-story]')) {
    event.preventDefault();
    const article = allArticles().find(item => articleId(item) === event.target.dataset.story);
    if (article) openArticle(article);
  }
  if (event.key === 'Escape') {
    document.querySelector('#search-dialog').close();
    document.querySelector('#article-dialog').close();
  }
});

document.querySelector('#menu-toggle').addEventListener('click', () => document.querySelector('#main-nav').classList.toggle('menu-open'));
document.querySelector('#search-open').addEventListener('click', () => document.querySelector('#search-dialog').showModal());
document.querySelector('#search-close').addEventListener('click', () => document.querySelector('#search-dialog').close());
document.querySelector('#article-close').addEventListener('click', () => document.querySelector('#article-dialog').close());
document.querySelector('#search-input').addEventListener('input', event => searchArticles(event.target.value));
document.querySelector('#load-more').addEventListener('click', () => { visibleCount += 6; renderCategory(); });