// League of Customs - Lore tab controller.

function getLoreDDragonPatch() {
  return (typeof LOL_DATA !== 'undefined' && LOL_DATA.version) ? LOL_DATA.version : ((window.lolData && window.lolData.latestPatch) ? window.lolData.latestPatch : '16.20.1');
}

// ============================================================================
// LORE TAB — everything shown here comes from the official League of Legends Universe
// (universe.leagueoflegends.com): lore_official_data.js, champion_lore_data.js and
// comic_data.js are generated from Riot's own data. No invented text, dates or relations.
// ============================================================================

const LORE_UNIVERSE_URL = 'https://universe.leagueoflegends.com/en_us/';

const LORE_REGION_THEME = {
  'bandle-city': '#ff99c8', bilgewater: '#2a9d8f', demacia: '#5bc0be', freljord: '#00b4d8',
  ionia: '#e0aaff', ixtal: '#52b788', 'mount-targon': '#9d4edd', noxus: '#e63946',
  piltover: '#ffd166', 'shadow-isles': '#2ec4b6', shurima: '#f4a261', void: '#b5179e',
  zaun: '#06d6a0', unaffiliated: '#4361ee'
};

// Local art for a faction slug ("unaffiliated" uses the Runeterra crest and cover).
function loreFactionAsset(slug) {
  return (!slug || slug === 'unaffiliated' || slug === 'runeterra') ? 'runeterra' : slug;
}

function loreRegionName(slug) {
  if (!slug || slug === 'unaffiliated' || slug === 'runeterra') return 'Unaffiliated';
  const r = LORE_REGIONS.find(x => x.id === slug);
  return r ? r.name : slug;
}

const _loreOfficial = (typeof LORE_OFFICIAL !== 'undefined') ? LORE_OFFICIAL : { regions: [], unaffiliated: [], stories: [], connections: [] };

const LORE_REGIONS = _loreOfficial.regions.map(r => ({
  id: r.id,
  name: r.name,
  overview: r.overview,            // official paragraphs
  gallery: r.gallery,              // official art + captions
  champions: r.champions,
  url: r.url,
  cover: `assets/covers/${loreFactionAsset(r.id)}.jpg`,
  crest: `assets/icons/crests/${loreFactionAsset(r.id)}.png`,
  themeColor: LORE_REGION_THEME[r.id] || '#c8aa6e'
})).concat([{
  id: 'unaffiliated',
  name: 'Unaffiliated',
  overview: ['Champions listed on the official Universe site without a home region.'],
  gallery: [],
  champions: _loreOfficial.unaffiliated,
  url: LORE_UNIVERSE_URL + 'champions/',
  cover: 'assets/covers/runeterra.jpg',
  crest: 'assets/icons/crests/runeterra.png',
  themeColor: LORE_REGION_THEME.unaffiliated
}]);

const LORE_STORIES = _loreOfficial.stories;
const LORE_CONNECTIONS = _loreOfficial.connections;

