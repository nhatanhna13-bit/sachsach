/* ==========================================================================
   SHIORI — Personal Vietnamese Fiction Read List App (v2)
   Multi-genre filtering, verbatim bookstore synopses, author profiles & awards.
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'shiori_readlist_state_v1';
  const PAGE_SIZE = 48;

  const ALL_GENRES = [
    'Trinh thám',
    'Thriller / Giật gân',
    'Bí ẩn / Mystery',
    'Honkaku / Phòng kín',
    'Kinh dị',
    'Tâm lý / Xã hội',
    'Fantasy / Kỳ ảo',
    'Sci-Fi / Viễn tưởng',
    'Kinh điển',
    'Văn học hiện đại',
    'Phiêu lưu'
  ];

  const STATUS_LABELS = {
    '': 'Chưa lưu',
    want: 'Muốn đọc',
    reading: 'Đang đọc',
    read: 'Đã đọc'
  };

  // --- Persistent User State ---
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          theme: parsed.theme || 'light',
          goalYear: parsed.goalYear || 24,
          records: parsed.records || {},
          customBooks: parsed.customBooks || [],
          bookEdits: parsed.bookEdits || {}
        };
      }
    } catch (e) {
      console.warn('State load error:', e);
    }
    return { theme: 'light', goalYear: 24, records: {}, customBooks: [], bookEdits: {} };
  }

  let userState = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userState));
    } catch (e) {
      showToast('Không thể lưu vào trình duyệt (hết dung lượng LocalStorage).');
    }
  }

  // --- UI Filter & Navigation State ---
  const ui = {
    view: 'catalog', // 'catalog' | 'timeline' | 'my-list' | 'stats'
    layout: 'grid',  // 'grid' | 'list'
    search: '',
    origin: 'all',
    genres: new Set(), // Multi-genre combinable filter!
    author: 'all',
    publisher: 'all',
    year: 'all',
    status: 'all',
    myListSub: 'all',
    sort: 'featured',
    visibleCount: PAGE_SIZE,
    activeBookId: null
  };

  // --- Utilities ---
  function removeDiacritics(str) {
    if (!str) return '';
    return str
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getBookGenres(book) {
    if (Array.isArray(book.genres) && book.genres.length) return book.genres;
    if (book.genre) return [book.genre];
    return ['Văn học hiện đại'];
  }

  function getBookParagraphs(book) {
    if (Array.isArray(book.paragraphs) && book.paragraphs.length) return book.paragraphs;
    if (Array.isArray(book.outline) && book.outline.length) return book.outline.map((o) => o.text).filter(Boolean);
    if (book.summary) return [book.summary];
    return [];
  }

  function getAuthorProfile(authorName, allBooks) {
    const db = window.AUTHORS_DATA || {};
    if (db[authorName]) return db[authorName];
    // Case/diacritic tolerant lookup
    const targetNorm = removeDiacritics(authorName);
    for (const key of Object.keys(db)) {
      if (removeDiacritics(key) === targetNorm) return db[key];
    }
    // Dynamic graceful fallback based on real books in catalog
    const authored = allBooks.filter((b) => b.author === authorName);
    if (!authored.length) return null;
    const origin = authored[0].origin || 'Quốc tế';
    const genreSet = new Set();
    const pubSet = new Set();
    authored.forEach((b) => {
      getBookGenres(b).forEach((g) => genreSet.add(g));
      if (b.publisher) pubSet.add(b.publisher);
    });
    const gList = Array.from(genreSet).slice(0, 4).join(', ');
    const pList = Array.from(pubSet).slice(0, 3).join(', ');
    return {
      country: origin,
      years: '',
      tagline: `Tác giả văn học ${origin}`,
      awards: [],
      bio: `${authorName} có ${authored.length} tác phẩm dịch tiếng Việt trong thư mục này, nổi bật ở các thể loại ${gList} và được phát hành tại Việt Nam qua ${pList || 'các đơn vị uy tín'}.`
    };
  }

  function formatVnDate(book) {
    if (book.vnReleaseDate && /^\d{4}-\d{2}-\d{2}$/.test(book.vnReleaseDate)) {
      const [y, m, d] = book.vnReleaseDate.split('-');
      if (m === '06' && d === '01' && (book.source === 'IPM' || book.source === 'Nhã Nam')) return `Năm ${y}`;
      if (m === '01' && d === '01') return `Năm ${y}`;
      return `${d}/${m}/${y}`;
    }
    if (book.vnReleaseYear && book.vnReleaseYear > 0) return `Năm ${book.vnReleaseYear}`;
    return 'Ấn bản VN';
  }

  function formatDateSortKey(book) {
    if (book.vnReleaseDate && /^\d{4}-\d{2}-\d{2}$/.test(book.vnReleaseDate)) return book.vnReleaseDate;
    if (book.vnReleaseYear && book.vnReleaseYear > 0) return `${book.vnReleaseYear}-01-01`;
    return '0000-00-00';
  }

  function fallbackCoverSvg(title, author) {
    const t = escapeHtml((title || 'SHIORI').slice(0, 36));
    const a = escapeHtml((author || '').slice(0, 26));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480" viewBox="0 0 320 480">
      <rect width="320" height="480" fill="#181817"/>
      <rect x="18" y="18" width="284" height="444" fill="none" stroke="#444440" stroke-width="1"/>
      <text x="34" y="96" fill="#e8e8e2" font-family="Georgia,serif" font-size="22">${t}</text>
      <text x="34" y="426" fill="#9a9a92" font-family="sans-serif" font-size="14">${a}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // --- Merged Catalog ---
  function getAllBooks() {
    const base = Array.isArray(window.BOOKS_DATA) ? window.BOOKS_DATA : [];
    const mergedBase = base.map((b, idx) => {
      const edits = userState.bookEdits[b.id];
      return { ...b, ...(edits || {}), _catalogIdx: idx + 1, _isCustom: false };
    });
    const custom = (userState.customBooks || []).map((b, idx) => ({
      ...b,
      _catalogIdx: mergedBase.length + idx + 1,
      _isCustom: true
    }));
    return [...custom, ...mergedBase];
  }

  function getRecord(bookId) {
    return userState.records[bookId] || { status: '', rating: 0, note: '' };
  }

  function updateRecord(bookId, patch) {
    const prev = getRecord(bookId);
    const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
    if (patch.status === 'read' && !next.finishedYear) {
      next.finishedYear = new Date().getFullYear();
    }
    if (!next.status && !next.rating && !(next.note && next.note.trim())) {
      delete userState.records[bookId];
    } else {
      userState.records[bookId] = next;
    }
    saveState();
    updateCounters();
  }

  // --- Filtering & Sorting ---
  function getFilteredBooks() {
    const all = getAllBooks();
    const q = removeDiacritics(ui.search.trim());
    const selectedGenres = Array.from(ui.genres);

    let list = all.filter((b) => {
      const rec = getRecord(b.id);
      const bGenres = getBookGenres(b);

      if (ui.view === 'my-list') {
        if (!rec.status) return false;
        if (ui.myListSub !== 'all' && rec.status !== ui.myListSub) return false;
      }

      if (ui.origin === 'jp_mystery') {
        if (b.origin !== 'Nhật Bản') return false;
        const isMysteryThr = bGenres.some((g) =>
          ['Trinh thám', 'Thriller / Giật gân', 'Bí ẩn / Mystery', 'Honkaku / Phòng kín', 'Kinh dị'].includes(g)
        );
        if (!isMysteryThr) return false;
      } else if (ui.origin === 'favorites') {
        if (!b.favoriteAuthor) return false;
      } else if (ui.origin !== 'all') {
        if (b.origin !== ui.origin) return false;
      }

      // Multi-Genre AND Filter (matches books having ALL selected genres!)
      if (selectedGenres.length > 0) {
        for (const sg of selectedGenres) {
          if (!bGenres.includes(sg)) return false;
        }
      }

      if (ui.author !== 'all' && b.author !== ui.author) return false;
      if (ui.publisher !== 'all' && b.publisher !== ui.publisher) return false;

      if (ui.year !== 'all') {
        const y = Number(b.vnReleaseYear) || 0;
        if (ui.year === '2020_2021') {
          if (y !== 2020 && y !== 2021) return false;
        } else if (ui.year === 'before_2020') {
          if (!(y > 0 && y < 2020)) return false;
        } else {
          if (y !== Number(ui.year)) return false;
        }
      }

      if (ui.status !== 'all') {
        if (ui.status === 'unmarked') {
          if (rec.status) return false;
        } else if (rec.status !== ui.status) {
          return false;
        }
      }

      if (q) {
        const hay = removeDiacritics(
          [
            b.title,
            b.author,
            b.publisher,
            b.translator,
            b.origin,
            bGenres.join(' '),
            b.summary,
            String(b.vnReleaseYear || '')
          ].join(' ')
        );
        const tokens = q.split(/\s+/).filter(Boolean);
        for (const tok of tokens) {
          if (!hay.includes(tok)) return false;
        }
      }

      return true;
    });

    const sortMode = ui.view === 'timeline' ? 'vn_newest' : ui.sort;
    list.sort((a, b) => {
      if (sortMode === 'vn_newest') {
        const da = formatDateSortKey(a);
        const db = formatDateSortKey(b);
        if (db !== da) return db.localeCompare(da);
        return (b.reviews || 0) - (a.reviews || 0);
      }
      if (sortMode === 'vn_oldest') {
        const ya = Number(a.vnReleaseYear) || 9999;
        const yb = Number(b.vnReleaseYear) || 9999;
        if (ya !== yb) return ya - yb;
        return formatDateSortKey(a).localeCompare(formatDateSortKey(b));
      }
      if (sortMode === 'popular') {
        const sa = (a.reviews || 0) * 3 + (a.sold || 0) / 10 + (a.rating || 0) * 15;
        const sb = (b.reviews || 0) * 3 + (b.sold || 0) / 10 + (b.rating || 0) * 15;
        return sb - sa;
      }
      if (sortMode === 'my_rating') {
        const ra = getRecord(a.id).rating || 0;
        const rb = getRecord(b.id).rating || 0;
        if (rb !== ra) return rb - ra;
        return (b.rating || 0) - (a.rating || 0);
      }
      if (sortMode === 'title_asc') {
        return a.title.localeCompare(b.title, 'vi');
      }
      if (a._isCustom !== b._isCustom) return a._isCustom ? -1 : 1;
      return a._catalogIdx - b._catalogIdx;
    });

    return list;
  }

  // --- Similar Books Recommendation Engine (Multi-Genre Aware) ---
  function getSimilarBooks(book, count = 6) {
    const all = getAllBooks().filter((x) => x.id !== book.id);
    const gSet = new Set(getBookGenres(book));
    return all
      .map((cand) => {
        let score = 0;
        if (cand.author === book.author) score += 48;
        if (cand.origin === book.origin) score += 22;
        let overlap = 0;
        getBookGenres(cand).forEach((g) => {
          if (gSet.has(g)) overlap++;
        });
        score += overlap * 18;
        if (cand.publisher === book.publisher) score += 8;
        score += Math.min(12, (cand.reviews || 0) / 20);
        return { cand, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, count)
      .map((x) => x.cand);
  }

  // --- Dynamic Dropdowns ---
  function populateFilterDropdowns() {
    const all = getAllBooks();
    const authorCounts = {};
    const pubCounts = {};
    all.forEach((b) => {
      if (b.author) authorCounts[b.author] = (authorCounts[b.author] || 0) + 1;
      if (b.publisher) pubCounts[b.publisher] = (pubCounts[b.publisher] || 0) + 1;
    });

    const authorSel = document.getElementById('authorFilter');
    const prevAuth = ui.author;
    const sortedAuthors = Object.entries(authorCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'));
    authorSel.innerHTML =
      `<option value="all">Tác giả: Tất cả (${sortedAuthors.length})</option>` +
      sortedAuthors.map(([n, c]) => `<option value="${escapeHtml(n)}">${escapeHtml(n)} (${c})</option>`).join('');
    authorSel.value = sortedAuthors.some(([n]) => n === prevAuth) ? prevAuth : 'all';

    const pubSel = document.getElementById('publisherFilter');
    const prevPub = ui.publisher;
    const sortedPubs = Object.entries(pubCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'));
    pubSel.innerHTML =
      `<option value="all">Nhà phát hành: Tất cả (${sortedPubs.length})</option>` +
      sortedPubs.map(([n, c]) => `<option value="${escapeHtml(n)}">${escapeHtml(n)} (${c})</option>`).join('');
    pubSel.value = sortedPubs.some(([n]) => n === prevPub) ? prevPub : 'all';
  }

  function buildModalGenreCheckboxes() {
    const wrap = document.getElementById('fGenresWrap');
    if (!wrap) return;
    wrap.innerHTML = ALL_GENRES.map(
      (g) => `
      <label class="genre-check-label">
        <input type="checkbox" name="fGenres" value="${escapeHtml(g)}" />
        <span>${escapeHtml(g)}</span>
      </label>`
    ).join('');
  }

  function updateCounters() {
    const all = getAllBooks();
    document.getElementById('catalogCounter').textContent = `${all.length} tiểu thuyết dịch tuyển chọn`;

    let want = 0, reading = 0, read = 0;
    all.forEach((b) => {
      const st = getRecord(b.id).status;
      if (st === 'want') want++;
      else if (st === 'reading') reading++;
      else if (st === 'read') read++;
    });
    const totalSaved = want + reading + read;
    document.getElementById('myListCount').textContent = totalSaved;
    document.getElementById('mlAll').textContent = totalSaved;
    document.getElementById('mlWant').textContent = want;
    document.getElementById('mlReading').textContent = reading;
    document.getElementById('mlRead').textContent = read;
  }

  // --- Author Spotlight Banner ---
  function renderAuthorSpotlight(allBooks) {
    const el = document.getElementById('authorSpotlight');
    if (ui.author === 'all' || ui.view === 'stats') {
      el.style.display = 'none';
      return;
    }
    const profile = getAuthorProfile(ui.author, allBooks);
    if (!profile) {
      el.style.display = 'none';
      return;
    }
    const count = allBooks.filter((b) => b.author === ui.author).length;
    const awardsHtml =
      profile.awards && profile.awards.length
        ? `<div class="author-awards-list">${profile.awards.map((aw) => `<span class="award-badge">✦ ${escapeHtml(aw)}</span>`).join('')}</div>`
        : '';

    el.style.display = 'block';
    el.innerHTML = `
      <div class="author-spot-top">
        <div>
          <p class="author-spot-eyebrow">HỒ SƠ TÁC GIẢ · ${escapeHtml(profile.country)}${profile.years ? ' · ' + escapeHtml(profile.years) : ''} · ${count} TÁC PHẨM</p>
          <h2 class="author-spot-name">${escapeHtml(ui.author)}</h2>
          ${profile.tagline ? `<p class="author-spot-tagline">${escapeHtml(profile.tagline)}</p>` : ''}
        </div>
        <button class="btn-ghost small" id="btnClearAuthorSpot">Xem tất cả tác giả</button>
      </div>
      <p class="author-spot-bio">${escapeHtml(profile.bio)}</p>
      ${awardsHtml}
    `;

    document.getElementById('btnClearAuthorSpot').addEventListener('click', () => {
      ui.author = 'all';
      syncControlsToUi();
      render();
    });
  }

  // --- Card & List Templates ---
  function renderBookCard(book) {
    const rec = getRecord(book.id);
    const status = rec.status || '';
    const yr = book.vnReleaseYear > 0 ? String(book.vnReleaseYear) : '';
    const isNew = book.vnReleaseYear >= 2025;
    const quickIcon = status === 'read' ? '✓' : status === 'reading' ? '◷' : status === 'want' ? '★' : '+';
    const quickTitle = status ? `Trạng thái: ${STATUS_LABELS[status]} (bấm để đổi nhanh)` : 'Thêm vào Muốn đọc';
    const quickClass = status ? `cover-quick-btn has-status status-${status}` : 'cover-quick-btn';
    const bGenres = getBookGenres(book);

    const starsHtml = rec.rating
      ? `<span class="card-stars" title="Điểm của bạn">${'★'.repeat(rec.rating)}</span>`
      : book.rating > 0
      ? `<span title="Đánh giá độc giả">★ ${book.rating.toFixed(1)}</span>`
      : '';

    const coverSrc = book.cover || fallbackCoverSvg(book.title, book.author);

    return `
      <article class="book-card" data-id="${escapeHtml(book.id)}">
        <div class="cover-stage">
          ${yr ? `<span class="cover-year-tag ${isNew ? 'is-new' : ''}">${yr}</span>` : ''}
          <button class="${quickClass}" data-quick-id="${escapeHtml(book.id)}" title="${escapeHtml(quickTitle)}" aria-label="${escapeHtml(quickTitle)}">${quickIcon}</button>
          <img class="cover-img" src="${escapeHtml(coverSrc)}" alt="Bìa sách ${escapeHtml(book.title)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${fallbackCoverSvg(book.title, book.author)}';" />
        </div>
        <div class="card-info">
          <div class="card-kicker">
            <span>${escapeHtml(book.origin)}</span>
            <span>${escapeHtml(book.publisher)}</span>
          </div>
          <h3 class="card-title">${escapeHtml(book.title)}</h3>
          <div class="card-author">${escapeHtml(book.author)}</div>
          <div class="card-genres">
            ${bGenres.slice(0, 3).map((g) => `<span class="card-genre-pill">${escapeHtml(g.split(' / ')[0])}</span>`).join('')}
          </div>
          <div class="card-meta-line">
            <span>${yr ? `VN · ${yr}` : 'Ấn bản VN'}</span>
            ${starsHtml}
          </div>
        </div>
      </article>
    `;
  }

  function renderListRow(book, idx) {
    const rec = getRecord(book.id);
    const status = rec.status || '';
    const statusText = STATUS_LABELS[status];
    const yr = book.vnReleaseYear > 0 ? formatVnDate(book) : '—';
    const coverSrc = book.cover || fallbackCoverSvg(book.title, book.author);
    const bGenres = getBookGenres(book).map((g) => g.split(' / ')[0]).join(' · ');

    return `
      <div class="list-row" data-id="${escapeHtml(book.id)}">
        <span class="list-idx hide-md">${String(idx + 1).padStart(3, '0')}</span>
        <img class="list-thumb" src="${escapeHtml(coverSrc)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fallbackCoverSvg(book.title, book.author)}';" />
        <div>
          <div class="list-title">${escapeHtml(book.title)}</div>
          <div class="list-sub">${escapeHtml(book.author)} · ${escapeHtml(book.origin)}</div>
        </div>
        <span class="list-cell hide-md">${escapeHtml(book.author)}</span>
        <span class="list-cell hide-md" title="${escapeHtml(bGenres)}">${escapeHtml(bGenres)}</span>
        <span class="list-cell hide-md">${escapeHtml(book.publisher)}</span>
        <span class="list-year">${escapeHtml(yr)}</span>
        <div>
          <span class="status-pill ${status}">${escapeHtml(statusText)}</span>
        </div>
      </div>
    `;
  }

  // --- Main Render ---
  function renderHeroText() {
    const eyebrow = document.getElementById('heroEyebrow');
    const title = document.getElementById('heroTitle');
    const desc = document.getElementById('heroDesc');

    if (ui.view === 'timeline') {
      eyebrow.textContent = 'MỐC PHÁT HÀNH TIẾNG VIỆT · KINH ĐIỂN ĐẾN 2026';
      title.textContent = 'Mới xuất bản tại Việt Nam';
      desc.textContent = 'Tra cứu độ mới phát hành của từng tiểu thuyết dịch tại Việt Nam theo năm và ngày ra mắt thực tế từ Nhã Nam, IPM, NXB Trẻ, 1980 Books & Tiki.';
    } else if (ui.view === 'my-list') {
      eyebrow.textContent = 'TỦ SÁCH CÁ NHÂN · READ LIST';
      title.textContent = 'Danh sách đọc của tôi';
      desc.textContent = 'Quản lý các cuốn bạn muốn đọc, đang đọc và đã hoàn thành — kèm chấm điểm sao và ghi chú cảm nhận cá nhân lưu trên trình duyệt.';
    } else if (ui.view === 'stats') {
      eyebrow.textContent = 'HỒ SƠ ĐỌC SÁCH · THỐNG KÊ';
      title.textContent = 'Tiến độ & gu đọc cá nhân';
      desc.textContent = 'Theo dõi mục tiêu đọc năm, phân bố đa thể loại, tác giả, nhà phát hành và xem lại toàn bộ ghi chú sách của bạn.';
    } else {
      eyebrow.textContent = 'TIỂU THUYẾT DỊCH TIẾNG VIỆT · 100% FICTION';
      title.textContent = 'Thư mục sách cần đọc';
      desc.textContent = 'Kho tiểu thuyết dịch thuần túy (không phi hư cấu / self-help) — kết hợp kinh điển dễ đọc với trinh thám, giật gân Nhật Bản, châu Á và Âu–Mỹ từ xưa đến mới xuất bản 2026.';
    }
  }

  function hasActiveFilters() {
    return (
      ui.search.trim() !== '' ||
      ui.origin !== 'all' ||
      ui.genres.size > 0 ||
      ui.author !== 'all' ||
      ui.publisher !== 'all' ||
      ui.year !== 'all' ||
      ui.status !== 'all'
    );
  }

  function render() {
    const allBooks = getAllBooks();
    renderHeroText();
    updateCounters();

    const controlsEl = document.getElementById('controlsSection');
    const myListBar = document.getElementById('myListBar');
    const timelineJump = document.getElementById('timelineJump');
    const catalogCont = document.getElementById('catalogContainer');
    const statsView = document.getElementById('statsView');

    if (ui.view === 'stats') {
      controlsEl.style.display = 'none';
      myListBar.style.display = 'none';
      timelineJump.style.display = 'none';
      catalogCont.style.display = 'none';
      document.getElementById('authorSpotlight').style.display = 'none';
      statsView.style.display = 'block';
      renderStats();
      return;
    }

    controlsEl.style.display = 'flex';
    catalogCont.style.display = 'block';
    statsView.style.display = 'none';
    myListBar.style.display = ui.view === 'my-list' ? 'flex' : 'none';
    document.getElementById('btnResetFilters').style.display = hasActiveFilters() ? 'inline-block' : 'none';

    renderAuthorSpotlight(allBooks);

    const filtered = getFilteredBooks();
    const genreHint = ui.genres.size > 1 ? ` · Giao ${ui.genres.size} thể loại` : '';
    document.getElementById('resultMeta').textContent = `${filtered.length} đầu sách${genreHint}`;

    const gridEl = document.getElementById('booksGrid');
    const listEl = document.getElementById('booksList');
    const tlEl = document.getElementById('timelineView');
    const emptyEl = document.getElementById('emptyState');
    const loadMoreWrap = document.getElementById('loadMoreWrap');

    if (filtered.length === 0) {
      gridEl.style.display = 'none';
      listEl.style.display = 'none';
      tlEl.style.display = 'none';
      timelineJump.style.display = 'none';
      loadMoreWrap.style.display = 'none';
      emptyEl.style.display = 'block';
      return;
    }

    emptyEl.style.display = 'none';

    if (ui.view === 'timeline') {
      gridEl.style.display = 'none';
      listEl.style.display = 'none';
      loadMoreWrap.style.display = 'none';
      tlEl.style.display = 'flex';
      timelineJump.style.display = 'flex';
      renderTimeline(filtered, tlEl, timelineJump);
      return;
    }

    tlEl.style.display = 'none';
    timelineJump.style.display = 'none';

    const slice = filtered.slice(0, ui.visibleCount);
    if (ui.layout === 'grid') {
      gridEl.style.display = 'grid';
      listEl.style.display = 'none';
      gridEl.innerHTML = slice.map(renderBookCard).join('');
    } else {
      gridEl.style.display = 'none';
      listEl.style.display = 'block';
      const header = `
        <div class="list-row list-header">
          <span class="hide-md">№</span>
          <span>Bìa</span>
          <span>Tác phẩm</span>
          <span class="hide-md">Tác giả</span>
          <span class="hide-md">Thể loại</span>
          <span class="hide-md">Phát hành</span>
          <span>VN năm</span>
          <span>Trạng thái</span>
        </div>`;
      listEl.innerHTML = header + slice.map((b, i) => renderListRow(b, i)).join('');
    }

    if (filtered.length > ui.visibleCount) {
      loadMoreWrap.style.display = 'flex';
      const rem = filtered.length - ui.visibleCount;
      document.getElementById('btnLoadMore').textContent = `Xem thêm ${Math.min(PAGE_SIZE, rem)} sách (còn ${rem})`;
    } else {
      loadMoreWrap.style.display = 'none';
    }
  }

  function renderTimeline(books, container, jumpBar) {
    const groups = new Map();
    const bucketOrder = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2017–2019', 'Trước 2017', 'Khác / Kinh điển'];
    bucketOrder.forEach((k) => groups.set(k, []));

    books.forEach((b) => {
      const y = Number(b.vnReleaseYear) || 0;
      let key = 'Khác / Kinh điển';
      if (y >= 2020 && y <= 2026) key = String(y);
      else if (y >= 2017 && y <= 2019) key = '2017–2019';
      else if (y > 0 && y < 2017) key = 'Trước 2017';
      groups.get(key).push(b);
    });

    const nonEmpty = [];
    groups.forEach((arr, key) => {
      if (arr.length > 0) nonEmpty.push([key, arr]);
    });

    jumpBar.innerHTML = nonEmpty
      .map(([k, arr]) => `<button class="year-jump-btn" data-jump="tl-${escapeHtml(k)}">${escapeHtml(k)} (${arr.length})</button>`)
      .join('');

    const tagMap = { '2026': 'Mới nhất tại VN', '2025': 'Phát hành 2025', '2024': 'Phát hành 2024', '2023': 'Phát hành 2023' };

    container.innerHTML = nonEmpty
      .map(([key, arr]) => {
        const tag = tagMap[key] ? `<span class="timeline-year-tag">${tagMap[key]}</span>` : '';
        return `
          <section class="timeline-group" id="tl-${escapeHtml(key)}">
            <div class="timeline-group-header">
              <h2 class="timeline-year-title">${escapeHtml(key)} ${tag}</h2>
              <span class="timeline-count">${arr.length} đầu sách</span>
            </div>
            <div class="timeline-grid">
              ${arr.map(renderBookCard).join('')}
            </div>
          </section>
        `;
      })
      .join('');
  }

  // --- Stats View ---
  function renderStats() {
    const all = getAllBooks();
    let want = 0, reading = 0, read = 0, readThisYear = 0, totalPagesRead = 0;
    const curYear = new Date().getFullYear();
    const myBooks = [];
    const notedBooks = [];

    all.forEach((b) => {
      const r = getRecord(b.id);
      if (r.status === 'want') { want++; myBooks.push(b); }
      else if (r.status === 'reading') { reading++; myBooks.push(b); }
      else if (r.status === 'read') {
        read++;
        myBooks.push(b);
        totalPagesRead += Number(b.pages) || 0;
        if ((r.finishedYear || curYear) === curYear) readThisYear++;
      }
      if (r.note && r.note.trim()) notedBooks.push({ book: b, note: r.note.trim(), rating: r.rating || 0 });
    });

    const goal = Math.max(1, Number(userState.goalYear) || 24);
    const pct = Math.min(100, Math.round((readThisYear / goal) * 100));

    const usePersonal = myBooks.length >= 3;
    const pool = usePersonal ? myBooks : all;
    const poolLabel = usePersonal ? 'Tủ sách của bạn' : 'Toàn bộ thư viện';

    const topSingle = (fn, limit = 7) => {
      const m = {};
      pool.forEach((b) => {
        const k = fn(b);
        if (k) m[k] = (m[k] || 0) + 1;
      });
      return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, limit);
    };

    const genreMap = {};
    pool.forEach((b) => {
      getBookGenres(b).forEach((g) => {
        genreMap[g] = (genreMap[g] || 0) + 1;
      });
    });
    const topGenres = Object.entries(genreMap).sort((a, b) => b[1] - a[1]).slice(0, 8);

    const renderBars = (entries) => {
      const max = entries.length ? entries[0][1] : 1;
      return `<div class="bar-list">${entries
        .map(
          ([label, cnt]) => `
        <div class="bar-item">
          <div class="bar-label-row">
            <span>${escapeHtml(label)}</span>
            <span class="bar-count">${cnt} cuốn</span>
          </div>
          <div class="bar-bg"><div class="bar-fg" style="width:${Math.max(4, Math.round((cnt / max) * 100))}%"></div></div>
        </div>`
        )
        .join('')}</div>`;
    };

    const topAuthors = topSingle((b) => b.author, 8);
    const topPubs = topSingle((b) => b.publisher, 8);
    const topOrigins = topSingle((b) => b.origin, 5);

    const notesHtml = notedBooks.length
      ? `<div class="notes-feed">${notedBooks
          .map(
            ({ book, note, rating }) => `
        <div class="note-card" data-open-id="${escapeHtml(book.id)}">
          <div class="note-card-title">${escapeHtml(book.title)} — <span style="color:var(--ink-muted)">${escapeHtml(book.author)}</span> ${rating ? '· ' + '★'.repeat(rating) : ''}</div>
          <p class="note-card-text">${escapeHtml(note)}</p>
        </div>`
          )
          .join('')}</div>`
      : `<p class="kpi-sub" style="margin-top:12px">Chưa có ghi chú nào. Bấm vào bất kỳ cuốn sách nào để viết cảm nhận hoặc trích dẫn yêu thích.</p>`;

    document.getElementById('statsView').innerHTML = `
      <div class="stats-kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Đã đọc</div>
          <div class="kpi-val">${read}</div>
          <div class="kpi-sub">${totalPagesRead > 0 ? totalPagesRead.toLocaleString('vi-VN') + ' trang đã ghi nhận' : 'Bắt đầu đánh dấu sách đã đọc'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Đang đọc</div>
          <div class="kpi-val">${reading}</div>
          <div class="kpi-sub">Cuốn sách đang trên bàn đọc</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Muốn đọc</div>
          <div class="kpi-val">${want}</div>
          <div class="kpi-sub">Trong danh sách chờ đọc</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tổng kho tiểu thuyết</div>
          <div class="kpi-val">${all.length}</div>
          <div class="kpi-sub">${all.filter((b) => b.origin === 'Nhật Bản').length} Nhật · ${all.filter((b) => b.origin === 'Châu Á khác').length} Châu Á · ${all.filter((b) => b.origin === 'Âu - Mỹ').length} Âu-Mỹ</div>
        </div>
      </div>

      <div class="stats-panel" style="margin-bottom:24px">
        <div class="goal-header">
          <div>
            <div class="section-heading" style="margin-bottom:4px">Mục tiêu đọc năm ${curYear}</div>
            <div style="font-size:14px"><strong>${readThisYear}</strong> / ${goal} cuốn đã hoàn thành (${pct}%)</div>
          </div>
          <label class="goal-input-wrap">
            Mục tiêu năm:
            <input type="number" id="goalInput" class="goal-input" min="1" max="500" value="${goal}" />
            cuốn
          </label>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>

      <div class="stats-two-col">
        <div class="stats-panel">
          <div class="section-heading">Phân bố đa thể loại (${poolLabel})</div>
          ${renderBars(topGenres)}
        </div>
        <div class="stats-panel">
          <div class="section-heading">Khu vực văn học</div>
          ${renderBars(topOrigins)}
        </div>
      </div>

      <div class="stats-two-col">
        <div class="stats-panel">
          <div class="section-heading">Tác giả nhiều tác phẩm nhất</div>
          ${renderBars(topAuthors)}
        </div>
        <div class="stats-panel">
          <div class="section-heading">Nhà phát hành tại Việt Nam</div>
          ${renderBars(topPubs)}
        </div>
      </div>

      <div class="stats-panel">
        <div class="section-heading">Ghi chú &amp; cảm nhận gần đây (${notedBooks.length})</div>
        ${notesHtml}
      </div>
    `;

    const goalInput = document.getElementById('goalInput');
    if (goalInput) {
      goalInput.addEventListener('change', () => {
        const val = Math.max(1, Math.min(500, Number(goalInput.value) || 24));
        userState.goalYear = val;
        saveState();
        renderStats();
        showToast(`Đã cập nhật mục tiêu đọc năm: ${val} cuốn`);
      });
    }
  }

  // --- Book Detail Slide-over Drawer ---
  function openBookDrawer(bookId) {
    const allBooks = getAllBooks();
    const book = allBooks.find((b) => b.id === bookId);
    if (!book) return;
    ui.activeBookId = bookId;

    const rec = getRecord(book.id);
    const bGenres = getBookGenres(book);
    const paras = getBookParagraphs(book);
    const authorProf = getAuthorProfile(book.author, allBooks);
    const authorBookCount = allBooks.filter((b) => b.author === book.author).length;

    const coverSrc = book.cover || fallbackCoverSvg(book.title, book.author);
    const qEncoded = encodeURIComponent(`${book.title} ${book.author}`);
    const fahasaUrl = `https://www.fahasa.com/searchengine?q=${qEncoded}`;
    const tikiSearchUrl = book.source === 'Tiki' && book.sourceUrl ? book.sourceUrl : `https://tiki.vn/search?q=${qEncoded}`;
    const shopeeUrl = `https://shopee.vn/search?keyword=${encodeURIComponent('sách ' + book.title + ' ' + book.author)}`;
    const goodreadsUrl = `https://www.goodreads.com/search?q=${qEncoded}`;
    const officialBtn =
      book.source === 'IPM' && book.sourceUrl
        ? `<a class="store-link primary" href="${escapeHtml(book.sourceUrl)}" target="_blank" rel="noopener">IPM chính hãng ↗</a>`
        : book.source === 'Nhã Nam' && book.sourceUrl
        ? `<a class="store-link primary" href="${escapeHtml(book.sourceUrl)}" target="_blank" rel="noopener">Nhã Nam chính hãng ↗</a>`
        : '';

    const similar = getSimilarBooks(book, 6);

    const authorBioHtml = authorProf
      ? `
      <div class="drawer-section">
        <div class="section-heading">Giới thiệu tác giả</div>
        <div class="author-bio-card">
          <div class="author-bio-header">
            <h3 class="author-bio-name">${escapeHtml(book.author)}</h3>
            <span class="author-bio-meta">${escapeHtml(authorProf.country)}${authorProf.years ? ' · ' + escapeHtml(authorProf.years) : ''}</span>
          </div>
          ${authorProf.tagline ? `<p class="author-bio-tagline">${escapeHtml(authorProf.tagline)}</p>` : ''}
          <p class="author-bio-text">${escapeHtml(authorProf.bio)}</p>
          ${
            authorProf.awards && authorProf.awards.length
              ? `<div class="author-awards-list">${authorProf.awards.map((aw) => `<span class="award-badge">✦ ${escapeHtml(aw)}</span>`).join('')}</div>`
              : ''
          }
          <div class="author-bio-actions">
            <button class="btn-ghost small" id="btnViewAllByAuthor">Xem tất cả ${authorBookCount} tác phẩm của ${escapeHtml(book.author)} →</button>
          </div>
        </div>
      </div>`
      : '';

    document.getElementById('drawerIndex').textContent = `№ ${String(book._catalogIdx).padStart(3, '0')} · ${book.origin.toUpperCase()}`;

    const body = document.getElementById('drawerBody');
    body.innerHTML = `
      <div class="drawer-hero">
        <div class="drawer-cover-wrap">
          <img src="${escapeHtml(coverSrc)}" alt="Bìa sách ${escapeHtml(book.title)}" onerror="this.onerror=null;this.src='${fallbackCoverSvg(book.title, book.author)}';" />
        </div>
        <div>
          <div class="drawer-badges">
            <span class="meta-tag solid">${escapeHtml(book.origin)}</span>
            ${bGenres.map((g) => `<span class="meta-tag">${escapeHtml(g)}</span>`).join('')}
          </div>
          <h2 class="drawer-title" id="drawerTitle">${escapeHtml(book.title)}</h2>
          <button class="drawer-author" id="drawerFilterAuthor" title="Xem tất cả sách và tiểu sử tác giả">${escapeHtml(book.author)}</button>

          <div class="specs-grid">
            <div class="spec-item">
              <span class="spec-label">Xuất bản tại VN</span>
              <span class="spec-value">${escapeHtml(formatVnDate(book))}</span>
            </div>
            <div class="spec-item">
              <span class="spec-label">Nhà phát hành</span>
              <span class="spec-value">${escapeHtml(book.publisher || '—')}</span>
            </div>
            ${book.printingHouse ? `<div class="spec-item"><span class="spec-label">NXB liên kết</span><span class="spec-value">${escapeHtml(book.printingHouse)}</span></div>` : ''}
            ${book.translator ? `<div class="spec-item"><span class="spec-label">Dịch giả</span><span class="spec-value">${escapeHtml(book.translator)}</span></div>` : ''}
            ${book.pages > 0 ? `<div class="spec-item"><span class="spec-label">Độ dài</span><span class="spec-value">${book.pages} trang</span></div>` : ''}
            ${book.rating > 0 ? `<div class="spec-item"><span class="spec-label">Đánh giá độc giả</span><span class="spec-value">★ ${book.rating.toFixed(1)}${book.reviews > 0 ? ` (${book.reviews} lượt)` : ''}</span></div>` : ''}
          </div>
        </div>
      </div>

      <!-- Personal Read List Controls -->
      <div class="tracker-box">
        <div class="section-heading">Theo dõi đọc cá nhân</div>
        <div class="status-segmented" id="drawerStatusGroup">
          <button class="seg-btn ${rec.status === '' ? 'active' : ''}" data-st="">Chưa lưu</button>
          <button class="seg-btn ${rec.status === 'want' ? 'active' : ''}" data-st="want">Muốn đọc</button>
          <button class="seg-btn ${rec.status === 'reading' ? 'active' : ''}" data-st="reading">Đang đọc</button>
          <button class="seg-btn ${rec.status === 'read' ? 'active' : ''}" data-st="read">Đã đọc</button>
        </div>

        <div class="rating-row">
          <span class="spec-label">Đánh giá của bạn</span>
          <div class="star-picker" id="drawerStars">
            ${[1, 2, 3, 4, 5]
              .map((n) => `<button class="star-btn ${n <= (rec.rating || 0) ? 'filled' : ''}" data-star="${n}" aria-label="${n} sao">★</button>`)
              .join('')}
          </div>
        </div>

        <textarea id="drawerNote" class="note-area" placeholder="Viết ghi chú cá nhân, trích dẫn ấn tượng hoặc cảm nhận sau khi đọc...">${escapeHtml(rec.note || '')}</textarea>
        <span class="note-saved-hint" id="noteSavedHint">Tự động lưu trên trình duyệt của bạn.</span>
      </div>

      <!-- Verbatim Book Summary from Bookstore / Publisher -->
      <div class="drawer-section">
        <div class="section-heading">
          Giới thiệu nội dung sách
          <span class="source-caption">· Nguồn: ${escapeHtml(book.source || book.publisher || 'NXB')}</span>
        </div>
        <div class="verbatim-body">
          ${paras.map((p) => `<p class="verbatim-para">${escapeHtml(p)}</p>`).join('')}
        </div>
      </div>

      <!-- Author Bio & Awards Card -->
      ${authorBioHtml}

      <!-- Quick Bookstore & Reference Links -->
      <div class="drawer-section">
        <div class="section-heading">Tra cứu giá &amp; mua sách</div>
        <div class="store-links">
          ${officialBtn}
          <a class="store-link ${!officialBtn ? 'primary' : ''}" href="${escapeHtml(tikiSearchUrl)}" target="_blank" rel="noopener">Tiki ↗</a>
          <a class="store-link" href="${escapeHtml(fahasaUrl)}" target="_blank" rel="noopener">Fahasa ↗</a>
          <a class="store-link" href="${escapeHtml(shopeeUrl)}" target="_blank" rel="noopener">Shopee Sách ↗</a>
          <a class="store-link" href="${escapeHtml(goodreadsUrl)}" target="_blank" rel="noopener">Goodreads ↗</a>
        </div>
      </div>

      <!-- Similar Book Recommendations -->
      <div class="drawer-section">
        <div class="section-heading">Nếu bạn thích cuốn này...</div>
        <div class="similar-grid">
          ${similar
            .map(
              (sb) => `
            <div class="similar-card" data-sim-id="${escapeHtml(sb.id)}">
              <div class="similar-cover">
                <img src="${escapeHtml(sb.cover || fallbackCoverSvg(sb.title, sb.author))}" alt="${escapeHtml(sb.title)}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackCoverSvg(sb.title, sb.author)}';" />
              </div>
              <div class="similar-title">${escapeHtml(sb.title)}</div>
              <div class="similar-author">${escapeHtml(sb.author)}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;

    body.scrollTop = 0;

    const filterByThisAuthor = () => {
      closeBookDrawer();
      ui.view = 'catalog';
      ui.search = '';
      ui.author = book.author;
      ui.origin = 'all';
      ui.genres.clear();
      ui.publisher = 'all';
      ui.year = 'all';
      ui.status = 'all';
      syncControlsToUi();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Đang xem hồ sơ & sách của ${book.author}`);
    };

    document.getElementById('drawerFilterAuthor').addEventListener('click', filterByThisAuthor);
    const viewAllBtn = document.getElementById('btnViewAllByAuthor');
    if (viewAllBtn) viewAllBtn.addEventListener('click', filterByThisAuthor);

    document.getElementById('drawerStatusGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      const st = btn.dataset.st;
      updateRecord(book.id, { status: st });
      document.querySelectorAll('#drawerStatusGroup .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      render();
      showToast(st ? `Đã chuyển sang "${STATUS_LABELS[st]}"` : 'Đã bỏ đánh dấu trạng thái');
    });

    document.getElementById('drawerStars').addEventListener('click', (e) => {
      const btn = e.target.closest('.star-btn');
      if (!btn) return;
      const clicked = Number(btn.dataset.star);
      const cur = getRecord(book.id).rating || 0;
      const next = cur === clicked ? 0 : clicked;
      updateRecord(book.id, { rating: next });
      document.querySelectorAll('#drawerStars .star-btn').forEach((b) => {
        b.classList.toggle('filled', Number(b.dataset.star) <= next);
      });
      render();
    });

    let noteDebounce = null;
    const noteEl = document.getElementById('drawerNote');
    const hintEl = document.getElementById('noteSavedHint');
    noteEl.addEventListener('input', () => {
      hintEl.textContent = 'Đang lưu...';
      clearTimeout(noteDebounce);
      noteDebounce = setTimeout(() => {
        updateRecord(book.id, { note: noteEl.value });
        hintEl.textContent = 'Đã lưu ghi chú.';
      }, 350);
    });

    body.querySelectorAll('.similar-card').forEach((card) => {
      card.addEventListener('click', () => openBookDrawer(card.dataset.simId));
    });

    document.getElementById('drawerBackdrop').classList.add('open');
    document.getElementById('detailDrawer').classList.add('open');
    document.getElementById('detailDrawer').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeBookDrawer() {
    document.getElementById('drawerBackdrop').classList.remove('open');
    document.getElementById('detailDrawer').classList.remove('open');
    document.getElementById('detailDrawer').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    ui.activeBookId = null;
  }

  // --- Add / Edit Book Modal ---
  function openBookModal(editBookId = null) {
    const form = document.getElementById('bookForm');
    form.reset();
    const delBtn = document.getElementById('btnDeleteCustomBook');
    const cbs = form.querySelectorAll('input[name="fGenres"]');
    cbs.forEach((cb) => (cb.checked = false));

    if (editBookId) {
      const book = getAllBooks().find((b) => b.id === editBookId);
      if (!book) return;
      const rec = getRecord(book.id);
      const bGenres = getBookGenres(book);
      document.getElementById('bookModalTitle').textContent = 'Chỉnh sửa thông tin sách';
      document.getElementById('fBookId').value = book.id;
      document.getElementById('fTitle').value = book.title || '';
      document.getElementById('fAuthor').value = book.author || '';
      document.getElementById('fOrigin').value = book.origin || 'Nhật Bản';
      cbs.forEach((cb) => (cb.checked = bGenres.includes(cb.value)));
      document.getElementById('fPublisher').value = book.publisher || '';
      document.getElementById('fReleaseDate').value = book.vnReleaseDate || (book.vnReleaseYear ? String(book.vnReleaseYear) : '');
      document.getElementById('fPages').value = book.pages || '';
      document.getElementById('fTranslator').value = book.translator || '';
      document.getElementById('fStatus').value = rec.status || '';
      document.getElementById('fCover').value = book.cover || '';
      document.getElementById('fDescription').value = getBookParagraphs(book).join('\n\n');
      delBtn.style.display = book._isCustom ? 'inline-block' : 'none';
    } else {
      document.getElementById('bookModalTitle').textContent = 'Thêm sách mới vào Read List';
      document.getElementById('fBookId').value = '';
      document.getElementById('fStatus').value = 'want';
      cbs.forEach((cb) => { if (cb.value === 'Trinh thám') cb.checked = true; });
      delBtn.style.display = 'none';
    }

    document.getElementById('bookModalBackdrop').classList.add('open');
  }

  function closeBookModal() {
    document.getElementById('bookModalBackdrop').classList.remove('open');
  }

  function handleSaveBook(e) {
    e.preventDefault();
    const editId = document.getElementById('fBookId').value.trim();
    const title = document.getElementById('fTitle').value.trim();
    const author = document.getElementById('fAuthor').value.trim();
    if (!title || !author) return;

    const checkedGenres = Array.from(document.querySelectorAll('#fGenresWrap input[name="fGenres"]:checked')).map((i) => i.value);
    const genres = checkedGenres.length ? checkedGenres : ['Văn học hiện đại'];

    const relRaw = document.getElementById('fReleaseDate').value.trim();
    let vnReleaseYear = 0;
    let vnReleaseDate = '';
    const mDate = relRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const mYear = relRaw.match(/(\d{4})/);
    if (mDate) {
      vnReleaseDate = relRaw;
      vnReleaseYear = Number(mDate[1]);
    } else if (mYear) {
      vnReleaseYear = Number(mYear[1]);
      vnReleaseDate = `${vnReleaseYear}-01-01`;
    }

    const descRaw = document.getElementById('fDescription').value.trim();
    const paragraphs = descRaw
      ? descRaw.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
      : [`${title} — ${author}.`];

    const payload = {
      title,
      author,
      origin: document.getElementById('fOrigin').value,
      genres,
      publisher: document.getElementById('fPublisher').value.trim() || 'Tự thêm',
      vnReleaseDate,
      vnReleaseYear,
      pages: Number(document.getElementById('fPages').value) || 0,
      translator: document.getElementById('fTranslator').value.trim(),
      cover: document.getElementById('fCover').value.trim(),
      summary: paragraphs[0],
      paragraphs
    };

    const chosenStatus = document.getElementById('fStatus').value;

    if (editId) {
      const customIdx = userState.customBooks.findIndex((b) => b.id === editId);
      if (customIdx >= 0) {
        userState.customBooks[customIdx] = { ...userState.customBooks[customIdx], ...payload };
      } else {
        userState.bookEdits[editId] = { ...(userState.bookEdits[editId] || {}), ...payload };
      }
      updateRecord(editId, { status: chosenStatus });
      saveState();
      populateFilterDropdowns();
      closeBookModal();
      render();
      if (ui.activeBookId === editId) openBookDrawer(editId);
      showToast('Đã cập nhật thông tin sách');
    } else {
      const newId = 'custom_' + Date.now();
      const newBook = {
        id: newId,
        printingHouse: '',
        rating: 0,
        reviews: 0,
        sold: 0,
        favoriteAuthor: false,
        source: 'Cá nhân',
        sourceUrl: '',
        ...payload
      };
      userState.customBooks.unshift(newBook);
      if (chosenStatus) updateRecord(newId, { status: chosenStatus });
      saveState();
      populateFilterDropdowns();
      closeBookModal();
      render();
      showToast(`Đã thêm "${title}" vào danh mục`);
    }
  }

  // --- Backup / Export & Import ---
  function exportBackup() {
    const data = { app: 'SHIORI_READLIST', version: 2, exportedAt: new Date().toISOString(), state: userState };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiori-readlist-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    document.getElementById('backupStatus').textContent = 'Đã xuất file sao lưu thành công.';
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const st = parsed.state || parsed;
        if (!st || typeof st !== 'object' || !('records' in st)) throw new Error('Invalid');
        userState = {
          theme: st.theme || userState.theme,
          goalYear: st.goalYear || 24,
          records: st.records || {},
          customBooks: Array.isArray(st.customBooks) ? st.customBooks : [],
          bookEdits: st.bookEdits || {}
        };
        saveState();
        applyTheme(userState.theme);
        populateFilterDropdowns();
        render();
        document.getElementById('backupStatus').textContent = 'Đã khôi phục dữ liệu cá nhân thành công!';
        showToast('Đã nhập dữ liệu sao lưu');
      } catch (err) {
        document.getElementById('backupStatus').textContent = 'Lỗi: File JSON không đúng định dạng sao lưu của SHIORI.';
      }
    };
    reader.readAsText(file);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.getElementById('themeIconSun').style.display = theme === 'dark' ? 'none' : 'block';
    document.getElementById('themeIconMoon').style.display = theme === 'dark' ? 'block' : 'none';
  }

  function syncControlsToUi() {
    document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.view === ui.view));
    document.querySelectorAll('#originPills .pill').forEach((p) => p.classList.toggle('active', p.dataset.origin === ui.origin));
    document.querySelectorAll('#genrePills .pill').forEach((p) => {
      const g = p.dataset.genre;
      if (g === 'all') p.classList.toggle('active', ui.genres.size === 0);
      else p.classList.toggle('active', ui.genres.has(g));
    });
    document.querySelectorAll('.mylist-tab').forEach((t) => t.classList.toggle('active', t.dataset.ml === ui.myListSub));
    document.getElementById('searchInput').value = ui.search;
    document.getElementById('searchClear').style.display = ui.search ? 'block' : 'none';
    document.getElementById('authorFilter').value = ui.author;
    document.getElementById('publisherFilter').value = ui.publisher;
    document.getElementById('yearFilter').value = ui.year;
    document.getElementById('statusFilter').value = ui.status;
    document.getElementById('sortSelect').value = ui.sort;
    document.getElementById('btnViewGrid').classList.toggle('active', ui.layout === 'grid');
    document.getElementById('btnViewList').classList.toggle('active', ui.layout === 'list');
  }

  function resetFilters() {
    ui.search = '';
    ui.origin = 'all';
    ui.genres.clear();
    ui.author = 'all';
    ui.publisher = 'all';
    ui.year = 'all';
    ui.status = 'all';
    ui.visibleCount = PAGE_SIZE;
    syncControlsToUi();
    render();
  }

  // --- Bind Events ---
  function init() {
    applyTheme(userState.theme);
    buildModalGenreCheckboxes();
    populateFilterDropdowns();
    syncControlsToUi();
    render();

    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        ui.view = tab.dataset.view;
        ui.visibleCount = PAGE_SIZE;
        syncControlsToUi();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.getElementById('brandHome').addEventListener('click', () => {
      ui.view = 'catalog';
      resetFilters();
    });

    const searchEl = document.getElementById('searchInput');
    const clearEl = document.getElementById('searchClear');
    searchEl.addEventListener('input', () => {
      ui.search = searchEl.value;
      ui.visibleCount = PAGE_SIZE;
      clearEl.style.display = ui.search ? 'block' : 'none';
      render();
    });
    clearEl.addEventListener('click', () => {
      ui.search = '';
      searchEl.value = '';
      clearEl.style.display = 'none';
      render();
      searchEl.focus();
    });

    document.getElementById('originPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill');
      if (!btn) return;
      ui.origin = btn.dataset.origin;
      ui.visibleCount = PAGE_SIZE;
      syncControlsToUi();
      render();
    });

    // Multi-genre toggle pills!
    document.getElementById('genrePills').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill');
      if (!btn) return;
      const g = btn.dataset.genre;
      if (g === 'all') {
        ui.genres.clear();
      } else {
        if (ui.genres.has(g)) ui.genres.delete(g);
        else ui.genres.add(g);
      }
      ui.visibleCount = PAGE_SIZE;
      syncControlsToUi();
      render();
    });

    document.getElementById('authorFilter').addEventListener('change', (e) => {
      ui.author = e.target.value;
      ui.visibleCount = PAGE_SIZE;
      render();
    });
    document.getElementById('publisherFilter').addEventListener('change', (e) => {
      ui.publisher = e.target.value;
      ui.visibleCount = PAGE_SIZE;
      render();
    });
    document.getElementById('yearFilter').addEventListener('change', (e) => {
      ui.year = e.target.value;
      ui.visibleCount = PAGE_SIZE;
      render();
    });
    document.getElementById('statusFilter').addEventListener('change', (e) => {
      ui.status = e.target.value;
      ui.visibleCount = PAGE_SIZE;
      render();
    });
    document.getElementById('sortSelect').addEventListener('change', (e) => {
      ui.sort = e.target.value;
      ui.visibleCount = PAGE_SIZE;
      render();
    });

    document.getElementById('btnViewGrid').addEventListener('click', () => { ui.layout = 'grid'; syncControlsToUi(); render(); });
    document.getElementById('btnViewList').addEventListener('click', () => { ui.layout = 'list'; syncControlsToUi(); render(); });

    document.getElementById('myListBar').addEventListener('click', (e) => {
      const btn = e.target.closest('.mylist-tab');
      if (!btn) return;
      ui.myListSub = btn.dataset.ml;
      syncControlsToUi();
      render();
    });

    document.getElementById('timelineJump').addEventListener('click', (e) => {
      const btn = e.target.closest('.year-jump-btn');
      if (!btn) return;
      const target = document.getElementById(btn.dataset.jump);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('btnResetFilters').addEventListener('click', resetFilters);
    document.getElementById('btnEmptyReset').addEventListener('click', () => {
      if (ui.view === 'my-list') ui.view = 'catalog';
      resetFilters();
    });
    document.getElementById('btnLoadMore').addEventListener('click', () => { ui.visibleCount += PAGE_SIZE; render(); });
    document.getElementById('btnShowAll').addEventListener('click', () => { ui.visibleCount = 9999; render(); });

    document.getElementById('catalogContainer').addEventListener('click', (e) => {
      const quickBtn = e.target.closest('[data-quick-id]');
      if (quickBtn) {
        e.stopPropagation();
        const id = quickBtn.dataset.quickId;
        const cur = getRecord(id).status || '';
        const order = ['', 'want', 'reading', 'read'];
        const next = order[(order.indexOf(cur) + 1) % order.length];
        updateRecord(id, { status: next });
        render();
        showToast(next ? `Đã đánh dấu: ${STATUS_LABELS[next]}` : 'Đã bỏ khỏi danh sách');
        return;
      }
      const item = e.target.closest('[data-id]');
      if (item) openBookDrawer(item.dataset.id);
    });

    document.getElementById('statsView').addEventListener('click', (e) => {
      const nc = e.target.closest('[data-open-id]');
      if (nc) openBookDrawer(nc.dataset.openId);
    });

    document.getElementById('drawerBackdrop').addEventListener('click', closeBookDrawer);
    document.getElementById('btnCloseDrawer').addEventListener('click', closeBookDrawer);
    document.getElementById('btnEditCurrentBook').addEventListener('click', () => {
      if (ui.activeBookId) openBookModal(ui.activeBookId);
    });

    document.getElementById('btnAddBook').addEventListener('click', () => openBookModal(null));
    document.getElementById('btnCloseBookModal').addEventListener('click', closeBookModal);
    document.getElementById('btnCancelBookModal').addEventListener('click', closeBookModal);
    document.getElementById('bookForm').addEventListener('submit', handleSaveBook);
    document.getElementById('btnDeleteCustomBook').addEventListener('click', () => {
      const id = document.getElementById('fBookId').value;
      if (!id) return;
      userState.customBooks = userState.customBooks.filter((b) => b.id !== id);
      delete userState.records[id];
      saveState();
      populateFilterDropdowns();
      closeBookModal();
      closeBookDrawer();
      render();
      showToast('Đã xóa sách khỏi danh mục');
    });

    document.getElementById('btnBackup').addEventListener('click', () => {
      document.getElementById('backupStatus').textContent = '';
      document.getElementById('backupModalBackdrop').classList.add('open');
    });
    document.getElementById('btnCloseBackupModal').addEventListener('click', () => {
      document.getElementById('backupModalBackdrop').classList.remove('open');
    });
    document.getElementById('backupModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'backupModalBackdrop') e.target.classList.remove('open');
    });
    document.getElementById('btnExportJson').addEventListener('click', exportBackup);
    document.getElementById('inputImportJson').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) importBackup(e.target.files[0]);
      e.target.value = '';
    });

    document.getElementById('btnTheme').addEventListener('click', () => {
      userState.theme = userState.theme === 'dark' ? 'light' : 'dark';
      saveState();
      applyTheme(userState.theme);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeBookModal();
        document.getElementById('backupModalBackdrop').classList.remove('open');
        closeBookDrawer();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