function loreChampCount() {
  return (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? Object.keys(CHAMPION_LORE_DATABASE).length : 0;
}

function loreChampName(id) {
  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  return db[id] ? db[id].name : id;
}

// True when Data Dragon has this champion (a brand-new champion can be on the Universe site first).
function loreInDDragon(id) {
  return typeof LOL_DATA === 'undefined' || !LOL_DATA.champions || LOL_DATA.champions.some(c => c.id === id);
}

function loreChampIcon(id) {
  if (!loreInDDragon(id)) {
    const c = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE[id] : null;
    if (c && c.image) return c.image;
  }
  return `https://ddragon.leagueoflegends.com/cdn/${getLoreDDragonPatch()}/img/champion/${id}.png`;
}

function loreChampSplash(c) {
  if (!loreInDDragon(c.id) && c.image) return c.image;
  return `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg`;
}

// Opens a universe.leagueoflegends.com page in the user's browser.
function openLoreSource(url) {
  if (!url || !/^https:\/\/universe\.leagueoflegends\.com\//.test(url)) return;
  if (typeof openExternalUrl === 'function') openExternalUrl(null, url);
}

function loreSourceButton(url, label) {
  return `<button type="button" class="lore-source-btn" onclick="event.stopPropagation(); openLoreSource('${escapeHtml(url)}')" title="${escapeHtml(url)}">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
    <span>${escapeHtml(label || 'Official source')}</span>
  </button>`;
}

const LORE_SOURCE_NOTE = 'Source: League of Legends Universe (universe.leagueoflegends.com) &copy; Riot Games';

let _activeLoreSubTab = 'hub';
let _loreChampFilter = { query: '', region: 'all', role: 'all' };
let _loreStoryFilter = { query: '', region: 'all' };
let _loreConnFilter = { query: '', region: 'all' };

function initLoreTab() {
  renderLoreSubTabs();
  switchLoreSubTab(_activeLoreSubTab);
}

function switchLoreSubTab(tabKey) {
  if (tabKey === 'sagas' || tabKey === 'timeline') tabKey = 'stories';
  if (tabKey === 'oracle') tabKey = 'connections';
  _activeLoreSubTab = tabKey;

  document.querySelectorAll('.lore-subtab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabKey);
  });

  const views = [
    { key: 'hub', el: document.getElementById('loreViewHub') },
    { key: 'regions', el: document.getElementById('loreViewRegions') },
    { key: 'map', el: document.getElementById('loreViewMap') },
    { key: 'champions', el: document.getElementById('loreViewChampions') },
    { key: 'stories', el: document.getElementById('loreViewStories') },
    { key: 'comics', el: document.getElementById('loreViewComics') },
    { key: 'connections', el: document.getElementById('loreViewConnections') }
  ];

  views.forEach(v => {
    if (v.el) {
      const isActive = (v.key === tabKey);
      v.el.style.display = isActive ? 'block' : 'none';
      v.el.classList.toggle('active', isActive);
    }
  });

  const hdrSub = document.getElementById('loreHeaderSub');
  const hdrBadge = document.getElementById('loreHeaderBadge');
  const activeBreadcrumb = document.getElementById('loreActiveBreadcrumb');
  const champs = loreChampCount();
  const comics = getLoreComicCatalog();

  const metaMap = {
    hub: { name: "Overview", sub: "Official lore from the League of Legends Universe: regions, champion biographies, short stories and comics.", badge: "OFFICIAL LORE" },
    regions: { name: "Regions", sub: `The ${LORE_REGIONS.length - 1} regions of the official Universe site, with their official descriptions and art.`, badge: `${LORE_REGIONS.length - 1} REGIONS` },
    map: { name: "World Map", sub: "Map of Runeterra. Click a region to read about it.", badge: "WORLD MAP" },
    champions: { name: "Champion Biographies", sub: `Official biographies of all ${champs} champions.`, badge: `${champs} CHAMPIONS` },
    stories: { name: "Short Stories", sub: `${LORE_STORIES.length} official short stories. Read them here or on the Universe site.`, badge: `${LORE_STORIES.length} STORIES` },
    comics: { name: "Comics", sub: "Official comics published on the League of Legends Universe.", badge: `${comics.length} COMICS` },
    connections: { name: "Connections", sub: "Champions Riot lists as related, with the line from their official biography that links them.", badge: `${LORE_CONNECTIONS.length} CONNECTIONS` }
  };

  if (metaMap[tabKey]) {
    if (hdrSub) hdrSub.textContent = metaMap[tabKey].sub;
    if (hdrBadge) hdrBadge.textContent = metaMap[tabKey].badge;
    if (activeBreadcrumb) activeBreadcrumb.textContent = metaMap[tabKey].name;
  }

  if (tabKey === 'hub') renderLoreHub();
  else if (tabKey === 'regions') renderLoreRegionsGrid();
  else if (tabKey === 'map') renderInteractiveMap();
  else if (tabKey === 'champions') renderLoreChampions();
  else if (tabKey === 'stories') renderLoreStories();
  else if (tabKey === 'comics') renderLoreComics();
  else if (tabKey === 'connections') renderLoreConnections();
}

function renderLoreSubTabs() {
  const container = document.getElementById('loreSubTabsBar');
  if (!container) return;

  const tabs = [
    { id: 'hub', label: 'Overview', badge: '',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>` },
    { id: 'regions', label: 'Regions', badge: String(LORE_REGIONS.length - 1),
      icon: `<img src="assets/icons/crests/runeterra.png" class="subtab-asset-ico" alt="">` },
    { id: 'map', label: 'World Map', badge: '',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>` },
    { id: 'champions', label: 'Champions', badge: String(loreChampCount()),
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>` },
    { id: 'stories', label: 'Short Stories', badge: String(LORE_STORIES.length),
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>` },
    { id: 'comics', label: 'Comics', badge: String(getLoreComicCatalog().length),
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>` },
    { id: 'connections', label: 'Connections', badge: String(LORE_CONNECTIONS.length),
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="6" r="3"></circle><circle cx="18" cy="18" r="3"></circle><line x1="8.6" y1="10.7" x2="15.4" y2="7.3"></line><line x1="8.6" y1="13.3" x2="15.4" y2="16.7"></line></svg>` }
  ];

  container.innerHTML = tabs.map(t => {
    const isActive = (_activeLoreSubTab === t.id);
    return `
      <button class="lore-subtab-btn ${isActive ? 'active' : ''}" data-tab="${t.id}" title="${escapeHtml(t.label)}" onclick="switchLoreSubTab('${t.id}')">
        <span class="subtab-icon-wrap">${t.icon}</span>
        <span class="subtab-text">${t.label}</span>
        ${t.badge ? `<span class="subtab-badge">${t.badge}</span>` : ''}
      </button>
    `;
  }).join('');
}

function renderLoreHub() {
  const container = document.getElementById('loreViewHub');
  if (!container) return;

  const comics = getLoreComicCatalog();
  const totalIssues = comics.reduce((acc, c) => acc + (c.issues ? c.issues.length : 1), 0);
  const champs = loreChampCount();
  const latest = LORE_STORIES[0];
  const ashe = comics.find(c => c.id === 'ashewarmother');

  const portal = (tab, cover, crest, tag, title, desc, link) => `
    <div class="lore-portal-card" onclick="switchLoreSubTab('${tab}')">
      <div class="lore-portal-cover" style="background-image: url('assets/covers/${cover}.jpg');">
        <span class="lore-portal-tag">${tag}</span>
        <img src="assets/icons/crests/${crest}.png" class="lore-portal-crest" alt="">
      </div>
      <div class="lore-portal-body">
        <h3 class="lore-portal-title">${title}</h3>
        <p class="lore-portal-desc">${desc}</p>
        <span class="lore-portal-link">${link} &rarr;</span>
      </div>
    </div>`;

  container.innerHTML = `
    <div class="lore-hub-wrap">
      <div class="lore-hub-hero">
        <div class="lore-hub-hero-ambient"></div>
        <div class="lore-hub-hero-content">
          <div class="lore-hub-brand-pill">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
            <span>OFFICIAL LORE &bull; LEAGUE OF LEGENDS UNIVERSE</span>
          </div>
          <h1 class="lore-hub-hero-title">THE LORE OF RUNETERRA</h1>
          <p class="lore-hub-hero-desc">Everything in this tab is Riot's own text and art from the League of Legends Universe site. Each page links to its official source.</p>
          <div class="lore-hub-stats-bar">
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('regions')"><div class="lore-hub-stat-val">${LORE_REGIONS.length - 1}</div><div class="lore-hub-stat-label">Regions</div></div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('champions')"><div class="lore-hub-stat-val">${champs}</div><div class="lore-hub-stat-label">Biographies</div></div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('stories')"><div class="lore-hub-stat-val">${LORE_STORIES.length}</div><div class="lore-hub-stat-label">Short Stories</div></div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('comics')"><div class="lore-hub-stat-val">${comics.length}</div><div class="lore-hub-stat-label">Comics (${totalIssues} issues)</div></div>
          </div>
        </div>
      </div>

      <div class="lore-hub-spotlight-row">
        ${ashe ? `
        <div class="lore-spotlight-card comic-spotlight">
          <div class="lore-spotlight-bg" style="background-image: linear-gradient(135deg, rgba(1,10,19,0.85) 0%, rgba(1,10,19,0.95) 100%), url('assets/covers/freljord.jpg');"></div>
          <div class="lore-spotlight-badge">COMIC</div>
          <h3 class="lore-spotlight-title">${escapeHtml(ashe.title)}</h3>
          <p class="lore-spotlight-desc">${escapeHtml((ashe.synopsis || '').split('\n')[0])}</p>
          <div class="lore-spotlight-actions">
            <button type="button" class="lore-btn-primary" onclick="openComicReader('ashewarmother', 1)">READ ISSUE #1</button>
            <button type="button" class="lore-btn-secondary" onclick="switchLoreSubTab('comics')">ALL COMICS &rarr;</button>
          </div>
        </div>` : ''}
        ${latest ? `
        <div class="lore-spotlight-card saga-spotlight">
          <div class="lore-spotlight-bg" style="background-image: linear-gradient(135deg, rgba(1,10,19,0.82) 0%, rgba(1,10,19,0.95) 100%), url('${escapeHtml(latest.image)}');"></div>
          <div class="lore-spotlight-badge">LATEST SHORT STORY &bull; ${escapeHtml(latest.date)}</div>
          <h3 class="lore-spotlight-title">${escapeHtml(latest.title)}</h3>
          <p class="lore-spotlight-desc">${escapeHtml(latest.teaser.slice(0, 220))}${latest.teaser.length > 220 ? '…' : ''}</p>
          <div class="lore-spotlight-actions">
            <button type="button" class="lore-btn-primary" onclick="openLoreStory('${escapeHtml(latest.slug)}')">READ STORY</button>
            <button type="button" class="lore-btn-secondary" onclick="switchLoreSubTab('stories')">ALL STORIES &rarr;</button>
          </div>
        </div>` : ''}
      </div>

      <div class="lore-hub-section-header">
        <div class="lore-section-label">EXPLORE</div>
        <h2 class="lore-section-heading">Sections</h2>
      </div>

      <div class="lore-hub-portals-grid">
        ${portal('regions', 'demacia', 'demacia', `${LORE_REGIONS.length - 1} REGIONS`, 'Regions', 'Official region descriptions, art and the champions who call each region home.', 'OPEN REGIONS')}
        ${portal('champions', 'ionia', 'ionia', `${champs} BIOGRAPHIES`, 'Champion Biographies', 'The full official biography, quote and related champions for every champion.', 'SEARCH BIOGRAPHIES')}
        ${portal('stories', 'shadow-isles', 'shadow-isles', `${LORE_STORIES.length} STORIES`, 'Short Stories', 'Every official short story, newest first, readable right here.', 'BROWSE STORIES')}
        ${portal('comics', 'noxus', 'noxus', `${comics.length} COMICS • ${totalIssues} ISSUES`, 'Comics', 'Official comics with their original pages, descriptions and credits.', 'BROWSE COMICS')}
        ${portal('map', 'piltover', 'piltover', 'WORLD MAP', 'World Map', 'Map of Runeterra with the location of each region.', 'OPEN MAP')}
        ${portal('connections', 'mount-targon', 'mount-targon', `${LORE_CONNECTIONS.length} CONNECTIONS`, 'Connections', 'How champions are linked, quoted straight from their official biographies.', 'SEE CONNECTIONS')}
      </div>
      <p class="lore-source-note">${LORE_SOURCE_NOTE}</p>
    </div>
  `;
}

function renderLoreRegionsGrid() {
  const container = document.getElementById('loreRegionsGrid');
  if (!container) return;

  container.innerHTML = LORE_REGIONS.map(r => `
    <div class="lore-region-card" onclick="openRegionDetailModal('${r.id}')" style="--region-theme:${r.themeColor};">
      <div class="lore-region-cover-wrap">
        <img class="lore-region-cover" src="${r.cover}" alt="${escapeHtml(r.name)}" onerror="this.src='assets/covers/runeterra.jpg'">
        <div class="lore-region-cover-overlay"></div>
        <img class="lore-region-crest-mini" src="${r.crest}" alt="">
      </div>
      <div class="lore-region-content">
        <div class="lore-region-name-row">
          <span class="lore-region-name">${escapeHtml(r.name)}</span>
          <span class="lore-region-badge">${r.champions.length} Champions</span>
        </div>
        <p class="lore-region-desc">${escapeHtml(r.overview[0] || '')}</p>
        <div class="lore-region-footer">
          <span class="lore-region-ideals">${r.gallery.length ? `${r.gallery.length} official images` : ''}</span>
          <button type="button" class="lore-region-explore-btn" onclick="event.stopPropagation(); openRegionDetailModal('${r.id}')">EXPLORE &rarr;</button>
        </div>
      </div>
    </div>
  `).join('');
}

function loreOpenModal(titleText, html) {
  const modal = document.getElementById('loreModal');
  const title = document.getElementById('loreModalTitle');
  const body = document.getElementById('loreModalBody');
  if (!modal || !body) return null;
  if (title) title.innerText = titleText;
  body.innerHTML = html;
  body.scrollTop = 0;
  modal.classList.add('active', 'open');
  modal.style.display = 'flex';
  return body;
}

function loreChampChip(cId) {
  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  const c = db[cId];
  const name = c ? c.name : cId;
  const title = c ? c.title : '';
  return `
    <div class="lore-champ-chip" onclick="openChampionBiographyModal('${cId}')" title="Read ${escapeHtml(name)}'s biography">
      <img src="${loreChampIcon(cId)}" alt="" onerror="this.src='assets/app.png'">
      <div class="lore-champ-chip-info">
        <span class="lore-champ-chip-name">${escapeHtml(name)}</span>
        ${title ? `<span class="lore-champ-chip-sub">${escapeHtml(title)}</span>` : ''}
      </div>
    </div>`;
}

function openRegionDetailModal(regionId) {
  if (regionId === 'runeterra') regionId = 'unaffiliated';
  const r = LORE_REGIONS.find(x => x.id === regionId);
  if (!r) return;

  const galleryHtml = r.gallery.length ? `
    <div class="lore-champs-section">
    <div class="lore-section-label">OFFICIAL ART &amp; CAPTIONS</div>
    <div class="lore-gallery-grid">
      ${r.gallery.map(g => `
        <figure class="lore-gallery-item">
          <img src="${escapeHtml(g.image)}" alt="${escapeHtml(g.title)}" loading="lazy" onerror="this.closest('figure').style.display='none'">
          <figcaption>
            ${g.title ? `<b>${escapeHtml(g.title)}</b>` : ''}
            ${g.text ? `<span>${escapeHtml(g.text)}</span>` : ''}
          </figcaption>
        </figure>`).join('')}
    </div>
    </div>` : '';

  loreOpenModal(r.name.toUpperCase(), `
    <div class="lore-region-hero" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.2) 0%, rgba(1,10,19,0.95) 100%), url('${r.cover}');">
      <img class="lore-region-hero-crest" src="${r.crest}" alt="">
      <div class="lore-region-hero-meta">
        <h2 class="lore-region-hero-title">${escapeHtml(r.name)}</h2>
        <div class="lore-region-hero-sub">${r.champions.length} champions</div>
      </div>
    </div>

    <div class="lore-article-body">
      ${r.overview.map(p => `<p>${escapeHtml(p)}</p>`).join('')}
      <div class="lore-source-row">${loreSourceButton(r.url, 'Read on the Universe site')}</div>
    </div>

    ${galleryHtml}

    <div class="lore-champs-section">
      <div class="lore-section-label">CHAMPIONS (${r.champions.length})</div>
      <div class="lore-champs-grid">${r.champions.map(loreChampChip).join('')}</div>
    </div>
  `);
}

// ---------------------------------------------------------------------------
// SHORT STORIES (official). The text is fetched from the Universe API by the host and cached.
// ---------------------------------------------------------------------------

function loreStoryMatches(s) {
  const q = (_loreStoryFilter.query || '').toLowerCase().trim();
  if (_loreStoryFilter.region !== 'all' && !(s.regions || []).includes(_loreStoryFilter.region)) return false;
  if (!q) return true;
  return s.title.toLowerCase().includes(q) || (s.champions || []).some(id => loreChampName(id).toLowerCase().includes(q));
}

function loreRegionOptions(selected, withUnaffiliated) {
  return `<option value="all" ${selected === 'all' ? 'selected' : ''}>All regions</option>` +
    LORE_REGIONS.filter(r => withUnaffiliated || r.id !== 'unaffiliated')
      .map(r => `<option value="${r.id}" ${selected === r.id ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('');
}

function renderLoreStories(onlyGrid) {
  const container = document.getElementById('loreViewStories');
  if (!container) return;
  const list = LORE_STORIES.filter(loreStoryMatches);

  const cards = list.map(s => `
    <div class="lore-saga-card" onclick="openLoreStory('${escapeHtml(s.slug)}')">
      <div class="lore-saga-cover" style="background-image:url('${escapeHtml(s.image)}');">
        ${(s.regions || []).length ? `<span class="lore-saga-tag">${escapeHtml(s.regions.map(loreRegionName).join(' • '))}</span>` : ''}
      </div>
      <div class="lore-saga-body">
        <div class="lore-saga-meta">
          <span>${escapeHtml(s.date)}</span>
          ${s.minutes ? `<span>${s.minutes} min read</span>` : ''}
        </div>
        <h3 class="lore-saga-title">${escapeHtml(s.title)}</h3>
        ${s.byline ? `<div class="lore-saga-subtitle">${escapeHtml(s.byline)}</div>` : ''}
        <p class="lore-saga-excerpt">${escapeHtml(s.teaser.slice(0, 180))}${s.teaser.length > 180 ? '…' : ''}</p>
        <div class="lore-story-champs">${(s.champions || []).slice(0, 5).map(id => `<img src="${loreChampIcon(id)}" title="${escapeHtml(loreChampName(id))}" alt="" onerror="this.style.display='none'">`).join('')}</div>
      </div>
    </div>`).join('') || '<div class="lore-empty-note">No stories match this search.</div>';

  const grid = document.getElementById('loreStoriesGrid');
  if (onlyGrid && grid) {
    grid.innerHTML = cards;
    const cnt = document.getElementById('loreStoriesCount');
    if (cnt) cnt.innerHTML = `<b>${list.length}</b> / ${LORE_STORIES.length} stories`;
    return;
  }

  container.innerHTML = `
    <div class="lore-archive-search-bar">
      <div class="lore-archive-input-wrap">
        <svg class="lore-search-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="text" class="lore-archive-input" placeholder="Search by story title or champion..." value="${escapeHtml(_loreStoryFilter.query)}" oninput="_loreStoryFilter.query=this.value; renderLoreStories(true)">
      </div>
      <div class="lore-archive-filters-row">
        <div class="lore-filter-select-wrap">
          <span class="lore-filter-label">REGION:</span>
          <select class="lore-filter-select" onchange="_loreStoryFilter.region=this.value; renderLoreStories(true)">${loreRegionOptions(_loreStoryFilter.region, false)}</select>
        </div>
        <div class="lore-archive-count-badge" id="loreStoriesCount"><b>${list.length}</b> / ${LORE_STORIES.length} stories</div>
      </div>
    </div>
    <div class="lore-sagas-grid" id="loreStoriesGrid">${cards}</div>
    <p class="lore-source-note">${LORE_SOURCE_NOTE}</p>
  `;
}

let _loreStoryPending = null;

function openLoreStory(slug) {
  const s = LORE_STORIES.find(x => x.slug === slug);
  if (!s) return;
  _loreStoryPending = slug;
  const body = loreOpenModal(s.title.toUpperCase(), `
    <div class="lore-saga-reader-hdr" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.3) 0%, rgba(1,10,19,0.98) 100%), url('${escapeHtml(s.image)}');">
      <h1 class="lore-reader-title">${escapeHtml(s.title)}</h1>
      ${s.byline ? `<div class="lore-reader-sub">${escapeHtml(s.byline)}</div>` : ''}
      <div class="lore-reader-meta"><span>Published ${escapeHtml(s.date)}</span>${s.minutes ? ` &bull; <span>${s.minutes} min read</span>` : ''}</div>
      <div class="lore-source-row">${loreSourceButton(s.url, 'Read on the Universe site')}</div>
    </div>
    <div class="lore-reader-text" id="loreStoryText">
      <p class="lore-story-loading">Loading the story from the League of Legends Universe…</p>
    </div>
    ${(s.champions || []).length ? `<div class="lore-champs-section"><div class="lore-section-label">FEATURED CHAMPIONS</div><div class="lore-champs-grid">${s.champions.map(loreChampChip).join('')}</div></div>` : ''}
  `);
  if (!body) return;

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage('get-universe-story:' + slug);
  } else {
    const el = document.getElementById('loreStoryText');
    if (el) el.innerHTML = `<p>${escapeHtml(s.teaser)}</p><p class="lore-story-loading">Open the desktop app or the Universe site to read the full story.</p>`;
  }
}

// Called from app.js when the host answers "get-universe-story:".
function handleUniverseStory(data) {
  if (!data || data.slug !== _loreStoryPending) return;
  const el = document.getElementById('loreStoryText');
  if (!el) return;
  if (data.universeStoryType !== 'story' || !data.story || !data.story.story) {
    el.innerHTML = `<p class="lore-story-loading">${escapeHtml(data.error || 'Could not load this story.')}</p>
      <button type="button" class="btn btn-primary" onclick="openLoreStory('${escapeHtml(data.slug)}')">TRY AGAIN</button>`;
    return;
  }
  const sections = data.story.story['story-sections'] || [];
  const html = sections.map(sec => {
    const head = sec.title ? `<h3>${escapeHtml(sec.title)}</h3>` : '';
    const parts = (sec['story-subsections'] || []).map(sub => sub.content || '').join('');
    return head + parts;
  }).join('<hr class="lore-story-break">');
  el.innerHTML = '';
  el.appendChild(sanitizeHtmlFragment(html));
}

// ---------------------------------------------------------------------------
// CONNECTIONS: official "related champions" + the sentence from the official biography.
// ---------------------------------------------------------------------------

function renderLoreConnections(onlyGrid) {
  const container = document.getElementById('loreViewConnections');
  if (!container) return;
  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  const q = (_loreConnFilter.query || '').toLowerCase().trim();
  const reg = _loreConnFilter.region;

  const list = LORE_CONNECTIONS.filter(c => {
    const A = db[c.a], B = db[c.b];
    if (!A || !B) return false;
    if (reg !== 'all' && A.faction !== reg && B.faction !== reg) return false;
    if (q && !A.name.toLowerCase().includes(q) && !B.name.toLowerCase().includes(q)) return false;
    return true;
  });

  const cards = list.map(c => `
    <div class="lore-rivalry-card lore-conn-card">
      <div class="lore-rivalry-pair">
        <div class="lore-rival-champ" onclick="openChampionBiographyModal('${c.a}')" title="Read ${escapeHtml(loreChampName(c.a))}'s biography">
          <img src="${loreChampIcon(c.a)}" alt="" onerror="this.src='assets/app.png'">
          <span class="lore-rival-name">${escapeHtml(loreChampName(c.a))}</span>
        </div>
        <div class="lore-rival-vs bond">&amp;</div>
        <div class="lore-rival-champ" onclick="openChampionBiographyModal('${c.b}')" title="Read ${escapeHtml(loreChampName(c.b))}'s biography">
          <img src="${loreChampIcon(c.b)}" alt="" onerror="this.src='assets/app.png'">
          <span class="lore-rival-name">${escapeHtml(loreChampName(c.b))}</span>
        </div>
      </div>
      <blockquote class="lore-rival-desc lore-conn-quote">“${escapeHtml(c.quote)}”</blockquote>
      <div class="lore-conn-source">From ${escapeHtml(loreChampName(c.a))}'s official biography ${loreSourceButton(c.url, 'Source')}</div>
    </div>`).join('') || '<div class="lore-empty-note">No connections match this search.</div>';

  const grid = document.getElementById('loreConnGrid');
  if (onlyGrid && grid) {
    grid.innerHTML = cards;
    const cnt = document.getElementById('loreConnCount');
    if (cnt) cnt.innerHTML = `<b>${list.length}</b> / ${LORE_CONNECTIONS.length}`;
    return;
  }

  container.innerHTML = `
    <div class="lore-oracle-intro">
      <div class="lore-oracle-badge">OFFICIAL CONNECTIONS</div>
      <h2>How champions are connected</h2>
      <p>Each pair is listed as related on the official Universe site. The quote is the line from the official biography that names the other champion.</p>
    </div>
    <div class="lore-archive-search-bar">
      <div class="lore-archive-input-wrap">
        <svg class="lore-search-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="text" class="lore-archive-input" placeholder="Search a champion..." value="${escapeHtml(_loreConnFilter.query)}" oninput="_loreConnFilter.query=this.value; renderLoreConnections(true)">
      </div>
      <div class="lore-archive-filters-row">
        <div class="lore-filter-select-wrap">
          <span class="lore-filter-label">REGION:</span>
          <select class="lore-filter-select" onchange="_loreConnFilter.region=this.value; renderLoreConnections(true)">${loreRegionOptions(_loreConnFilter.region, true)}</select>
        </div>
        <div class="lore-archive-count-badge" id="loreConnCount"><b>${list.length}</b> / ${LORE_CONNECTIONS.length}</div>
      </div>
    </div>
    <div class="lore-rivalries-grid" id="loreConnGrid">${cards}</div>
    <p class="lore-source-note">${LORE_SOURCE_NOTE}</p>
  `;
}

// ============================================================================
// CHAMPION BIOGRAPHIES
// ============================================================================

function renderLoreChampions(onlyGrid = false) {
  const container = document.getElementById('loreViewChampions');
  if (!container) return;

  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  let champKeys = Object.keys(db);

  // Filter champions
  const q = (_loreChampFilter.query || '').toLowerCase().trim();
  const reg = _loreChampFilter.region || 'all';
  const role = _loreChampFilter.role || 'all';

  let filtered = champKeys.map(k => db[k]).filter(c => {
    if (!c) return false;
    if (q) {
      const matchName = (c.name || '').toLowerCase().includes(q);
      const matchTitle = (c.title || '').toLowerCase().includes(q);
      const matchId = (c.id || '').toLowerCase().includes(q);
      if (!matchName && !matchTitle && !matchId) return false;
    }
    if (reg !== 'all' && (c.faction || 'unaffiliated') !== reg) {
      return false;
    }
    if (role !== 'all') {
      const roles = (c.roles || []).map(r => (r || '').toLowerCase());
      if (!roles.includes(role.toLowerCase())) return false;
    }
    return true;
  });

  const patch = getLoreDDragonPatch();

  const cardsHtml = filtered.map(c => {
    const iconUrl = loreChampIcon(c.id);
    const faction = c.faction || 'unaffiliated';
    const crestUrl = `assets/icons/crests/${loreFactionAsset(faction)}.png`;
    const regionLabel = loreRegionName(faction);
    const src = c.blurb || c.lore || '';
    const excerpt = escapeHtml(src.length > 140 ? src.substring(0, 140).replace(/\s+\S*$/, '') + '…' : src);
    const roleTag = (c.roles && c.roles[0]) ? c.roles[0] : '';

    return `
      <div class="lore-archive-card" onclick="openChampionBiographyModal('${c.id}')" title="Read ${escapeHtml(c.name)}'s biography">
        <div class="lore-archive-card-hdr">
          <img class="lore-archive-avatar" src="${iconUrl}" alt="${c.name}" onerror="this.src='assets/app.png'">
          <div class="lore-archive-hdr-meta">
            <div class="lore-archive-name-row">
              <span class="lore-archive-name">${c.name}</span>
              <img class="lore-archive-crest" src="${crestUrl}" alt="" title="${escapeHtml(regionLabel)}">
            </div>
            <span class="lore-archive-title">${escapeHtml(c.title || '')}</span>
            <div class="lore-archive-tags-row">
              <span class="lore-archive-faction-tag">${escapeHtml(regionLabel.toUpperCase())}</span>
              ${roleTag ? `<span class="lore-archive-role-tag">${escapeHtml(roleTag)}</span>` : ''}
            </div>
          </div>
        </div>
        <p class="lore-archive-excerpt">${excerpt}</p>
        <div class="lore-archive-footer">
          <span class="lore-archive-read-btn">READ BIOGRAPHY &rarr;</span>
        </div>
      </div>
    `;
  }).join('');

  const gridEl = document.getElementById('loreChampArchiveGrid');
  const countEl = document.getElementById('loreChampCountBadge');
  const clearBtn = document.getElementById('loreChampSearchClearBtn');

  if (onlyGrid && gridEl && countEl) {
    gridEl.innerHTML = cardsHtml;
    countEl.innerHTML = `<b>${filtered.length}</b> / ${champKeys.length} Champions`;
    if (clearBtn) clearBtn.style.display = _loreChampFilter.query ? 'inline-block' : 'none';
    return;
  }

  container.innerHTML = `
    <div class="lore-archive-hdr-layout">
      <div class="lore-archive-search-bar">
        <div class="lore-archive-input-wrap">
          <svg class="lore-search-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input type="text" id="loreChampSearchInput" class="lore-archive-input" placeholder="Search champion by name or title..." value="${escapeHtml(_loreChampFilter.query)}" oninput="onLoreChampSearch(this.value)">
          <button id="loreChampSearchClearBtn" class="lore-search-clear" onclick="clearLoreChampSearch()" style="display:${_loreChampFilter.query ? 'inline-block' : 'none'};">&times;</button>
        </div>

        <div class="lore-archive-filters-row">
          <div class="lore-filter-select-wrap">
            <span class="lore-filter-label">REGION:</span>
            <select class="lore-filter-select" onchange="onLoreChampRegionChange(this.value)">
              ${loreRegionOptions(reg, true)}
            </select>
          </div>

          <div class="lore-filter-select-wrap">
            <span class="lore-filter-label">ROLE:</span>
            <select class="lore-filter-select" onchange="onLoreChampRoleChange(this.value)">
              <option value="all" ${role === 'all' ? 'selected' : ''}>All Roles</option>
              <option value="fighter" ${role === 'fighter' ? 'selected' : ''}>Fighter</option>
              <option value="mage" ${role === 'mage' ? 'selected' : ''}>Mage</option>
              <option value="assassin" ${role === 'assassin' ? 'selected' : ''}>Assassin</option>
              <option value="marksman" ${role === 'marksman' ? 'selected' : ''}>Marksman</option>
              <option value="tank" ${role === 'tank' ? 'selected' : ''}>Tank</option>
              <option value="support" ${role === 'support' ? 'selected' : ''}>Support</option>
            </select>
          </div>

          <div class="lore-archive-count-badge" id="loreChampCountBadge">
            <b>${filtered.length}</b> / ${champKeys.length} Champions
          </div>
        </div>
      </div>
    </div>

    <div class="lore-archive-grid" id="loreChampArchiveGrid">
      ${cardsHtml}
    </div>
  `;
}

function onLoreChampSearch(val) {
  _loreChampFilter.query = val;
  renderLoreChampions(true);
}

function clearLoreChampSearch() {
  _loreChampFilter.query = '';
  const input = document.getElementById('loreChampSearchInput');
  if (input) input.value = '';
  renderLoreChampions(true);
}

function onLoreChampRegionChange(val) {
  _loreChampFilter.region = val;
  renderLoreChampions(true);
}

function onLoreChampRoleChange(val) {
  _loreChampFilter.role = val;
  renderLoreChampions(true);
}

function openChampionBiographyModal(champId) {
  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  const c = db[champId];
  if (!c) return;

  const iconUrl = loreChampIcon(c.id);
  const splashUrl = loreChampSplash(c);
  const faction = c.faction || 'unaffiliated';
  const asset = loreFactionAsset(faction);
  const regionCrest = `assets/icons/crests/${asset}.png`;
  const regionCover = `assets/covers/${asset}.jpg`;
  const regionName = loreRegionName(faction);

  const paragraphs = String(c.lore || c.blurb || '').split(/\n+/).map(p => p.trim()).filter(Boolean);
  const wordCount = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(1, Math.round(wordCount / 200));
  const loreText = paragraphs.map((p, idx) => `<p class="lore-bio-p ${idx === 0 && /^[A-Za-z]/.test(p) ? 'drop-cap-p' : ''}">${escapeHtml(p)}</p>`).join('');

  const related = (c.related || []).filter(id => db[id]);
  const relatedHtml = related.length
    ? related.map(id => `
        <div class="lore-rel-chip ally" onclick="openChampionBiographyModal('${id}')" title="Read ${escapeHtml(db[id].name)}'s biography">
          <img src="${loreChampIcon(id)}" alt="" onerror="this.src='assets/app.png'">
          <span>${escapeHtml(db[id].name)}</span>
        </div>`).join('')
    : '<span class="lore-rel-none">None listed</span>';

  const links = LORE_CONNECTIONS.filter(x => x.a === c.id || x.b === c.id);
  const linksHtml = links.length ? `
        <div class="lore-side-box">
          <div class="lore-side-title">IN THE BIOGRAPHIES</div>
          ${links.slice(0, 4).map(x => `<p class="lore-side-quote">“${escapeHtml(x.quote)}”<span>— ${escapeHtml(loreChampName(x.a))}'s biography</span></p>`).join('')}
        </div>` : '';

  const stories = LORE_STORIES.filter(s => (s.champions || []).includes(c.id));
  const storiesHtml = stories.length ? `
        <div class="lore-side-box">
          <div class="lore-side-title">SHORT STORIES (${stories.length})</div>
          ${stories.slice(0, 6).map(s => `<button type="button" class="lore-side-story" onclick="openLoreStory('${escapeHtml(s.slug)}')">${escapeHtml(s.title)}<span>${escapeHtml(s.date.slice(0, 4))}</span></button>`).join('')}
        </div>` : '';

  loreOpenModal(`${c.name.toUpperCase()} — BIOGRAPHY`, `
    <div class="lore-bio-hero" style="background-image: linear-gradient(to bottom, rgba(1,10,19,0.3) 0%, rgba(1,10,19,0.92) 80%, #010a13 100%), url('${splashUrl}'), url('${regionCover}');">
      <div class="lore-bio-crest-watermark">
        <img src="${regionCrest}" alt="" onerror="this.style.display='none';">
      </div>
      <div class="lore-bio-hero-content">
        <img class="lore-bio-avatar" src="${iconUrl}" alt="" onerror="this.src='assets/app.png'">
        <div class="lore-bio-hero-text">
          <h1 class="lore-bio-name">${escapeHtml(c.name)}</h1>
          <div class="lore-bio-title">${escapeHtml(c.title || '')}</div>
          <div class="lore-bio-tags-row">
            <span class="lore-bio-region-tag" onclick="openRegionDetailModal('${faction}')" title="Open ${escapeHtml(regionName)}">
              <img src="${regionCrest}" alt="">
              <span>${escapeHtml(regionName.toUpperCase())}</span>
            </span>
            ${(c.roles || []).map(r => `<span class="lore-bio-role-tag">${escapeHtml(r)}</span>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="lore-bio-body-layout">
      <div class="lore-bio-main-col">
        ${c.quote ? `<blockquote class="lore-bio-quote">${escapeHtml(c.quote)}${c.quoteAuthor ? `<span>— ${escapeHtml(c.quoteAuthor)}</span>` : ''}</blockquote>` : ''}
        <div class="lore-bio-section-title-row">
          <div class="lore-bio-section-title">OFFICIAL BIOGRAPHY</div>
          <span class="lore-bio-readtime-badge">${wordCount.toLocaleString()} words &bull; ${readMins} min read</span>
        </div>
        <div class="lore-bio-text-wrap">${loreText}</div>
        <div class="lore-source-row">${loreSourceButton(c.url, 'Read on the Universe site')}<span class="lore-source-note-inline">${LORE_SOURCE_NOTE}</span></div>
      </div>

      <div class="lore-bio-side-col">
        <div class="lore-side-box">
          <div class="lore-side-title">RELATED CHAMPIONS</div>
          <div class="lore-rel-chips-grid">${relatedHtml}</div>
        </div>
        ${linksHtml}
        ${storiesHtml}
        ${loreInDDragon(c.id) ? `<div class="lore-side-box lore-wiki-jump-box">
          <div class="lore-side-title">IN THE WIKI</div>
          <p style="font-size:0.8rem;color:var(--grey-1);margin-bottom:10px;">Abilities, stats and skins.</p>
          <button type="button" class="lore-jump-wiki-btn" onclick="inspectChampionWiki('${c.id}')"><span>OPEN IN WIKI &rarr;</span></button>
        </div>` : ''}
      </div>
    </div>
  `);
}

function closeLoreModal() {
  const modal = document.getElementById('loreModal');
  if (modal) {
    modal.classList.remove('active');
    modal.classList.remove('open');
    modal.style.display = 'none';
  }
}

function inspectChampionWiki(champId) {
  closeLoreModal();
  if (typeof switchAppTab === 'function') {
    switchAppTab('wiki');
    setTimeout(() => {
      if (typeof openChampionWikiModal === 'function') {
        openChampionWikiModal(champId);
      }
    }, 150);
  }
}


// ============================================================================
// WORLD MAP
// ============================================================================

// Pin positions match the regions on the official map of Runeterra (percent of the 2048px image).
// Bandle City has no fixed place on the map and unaffiliated champions have no region, so neither gets a pin.
const LORE_MAP_PINS = [
  { id: "freljord", top: 34, left: 34 },
  { id: "demacia", top: 46, left: 29 },
  { id: "noxus", top: 42, left: 48 },
  { id: "ionia", top: 37, left: 75 },
  { id: "piltover", top: 51.5, left: 60 },
  { id: "zaun", top: 58, left: 60.5 },
  { id: "shurima", top: 67, left: 50 },
  { id: "mount-targon", top: 70, left: 39 },
  { id: "ixtal", top: 63, left: 67 },
  { id: "bilgewater", top: 59, left: 75 },
  { id: "shadow-isles", top: 69, left: 87 },
  { id: "void", top: 77, left: 64 }
].map(p => {
  const r = LORE_REGIONS.find(x => x.id === p.id);
  return Object.assign(p, { name: r ? r.name : p.id, theme: LORE_REGION_THEME[p.id] || '#c8aa6e', desc: r ? r.overview[0] : '' });
});

let _mapState = {
  scale: 1,
  x: 0,
  y: 0,
  isDragging: false,
  startX: 0,
  startY: 0,
  minScale: 0.75,
  maxScale: 3.5,
  selectedRegion: null
};

function renderInteractiveMap() {
  const container = document.getElementById('loreViewMap');
  if (!container) return;

  if (container.querySelector('#loreMapWrapper')) {
    setTimeout(() => applyMapTransform(false), 50);
    return;
  }

  const pinsHtml = LORE_MAP_PINS.map(p => {
    const regObj = LORE_REGIONS.find(r => r.id === p.id);
    const champCount = regObj ? regObj.champions.length : 0;
    const crestUrl = `assets/icons/crests/${p.id}.png`;

    return `
      <div class="lore-map-pin" id="mapPin_${p.id}" style="top: ${p.top}%; left: ${p.left}%; --pin-color: ${p.theme};" onclick="onMapPinClick('${p.id}', event)">
        <div class="lore-map-pin-pulse"></div>
        <div class="lore-map-pin-crest-wrap">
          <img src="${crestUrl}" alt="${p.name}" onerror="this.src='assets/icons/crests/runeterra.png'">
        </div>
        <span class="lore-map-pin-label">${p.name.toUpperCase()}</span>

        <div class="lore-map-pin-tooltip">
          <div class="lore-pin-tip-hdr">
            <img src="${crestUrl}" alt="${p.name}">
            <span>${p.name}</span>
          </div>
          <p>${escapeHtml(p.desc.length > 160 ? p.desc.slice(0, 160).replace(/\s+\S*$/, '') + '…' : p.desc)}</p>
          <div class="lore-pin-tip-meta">${champCount} Champions &bull; Click to Explore</div>
        </div>
      </div>
    `;
  }).join('');

  const quickJumpChips = LORE_MAP_PINS.map(p => {
    return `
      <button type="button" class="lore-map-quick-chip" onclick="flyMapToRegion('${p.id}')" style="--chip-color: ${p.theme};">
        <img src="assets/icons/crests/${p.id}.png" alt="${p.name}">
        <span>${p.name}</span>
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="lore-map-wrapper" id="loreMapWrapper">
      <!-- Map Top Toolbar -->
      <div class="lore-map-toolbar">
        <div class="lore-map-title-row">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
          <span class="lore-map-title">MAP OF RUNETERRA</span>
          <span class="lore-map-badge">DRAG, SCROLL TO ZOOM</span>
        </div>

        <div class="lore-map-controls">
          <button type="button" class="lore-map-ctrl-btn" onclick="zoomMap(0.25)" title="Zoom In (+)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          </button>
          <button type="button" class="lore-map-ctrl-btn" onclick="zoomMap(-0.25)" title="Zoom Out (-)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          </button>
          <button type="button" class="lore-map-ctrl-btn" onclick="resetMapView()" title="Reset View Center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg>
          </button>
          <button type="button" class="lore-map-ctrl-btn" onclick="toggleMapFullscreen()" title="Toggle Fullscreen">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
          </button>
        </div>
      </div>

      <!-- Quick Region Selector Bar -->
      <div class="lore-map-quick-bar">
        ${quickJumpChips}
      </div>

      <!-- Interactive Viewport Canvas -->
      <div class="lore-map-viewport" id="loreMapViewport" onmousedown="onMapMouseDown(event)" onwheel="onMapWheel(event)">
        <div class="lore-map-canvas" id="loreMapCanvas">
          <img class="lore-map-img" src="assets/covers/runeterra-map.jpg" alt="Map of Runeterra" draggable="false" onerror="this.src='assets/covers/runeterra.jpg'">
          ${pinsHtml}
        </div>
      </div>

      <!-- Floating Region Detail Flyout / Inspector -->
      <div class="lore-map-inspector" id="loreMapInspector" style="display:none;">
        <div class="lore-map-inspector-close" onclick="closeMapInspector()">&times;</div>
        <div id="loreMapInspectorBody"></div>
      </div>
    </div>
  `;

  setTimeout(initMapEvents, 50);
}

let _mapEventsAttached = false;
function initMapEvents() {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  if (!_mapEventsAttached) {
    window.addEventListener('mousemove', onMapMouseMove);
    window.addEventListener('mouseup', onMapMouseUp);
    _mapEventsAttached = true;
  }

  resetMapView();
}

function applyMapTransform(smooth = false) {
  const canvas = document.getElementById('loreMapCanvas');
  if (!canvas) return;
  canvas.style.transition = smooth ? 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
  canvas.style.transform = `translate(${_mapState.x}px, ${_mapState.y}px) scale(${_mapState.scale})`;
  canvas.style.setProperty('--map-inv', (1 / _mapState.scale).toFixed(4));
  canvas.querySelectorAll('.lore-map-pin').forEach(p => { p.style.transition = smooth ? '' : 'none'; });
}

function clampMapBounds() {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  const vpW = viewport.clientWidth || 980;
  const vpH = viewport.clientHeight || 640;
  const mapW = 2048 * _mapState.scale;
  const mapH = 2048 * _mapState.scale;

  const marginX = Math.min(160, vpW * 0.2);
  const marginY = Math.min(160, vpH * 0.2);

  if (mapW <= vpW) {
    _mapState.x = (vpW - mapW) / 2;
  } else {
    const minX = vpW - mapW - marginX;
    const maxX = marginX;
    _mapState.x = Math.max(minX, Math.min(maxX, _mapState.x));
  }

  if (mapH <= vpH) {
    _mapState.y = (vpH - mapH) / 2;
  } else {
    const minY = vpH - mapH - marginY;
    const maxY = marginY;
    _mapState.y = Math.max(minY, Math.min(maxY, _mapState.y));
  }
}

function onMapMouseDown(e) {
  if (e.target.closest('.lore-map-pin')) return;
  _mapState.isDragging = true;
  _mapState.startX = e.clientX - _mapState.x;
  _mapState.startY = e.clientY - _mapState.y;
  const viewport = document.getElementById('loreMapViewport');
  if (viewport) viewport.style.cursor = 'grabbing';
}

function onMapMouseMove(e) {
  if (!_mapState.isDragging) return;
  _mapState.x = e.clientX - _mapState.startX;
  _mapState.y = e.clientY - _mapState.startY;
  clampMapBounds();
  applyMapTransform(false);
}

function onMapMouseUp() {
  if (_mapState.isDragging) {
    _mapState.isDragging = false;
    const viewport = document.getElementById('loreMapViewport');
    if (viewport) viewport.style.cursor = 'grab';
  }
}

function onMapWheel(e) {
  e.preventDefault();
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  const rect = viewport.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  const delta = e.deltaY < 0 ? 0.2 : -0.2;
  const newScale = Math.max(_mapState.minScale, Math.min(_mapState.maxScale, _mapState.scale + delta));

  if (newScale !== _mapState.scale) {
    const scaleRatio = newScale / _mapState.scale;
    _mapState.x = mouseX - (mouseX - _mapState.x) * scaleRatio;
    _mapState.y = mouseY - (mouseY - _mapState.y) * scaleRatio;
    _mapState.scale = newScale;
    clampMapBounds();
    applyMapTransform(false);
  }
}

function zoomMap(delta) {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;
  const centerX = viewport.clientWidth / 2;
  const centerY = viewport.clientHeight / 2;

  const newScale = Math.max(_mapState.minScale, Math.min(_mapState.maxScale, _mapState.scale + delta));
  const scaleRatio = newScale / _mapState.scale;

  _mapState.x = centerX - (centerX - _mapState.x) * scaleRatio;
  _mapState.y = centerY - (centerY - _mapState.y) * scaleRatio;
  _mapState.scale = newScale;
  clampMapBounds();
  applyMapTransform(true);
}

function resetMapView() {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  const vpW = viewport.clientWidth || 980;
  const vpH = viewport.clientHeight || 640;
  // Fit the land (not the polar ice or open sea) into the view, so every region pin is visible.
  const land = { x0: 0.12, x1: 0.92, y0: 0.27, y1: 0.84 };
  const fitScale = Math.min(vpW / ((land.x1 - land.x0) * 2048), vpH / ((land.y1 - land.y0) * 2048));

  _mapState.minScale = Math.max(0.2, Math.min(vpW, vpH) / 2048);
  _mapState.maxScale = 3.5;
  _mapState.scale = Math.max(_mapState.minScale, Math.min(1.5, fitScale));
  _mapState.x = vpW / 2 - ((land.x0 + land.x1) / 2) * 2048 * _mapState.scale;
  _mapState.y = vpH / 2 - ((land.y0 + land.y1) / 2) * 2048 * _mapState.scale;
  clampMapBounds();
  applyMapTransform(true);
}

function flyMapToRegion(regionId) {
  const pin = LORE_MAP_PINS.find(p => p.id === regionId);
  const viewport = document.getElementById('loreMapViewport');
  if (!pin || !viewport) return;

  const targetScale = 1.7;
  const pinPixelX = (pin.left / 100) * 2048;
  const pinPixelY = (pin.top / 100) * 2048;

  const centerX = viewport.clientWidth / 2;
  const centerY = viewport.clientHeight / 2;

  _mapState.scale = targetScale;
  _mapState.x = centerX - pinPixelX * targetScale;
  _mapState.y = centerY - pinPixelY * targetScale;

  clampMapBounds();
  applyMapTransform(true);
  openMapInspector(regionId);
}

function onMapPinClick(regionId, event) {
  if (event) event.stopPropagation();
  flyMapToRegion(regionId);
}

function openMapInspector(regionId) {
  const r = LORE_REGIONS.find(x => x.id === regionId);
  const inspector = document.getElementById('loreMapInspector');
  const body = document.getElementById('loreMapInspectorBody');
  if (!r || !inspector || !body) return;

  const previewChamps = r.champions.slice(0, 8).map(cId => `
      <div class="lore-map-insp-champ" onclick="openChampionBiographyModal('${cId}')" title="${escapeHtml(loreChampName(cId))}">
        <img src="${loreChampIcon(cId)}" alt="" onerror="this.src='assets/app.png'">
        <span>${escapeHtml(loreChampName(cId))}</span>
      </div>`).join('');
  const first = r.overview[0] || '';

  body.innerHTML = `
    <div class="lore-map-insp-cover" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.2) 0%, rgba(1,10,19,0.95) 100%), url('${r.cover}');">
      <img src="${r.crest}" alt="" class="lore-map-insp-crest">
      <div>
        <h3 class="lore-map-insp-name">${escapeHtml(r.name)}</h3>
        <span class="lore-map-insp-sub">${r.champions.length} champions</span>
      </div>
    </div>
    <div class="lore-map-insp-details">
      <p class="lore-map-insp-overview">${escapeHtml(first.length > 260 ? first.slice(0, 260).replace(/\s+\S*$/, '') + '…' : first)}</p>
      <div class="lore-map-insp-champs-label">CHAMPIONS (${r.champions.length})</div>
      <div class="lore-map-insp-champs-grid">${previewChamps}</div>
      <button type="button" class="lore-map-insp-btn" onclick="openRegionDetailModal('${r.id}')">OPEN ${escapeHtml(r.name.toUpperCase())} &rarr;</button>
    </div>
  `;

  // Sit inside the map area, below the toolbar and the region buttons.
  const viewport = document.getElementById('loreMapViewport');
  if (viewport) {
    inspector.style.top = (viewport.offsetTop + 12) + 'px';
    inspector.style.maxHeight = Math.max(200, viewport.clientHeight - 24) + 'px';
    inspector.style.overflowY = 'auto';
  }
  inspector.style.display = 'block';
}

function closeMapInspector() {
  const inspector = document.getElementById('loreMapInspector');
  if (inspector) inspector.style.display = 'none';
}

function toggleMapFullscreen() {
  const wrap = document.getElementById('loreMapWrapper');
  if (!wrap) return;
  wrap.classList.toggle('is-fullscreen');
  setTimeout(resetMapView, 100);
}

// ============================================================================
// OFFICIAL COMICS & GRAPHIC NOVELS LIBRARY
// ============================================================================

let _loreComicFilter = 'all';

function setLoreComicFilter(filterKey) {
  _loreComicFilter = filterKey;
  renderLoreComics();
}

function getLoreComicCatalog() {
  if (typeof OFFICIAL_COMICS_DATABASE !== 'undefined' && Array.isArray(OFFICIAL_COMICS_DATABASE) && OFFICIAL_COMICS_DATABASE.length > 0) {
    return OFFICIAL_COMICS_DATABASE;
  }
  return [];
}

function renderLoreComics() {
  const container = document.getElementById('loreViewComics');
  if (!container) return;

  const catalog = getLoreComicCatalog();
  const seriesCount = catalog.filter(c => c.issuesCount > 1).length;
  const singleCount = catalog.filter(c => c.issuesCount === 1).length;
  const totalIssues = catalog.reduce((a, c) => a + c.issuesCount, 0);
  const filtered = catalog.filter(c => {
    if (_loreComicFilter === 'series') return c.issuesCount > 1;
    if (_loreComicFilter === 'single') return c.issuesCount === 1;
    return true;
  });

  const cardsHtml = filtered.map(c => {
    const totalPages = (c.issues || []).reduce((sum, iss) => sum + (iss.pageCount || (iss.pages ? iss.pages.length : 0)), 0);
    const writer = ((c.issues[0] && c.issues[0].credits) || []).find(x => /writer/i.test(x.role));
    const synopsis = (c.synopsis || '').split('\n')[0];
    return `
      <div class="lore-comic-card" onclick="openComicModal('${c.id}')">
        <div class="lore-comic-cover" style="background-image: url('${c.cover}');">
          <span class="lore-comic-tag">${c.issuesCount > 1 ? `${c.issuesCount}-issue series` : 'One-shot'}</span>
          ${c.region ? `<img src="assets/icons/crests/${loreFactionAsset(c.region)}.png" class="lore-comic-crest" alt="" title="${escapeHtml(loreRegionName(c.region))}">` : ''}
        </div>
        <div class="lore-comic-content">
          <h3 class="lore-comic-title">${escapeHtml(c.title)}</h3>
          ${writer ? `<div class="lore-comic-creator">Written by ${escapeHtml(writer.name)}</div>` : ''}
          <p class="lore-comic-synopsis">${escapeHtml(synopsis)}</p>
          <div class="lore-comic-footer">
            <span class="lore-comic-issues-badge">${c.issuesCount} Issue${c.issuesCount > 1 ? 's' : ''} &bull; ${totalPages} Pages</span>
            <div class="lore-comic-card-btns">
              <button type="button" class="lore-comic-read-btn" onclick="event.stopPropagation(); openComicReader('${c.id}', 1)">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px;margin-right:4px;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                READ
              </button>
              <button type="button" class="lore-comic-issues-btn" onclick="event.stopPropagation(); openComicModal('${c.id}')">DETAILS &rarr;</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="lore-view-header-strip">
      <button type="button" class="lore-hub-back-chip" onclick="switchLoreSubTab('hub')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        <span>OVERVIEW</span>
      </button>
      <div class="lore-view-summary-tag">${catalog.length} OFFICIAL COMICS &bull; ${totalIssues} ISSUES</div>
    </div>

    <div class="lore-comic-filter-bar">
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'all' ? 'active' : ''}" onclick="setLoreComicFilter('all')">ALL (${catalog.length})</button>
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'series' ? 'active' : ''}" onclick="setLoreComicFilter('series')">SERIES (${seriesCount})</button>
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'single' ? 'active' : ''}" onclick="setLoreComicFilter('single')">ONE-SHOTS (${singleCount})</button>
    </div>

    <div class="lore-comics-grid">${cardsHtml}</div>
    <p class="lore-source-note">${LORE_SOURCE_NOTE}</p>
  `;
}

const COMIC_ID_ALIASES = {
  'ashe-warmother': 'ashewarmother',
  'darius-blood-of-noxus': 'darius',
  'ryze-the-burning-lands': 'ryze',
  'miss-fortune-fortune-smiles': 'missfortune',
  'varus-heartlight': 'varus',
  'kda-harmonies': 'kdacomic',
  'paint-the-town': 'jinx-ziggs',
  'nami-into-the-abyss': 'nami',
  'sentinels-of-light': 'sentinelsoflight'
};

function resolveComicFromCatalog(comicId) {
  const catalog = getLoreComicCatalog();
  const aliasId = COMIC_ID_ALIASES[comicId] || comicId;
  const normTarget = String(aliasId || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  let comic = catalog.find(c => c.id === comicId || c.id === aliasId);
  if (!comic) {
    comic = catalog.find(c => {
      const normC = String(c.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return normC === normTarget || normC.includes(normTarget) || normTarget.includes(normC);
    });
  }

  // Fallback to OFFICIAL_COMICS_DATABASE directly
  if ((!comic || !comic.issues || comic.issues.length === 0) && typeof OFFICIAL_COMICS_DATABASE !== 'undefined') {
    comic = OFFICIAL_COMICS_DATABASE.find(c => {
      const normC = String(c.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return c.id === comicId || c.id === aliasId || normC === normTarget || normC.includes(normTarget) || normTarget.includes(normC);
    });
  }

  return comic;
}

function openComicModal(comicId) {
  const c = resolveComicFromCatalog(comicId);
  if (!c) return;

  const issuesHtml = (c.issues || []).map(iss => `
      <div class="lore-comic-chapter-card" onclick="closeLoreModal(); openComicReader('${c.id}', ${iss.num});" style="cursor:pointer;">
        <div class="lore-chapter-badge">${c.issues.length > 1 ? `ISSUE #${iss.num}` : 'READ'}</div>
        <div class="lore-chapter-info">
          <div class="lore-chapter-info-top">
            <h4 class="lore-chapter-title">${escapeHtml(iss.title)}</h4>
            <span class="lore-issue-pages-pill">${iss.pageCount} Pages${iss.date ? ' &bull; ' + escapeHtml(iss.date.slice(0, 4)) : ''}</span>
          </div>
          ${iss.description ? `<p class="lore-chapter-desc">${escapeHtml(iss.description)}</p>` : ''}
        </div>
        <button type="button" class="lore-chapter-read-action-btn" onclick="event.stopPropagation(); closeLoreModal(); openComicReader('${c.id}', ${iss.num});">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          <span>READ</span>
        </button>
      </div>`).join('');

  const credits = (c.issues[0] && c.issues[0].credits) || [];
  const creditsHtml = credits.length ? `
      <div class="lore-comic-credits">${credits.map(x => `<span><b>${escapeHtml(x.role)}:</b> ${escapeHtml(x.name)}</span>`).join('')}</div>` : '';

  loreOpenModal(c.title.toUpperCase(), `
    <div class="lore-comic-reader-hero" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.3) 0%, rgba(1,10,19,0.98) 100%), url('${c.cover}');">
      <span class="lore-comic-tag" style="margin-bottom:12px;">${c.issuesCount > 1 ? `${c.issuesCount}-issue series` : 'One-shot'}</span>
      <h1 class="lore-reader-title">${escapeHtml(c.title)}</h1>
      ${c.region ? `<div class="lore-reader-meta"><span>Region: ${escapeHtml(loreRegionName(c.region))}</span></div>` : ''}
      <div class="lore-comic-hero-actions" style="margin-top:16px;">
        <button type="button" class="lore-btn-primary" onclick="closeLoreModal(); openComicReader('${c.id}', 1);">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px;margin-right:5px;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          <span>START READING</span>
        </button>
        ${loreSourceButton(c.url, 'Read on the Universe site')}
      </div>
    </div>

    <div class="lore-comic-reader-body">
      ${c.synopsis ? `<div class="lore-comic-synopsis-box">
        <div class="lore-section-label">ABOUT</div>
        ${c.synopsis.split('\n').filter(Boolean).map(p => `<p class="lore-comic-long-synopsis">${escapeHtml(p)}</p>`).join('')}
      </div>` : ''}
      ${creditsHtml}
      <div class="lore-section-label" style="margin-top:20px;">${c.issues.length > 1 ? `ISSUES (${c.issues.length})` : 'READ'}</div>
      <div class="lore-chapters-list">${issuesHtml}</div>
      <p class="lore-source-note">${LORE_SOURCE_NOTE}</p>
    </div>
  `);
}

// ============================================================================
// IN-CLIENT COMIC & GRAPHIC NOVEL READER ENGINE
// ============================================================================

let _comicReaderState = {
  comic: null,
  currentIssueIndex: 0,
  currentPageIndex: 0,
  readingMode: 'paginated', // 'paginated' or 'vertical'
  fitMode: 'fit-width',     // 'fit-width' or 'fit-height'
  isFullscreen: false,
  keydownHandler: null
};

function openComicReader(comicId, issueSlugOrNum = 1) {
  const comic = resolveComicFromCatalog(comicId);
  if (!comic || !comic.issues || comic.issues.length === 0) {
    if (typeof showCustomToast === 'function') {
      showCustomToast('Comic issue data currently unavailable.', 'warning');
    }
    return;
  }

  _comicReaderState.comic = comic;

  // Resolve issue index flexibly (handles numbers, numeric strings '1', or full slugs)
  let issueIdx = 0;
  if (typeof issueSlugOrNum === 'number') {
    issueIdx = Math.max(0, Math.min(comic.issues.length - 1, issueSlugOrNum - 1));
  } else if (typeof issueSlugOrNum === 'string') {
    const parsed = parseInt(issueSlugOrNum, 10);
    if (!isNaN(parsed) && String(parsed) === issueSlugOrNum.trim()) {
      issueIdx = Math.max(0, Math.min(comic.issues.length - 1, parsed - 1));
    } else {
      const foundIdx = comic.issues.findIndex(iss => 
        iss.slug === issueSlugOrNum || 
        (iss.slug && iss.slug.endsWith(issueSlugOrNum)) ||
        (iss.title && iss.title.toLowerCase().includes(issueSlugOrNum.toLowerCase())) ||
        (iss.num && String(iss.num) === issueSlugOrNum)
      );
      if (foundIdx !== -1) issueIdx = foundIdx;
    }
  }
  _comicReaderState.currentIssueIndex = issueIdx;
  _comicReaderState.currentPageIndex = 0;

  const modal = document.getElementById('comicReaderModal');
  if (!modal) return;

  // Update header info
  const seriesTitleEl = document.getElementById('comicReaderSeriesTitle');
  if (seriesTitleEl) seriesTitleEl.textContent = comic.title.toUpperCase();

  // Populate issue select dropdown
  const issueSelect = document.getElementById('comicReaderIssueSelect');
  if (issueSelect) {
    issueSelect.innerHTML = comic.issues.map((iss, idx) => {
      const pCount = iss.pageCount || (iss.pages ? iss.pages.length : 0);
      return `<option value="${idx}" ${idx === issueIdx ? 'selected' : ''}>${escapeHtml(iss.title)} (${pCount} Pages)</option>`;
    }).join('');
    issueSelect.style.display = comic.issues.length > 1 ? 'inline-block' : 'none';
  }

  // Update active reading mode buttons
  updateComicModeButtons();

  // Render current issue pages
  renderComicReaderCurrentIssue();

  // Open modal
  modal.classList.add('active', 'open');
  modal.style.display = 'flex';

  // Attach keyboard controls
  setupComicReaderKeyboard();
}

function closeComicReader() {
  const modal = document.getElementById('comicReaderModal');
  if (modal) {
    modal.classList.remove('active', 'open');
    modal.style.display = 'none';
  }

  // Exit fullscreen if active
  if (document.fullscreenElement) {
    try { document.exitFullscreen(); } catch (e) {}
  }
  _comicReaderState.isFullscreen = false;

  // Detach keydown
  if (_comicReaderState.keydownHandler) {
    document.removeEventListener('keydown', _comicReaderState.keydownHandler);
    _comicReaderState.keydownHandler = null;
  }
}

function onComicReaderIssueChange(val) {
  const idx = parseInt(val, 10);
  if (!isNaN(idx) && _comicReaderState.comic && _comicReaderState.comic.issues[idx]) {
    _comicReaderState.currentIssueIndex = idx;
    _comicReaderState.currentPageIndex = 0;
    renderComicReaderCurrentIssue();
  }
}

function setComicReadingMode(mode) {
  _comicReaderState.readingMode = mode;
  updateComicModeButtons();
  renderComicReaderCurrentIssue();
}

function updateComicModeButtons() {
  const pagBtn = document.getElementById('comicModePaginatedBtn');
  const vertBtn = document.getElementById('comicModeVerticalBtn');
  const pagControls = document.getElementById('comicReaderPaginationControls');
  const floatingPrev = document.getElementById('comicFloatingPrev');
  const floatingNext = document.getElementById('comicFloatingNext');
  const isPag = (_comicReaderState.readingMode === 'paginated');

  if (pagBtn) pagBtn.classList.toggle('active', isPag);
  if (vertBtn) vertBtn.classList.toggle('active', !isPag);
  if (pagControls) pagControls.style.display = isPag ? 'flex' : 'none';
  if (floatingPrev) floatingPrev.style.display = isPag ? 'flex' : 'none';
  if (floatingNext) floatingNext.style.display = isPag ? 'flex' : 'none';
}

function toggleComicFitMode() {
  _comicReaderState.fitMode = (_comicReaderState.fitMode === 'fit-width') ? 'fit-height' : 'fit-width';
  const inner = document.getElementById('comicViewportInner');
  if (inner) {
    inner.classList.toggle('fit-height', _comicReaderState.fitMode === 'fit-height');
  }
}

function toggleComicFullscreen() {
  const modal = document.getElementById('comicReaderModal');
  if (!modal) return;

  if (!document.fullscreenElement) {
    if (modal.requestFullscreen) {
      modal.requestFullscreen().catch(() => {});
    }
    _comicReaderState.isFullscreen = true;
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    _comicReaderState.isFullscreen = false;
  }
}

function renderComicReaderCurrentIssue() {
  const comic = _comicReaderState.comic;
  if (!comic) return;

  const issue = comic.issues[_comicReaderState.currentIssueIndex];
  if (!issue) return;

  const issueTitleEl = document.getElementById('comicReaderIssueTitle');
  if (issueTitleEl) issueTitleEl.textContent = issue.title;

  const pages = issue.pages || [];
  const totalPages = pages.length;
  const inner = document.getElementById('comicViewportInner');
  const indicator = document.getElementById('comicPageIndicator');
  const floatingPrev = document.getElementById('comicFloatingPrev');
  const floatingNext = document.getElementById('comicFloatingNext');
  const thumbTrack = document.getElementById('comicThumbnailsTrack');

  if (!inner) return;

  if (totalPages === 0) {
    inner.innerHTML = `
      <div class="comic-empty-state">
        <img src="${comic.cover}" class="comic-empty-cover" alt="${issue.title}">
        <h3>${issue.title}</h3>
        <p>${issue.description || 'Digital pages are being loaded from the official archive.'}</p>
      </div>
    `;
    if (indicator) indicator.textContent = '0 / 0';
    if (thumbTrack) thumbTrack.innerHTML = '';
    return;
  }

  // Ensure current page is in bounds
  if (_comicReaderState.currentPageIndex >= totalPages) {
    _comicReaderState.currentPageIndex = totalPages - 1;
  }
  if (_comicReaderState.currentPageIndex < 0) {
    _comicReaderState.currentPageIndex = 0;
  }

  const curIdx = _comicReaderState.currentPageIndex;

  if (_comicReaderState.readingMode === 'paginated') {
    const curPage = pages[curIdx];
    const fitClass = (_comicReaderState.fitMode === 'fit-height') ? 'fit-height' : '';

    inner.className = `comic-viewport-inner paginated-mode ${fitClass}`;
    inner.innerHTML = `
      <div class="comic-single-page-wrap" onclick="handleComicPageClick(event)">
        <img class="comic-page-img" src="${curPage.uri}" alt="Page ${curIdx + 1}" onerror="this.onerror=null; if('${curPage.uri2x}') this.src='${curPage.uri2x}';">
        <div class="comic-page-number-pill">PAGE ${curIdx + 1} OF ${totalPages}</div>
      </div>
    `;

    if (indicator) indicator.textContent = `${curIdx + 1} / ${totalPages}`;
    const isVeryFirst = (curIdx === 0 && _comicReaderState.currentIssueIndex === 0);
    const isVeryLast = (curIdx === totalPages - 1 && _comicReaderState.currentIssueIndex === comic.issues.length - 1);
    if (floatingPrev) floatingPrev.style.opacity = isVeryFirst ? '0.3' : '1';
    if (floatingNext) floatingNext.style.opacity = isVeryLast ? '0.3' : '1';
  } else {
    // Vertical Webtoon Mode
    inner.className = 'comic-viewport-inner vertical-mode';
    inner.innerHTML = `
      <div class="comic-vertical-stream">
        ${pages.map((p, idx) => `
          <div class="comic-vertical-page-card" id="comicPageItem_${idx}">
            <img class="comic-page-img" src="${p.uri}" loading="lazy" alt="Page ${idx + 1}" onerror="this.onerror=null; if('${p.uri2x}') this.src='${p.uri2x}';">
            <div class="comic-page-number-pill">PAGE ${idx + 1}</div>
          </div>
        `).join('')}
      </div>
    `;
    if (indicator) indicator.textContent = `${totalPages} Pages (Scroll)`;
  }

  // Render Thumbnails
  if (thumbTrack) {
    thumbTrack.innerHTML = pages.map((p, idx) => {
      const isActive = (idx === curIdx);
      return `
        <button type="button" class="comic-thumb-btn ${isActive ? 'active' : ''}" onclick="goToComicPage(${idx})" title="Go to Page ${idx + 1}">
          <img src="${p.uri}" alt="Thumb ${idx + 1}" loading="lazy">
          <span class="comic-thumb-num">${idx + 1}</span>
        </button>
      `;
    }).join('');

    // Scroll active thumbnail into view
    const activeThumb = thumbTrack.children[curIdx];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }
}

function handleComicPageClick(e) {
  // Click on the right half goes next, left half goes prev
  const rect = e.currentTarget.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  if (clickX > rect.width * 0.6) {
    nextComicPage();
  } else if (clickX < rect.width * 0.4) {
    prevComicPage();
  }
}

function nextComicPage() {
  const comic = _comicReaderState.comic;
  if (!comic) return;
  const issue = comic.issues[_comicReaderState.currentIssueIndex];
  if (!issue || !issue.pages) return;

  if (_comicReaderState.readingMode === 'paginated') {
    if (_comicReaderState.currentPageIndex < issue.pages.length - 1) {
      _comicReaderState.currentPageIndex++;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    } else if (_comicReaderState.currentIssueIndex < comic.issues.length - 1) {
      // Prompt / auto advance to next issue
      _comicReaderState.currentIssueIndex++;
      _comicReaderState.currentPageIndex = 0;
      const select = document.getElementById('comicReaderIssueSelect');
      if (select) select.value = _comicReaderState.currentIssueIndex;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    }
  } else {
    // Scroll viewport down
    const vp = document.getElementById('comicReaderViewport');
    if (vp) vp.scrollBy({ top: window.innerHeight * 0.75, behavior: 'smooth' });
  }
}

function prevComicPage() {
  const comic = _comicReaderState.comic;
  if (!comic) return;
  const issue = comic.issues[_comicReaderState.currentIssueIndex];
  if (!issue || !issue.pages) return;

  if (_comicReaderState.readingMode === 'paginated') {
    if (_comicReaderState.currentPageIndex > 0) {
      _comicReaderState.currentPageIndex--;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    } else if (_comicReaderState.currentIssueIndex > 0) {
      // Go to previous issue last page
      _comicReaderState.currentIssueIndex--;
      const prevIssue = comic.issues[_comicReaderState.currentIssueIndex];
      _comicReaderState.currentPageIndex = (prevIssue.pages ? prevIssue.pages.length - 1 : 0);
      const select = document.getElementById('comicReaderIssueSelect');
      if (select) select.value = _comicReaderState.currentIssueIndex;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    }
  } else {
    // Scroll viewport up
    const vp = document.getElementById('comicReaderViewport');
    if (vp) vp.scrollBy({ top: -window.innerHeight * 0.75, behavior: 'smooth' });
  }
}

function goToComicPage(pageIndex) {
  _comicReaderState.currentPageIndex = pageIndex;
  if (_comicReaderState.readingMode === 'paginated') {
    renderComicReaderCurrentIssue();
    scrollToReaderTop();
  } else {
    const pageEl = document.getElementById(`comicPageItem_${pageIndex}`);
    if (pageEl) {
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

function scrollToReaderTop() {
  const vp = document.getElementById('comicReaderViewport');
  if (vp) vp.scrollTop = 0;
}

function setupComicReaderKeyboard() {
  if (_comicReaderState.keydownHandler) {
    document.removeEventListener('keydown', _comicReaderState.keydownHandler);
  }

  _comicReaderState.keydownHandler = function(e) {
    const modal = document.getElementById('comicReaderModal');
    if (!modal || !modal.classList.contains('active')) return;

    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
      e.preventDefault();
      nextComicPage();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      prevComicPage();
    } else if (e.key === 'ArrowDown') {
      const vp = document.getElementById('comicReaderViewport');
      if (vp) vp.scrollBy({ top: 120, behavior: 'smooth' });
    } else if (e.key === 'ArrowUp') {
      const vp = document.getElementById('comicReaderViewport');
      if (vp) vp.scrollBy({ top: -120, behavior: 'smooth' });
    } else if (e.key === 'Escape') {
      closeComicReader();
    } else if (e.key === 'f' || e.key === 'F') {
      toggleComicFullscreen();
    }
  };

  document.addEventListener('keydown', _comicReaderState.keydownHandler);
}


// Auto-initialize lore when DOM is ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { setTimeout(initLoreTab, 100); });
  } else {
    setTimeout(initLoreTab, 100);
  }
}
