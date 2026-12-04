(() => {
  let searchDataPromise = null;
  let statsDataPromise = null;
  let searchModal = null;
  let searchInput = null;
  let searchResults = null;
  let searchMeta = null;
  let selectedIndex = -1;
  let currentMatches = [];
  let lightboxEl = null;
  let progressBar = null;
  let progressRaf = null;

  function fetchSearchData() {
    if (!searchDataPromise) {
      searchDataPromise = fetch('/search.json')
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []);
    }
    return searchDataPromise;
  }

  function fetchStatsData() {
    if (!statsDataPromise) {
      statsDataPromise = fetch('/blog-stats.json')
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
    }
    return statsDataPromise;
  }

  /* ================= 1. Global Search Modal (Ctrl/Cmd + K) ================= */

  function ensureSearchModal() {
    if (searchModal) return searchModal;

    const modal = document.createElement('div');
    modal.className = 'blog-search-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '站内搜索');
    modal.hidden = true;

    const backdrop = document.createElement('div');
    backdrop.className = 'blog-search-backdrop';
    backdrop.addEventListener('click', closeSearch);

    const panel = document.createElement('div');
    panel.className = 'blog-search-panel';

    const header = document.createElement('div');
    header.className = 'blog-search-header';

    const icon = document.createElement('span');
    icon.className = 'blog-search-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '⌕';

    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'blog-search-input';
    input.placeholder = '搜索文章标题、标签或正文关键词...';
    input.autocomplete = 'off';
    input.spellcheck = false;

    const escBtn = document.createElement('button');
    escBtn.type = 'button';
    escBtn.className = 'blog-search-kbd';
    escBtn.textContent = 'ESC';
    escBtn.addEventListener('click', closeSearch);

    header.append(icon, input, escBtn);

    const meta = document.createElement('div');
    meta.className = 'blog-search-meta';
    meta.textContent = '输入关键词即时检索';

    const results = document.createElement('div');
    results.className = 'blog-search-results';

    const footer = document.createElement('div');
    footer.className = 'blog-search-footer';
    footer.innerHTML = '<span>↑↓ 切换</span><span>↵ 打开</span><span>Ctrl + K 呼出</span>';

    panel.append(header, meta, results, footer);
    modal.append(backdrop, panel);
    document.body.appendChild(modal);

    searchModal = modal;
    searchInput = input;
    searchResults = results;
    searchMeta = meta;

    input.addEventListener('input', () => {
      renderSearchResults(input.value);
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (currentMatches.length) {
          selectedIndex = (selectedIndex + 1) % currentMatches.length;
          updateActiveResult();
        }
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (currentMatches.length) {
          selectedIndex = (selectedIndex - 1 + currentMatches.length) % currentMatches.length;
          updateActiveResult();
        }
      } else if (event.key === 'Enter') {
        const activeLink = searchResults.querySelector('.blog-search-item.is-selected');
        if (activeLink) {
          event.preventDefault();
          closeSearch();
          activeLink.click();
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeSearch();
      }
    });

    return modal;
  }

  function appendHighlighted(container, text, tokens) {
    if (!tokens.length || !text) {
      container.textContent = text || '';
      return;
    }
    const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = text.split(regex);
    parts.forEach((part, idx) => {
      if (!part) return;
      if (idx % 2 === 1) {
        const mark = document.createElement('mark');
        mark.textContent = part;
        container.appendChild(mark);
      } else {
        container.appendChild(document.createTextNode(part));
      }
    });
  }

  function buildSnippet(post, tokens) {
    const body = post.content || post.excerpt || '';
    if (!tokens.length) return post.excerpt || body.slice(0, 110);
    const lower = body.toLowerCase();
    let hitPos = -1;
    for (let i = 0; i < tokens.length; i += 1) {
      const pos = lower.indexOf(tokens[i].toLowerCase());
      if (pos !== -1) {
        hitPos = pos;
        break;
      }
    }
    if (hitPos === -1) return post.excerpt || body.slice(0, 110);
    const start = Math.max(0, hitPos - 32);
    const end = Math.min(body.length, hitPos + 88);
    return (start > 0 ? '…' : '') + body.slice(start, end) + (end < body.length ? '…' : '');
  }

  function updateActiveResult() {
    const items = searchResults?.querySelectorAll('.blog-search-item') || [];
    items.forEach((el, idx) => {
      const isSelected = idx === selectedIndex;
      el.classList.toggle('is-selected', isSelected);
      if (isSelected) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  async function renderSearchResults(rawQuery) {
    const posts = await fetchSearchData();
    if (!searchResults || !searchMeta) return;

    const query = rawQuery.trim();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const lowerTokens = tokens.map((t) => t.toLowerCase());

    let matches;
    if (!tokens.length) {
      matches = posts.slice(0, 6).map((post) => ({ post, score: 1 }));
      searchMeta.textContent = `最近文章（共 ${posts.length} 篇）`;
    } else {
      matches = [];
      posts.forEach((post) => {
        const titleLower = (post.title || '').toLowerCase();
        const tagsLower = (post.tags || []).join(' ').toLowerCase();
        const catsLower = (post.categories || []).join(' ').toLowerCase();
        const contentLower = (post.content || '').toLowerCase();

        let score = 0;
        let allMatched = true;
        for (let i = 0; i < lowerTokens.length; i += 1) {
          const tok = lowerTokens[i];
          let tokenScore = 0;
          if (titleLower.includes(tok)) tokenScore += 12;
          if (tagsLower.includes(tok)) tokenScore += 8;
          if (catsLower.includes(tok)) tokenScore += 6;
          if (contentLower.includes(tok)) tokenScore += 2;
          if (tokenScore === 0) {
            allMatched = false;
            break;
          }
          score += tokenScore;
        }
        if (allMatched) matches.push({ post, score });
      });
      matches.sort((a, b) => b.score - a.score);
      searchMeta.textContent = matches.length
        ? `找到 ${matches.length} 篇相关文章`
        : '没有找到匹配的文章';
    }

    currentMatches = matches;
    selectedIndex = matches.length ? 0 : -1;
    searchResults.textContent = '';

    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'blog-search-empty';
      empty.textContent = '换个关键词试试，或直接搜索标签名（如 cpp / python / 网络）。';
      searchResults.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    matches.slice(0, 12).forEach(({ post }, idx) => {
      const link = document.createElement('a');
      link.className = 'blog-search-item' + (idx === 0 ? ' is-selected' : '');
      link.href = post.url;
      link.addEventListener('mouseenter', () => {
        selectedIndex = idx;
        updateActiveResult();
      });
      link.addEventListener('click', () => {
        closeSearch();
      });

      const topRow = document.createElement('div');
      topRow.className = 'blog-search-item-top';

      const title = document.createElement('span');
      title.className = 'blog-search-item-title';
      appendHighlighted(title, post.title, tokens);

      const date = document.createElement('span');
      date.className = 'blog-search-item-date';
      date.textContent = post.date || '';

      topRow.append(title, date);

      const snippet = document.createElement('p');
      snippet.className = 'blog-search-item-snippet';
      appendHighlighted(snippet, buildSnippet(post, tokens), tokens);

      link.append(topRow, snippet);

      if (post.tags && post.tags.length) {
        const tagRow = document.createElement('div');
        tagRow.className = 'blog-search-item-tags';
        post.tags.slice(0, 4).forEach((tagName) => {
          const span = document.createElement('span');
          span.textContent = `# ${tagName}`;
          tagRow.appendChild(span);
        });
        link.appendChild(tagRow);
      }

      fragment.appendChild(link);
    });

    searchResults.appendChild(fragment);
  }

  function openSearch() {
    const modal = ensureSearchModal();
    modal.hidden = false;
    window.requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.classList.add('blog-search-open');
    renderSearchResults(searchInput.value);
    window.setTimeout(() => {
      searchInput?.focus();
      searchInput?.select();
    }, 30);
  }

  function closeSearch() {
    if (!searchModal || searchModal.hidden) return;
    searchModal.classList.remove('is-open');
    document.body.classList.remove('blog-search-open');
    window.setTimeout(() => {
      if (searchModal && !searchModal.classList.contains('is-open')) {
        searchModal.hidden = true;
      }
    }, 180);
  }

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    );
  }

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (searchModal && !searchModal.hidden) {
        closeSearch();
      } else {
        openSearch();
      }
    } else if (event.key === '/' && !isEditableTarget(event.target) && !event.ctrlKey && !event.metaKey) {
      if (!searchModal || searchModal.hidden) {
        event.preventDefault();
        openSearch();
      }
    } else if (event.key === 'Escape') {
      closeSearch();
      closeLightbox();
    }
  });

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('#blog-search-btn');
    if (trigger) {
      event.preventDefault();
      openSearch();
    }
  });

  /* ================= 2. Top Reading Progress Bar ================= */

  function ensureProgressBar() {
    if (!progressBar) {
      progressBar = document.createElement('div');
      progressBar.id = 'reading-progress';
      progressBar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(progressBar);
    }
    return progressBar;
  }

  function updateReadingProgress() {
    progressRaf = null;
    const bar = ensureProgressBar();
    const isPostPage = Boolean(document.getElementById('post'));
    if (!isPostPage) {
      bar.classList.remove('is-active');
      bar.style.transform = 'scaleX(0)';
      return;
    }

    const doc = document.documentElement;
    const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.max(0, Math.min(1, window.scrollY / scrollable));
    bar.classList.add('is-active');
    bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
  }

  window.addEventListener(
    'scroll',
    () => {
      if (!progressRaf) {
        progressRaf = window.requestAnimationFrame(updateReadingProgress);
      }
    },
    { passive: true },
  );

  /* ================= 3. Smooth Image Lightbox ================= */

  function ensureLightbox() {
    if (lightboxEl) return lightboxEl;
    const el = document.createElement('div');
    el.className = 'blog-lightbox';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '图片预览');

    const img = document.createElement('img');
    img.className = 'blog-lightbox-img';
    img.alt = '';

    const caption = document.createElement('p');
    caption.className = 'blog-lightbox-caption';

    el.append(img, caption);
    el.addEventListener('click', closeLightbox);
    document.body.appendChild(el);
    lightboxEl = el;
    return el;
  }

  function openLightbox(sourceImg) {
    const el = ensureLightbox();
    const img = el.querySelector('.blog-lightbox-img');
    const caption = el.querySelector('.blog-lightbox-caption');
    img.src = sourceImg.currentSrc || sourceImg.src;
    img.alt = sourceImg.alt || '';
    caption.textContent = sourceImg.alt || '';
    caption.hidden = !sourceImg.alt;

    el.hidden = false;
    window.requestAnimationFrame(() => el.classList.add('is-open'));
  }

  function closeLightbox() {
    if (!lightboxEl || lightboxEl.hidden) return;
    lightboxEl.classList.remove('is-open');
    window.setTimeout(() => {
      if (lightboxEl && !lightboxEl.classList.contains('is-open')) {
        lightboxEl.hidden = true;
      }
    }, 180);
  }

  document.addEventListener('click', (event) => {
    const img = event.target.closest('.markdown-body img');
    if (!img) return;
    if (img.closest('a, .about-sheet, .polaroid-wall')) return;
    if (img.naturalWidth && img.naturalWidth < 80) return;
    event.preventDefault();
    openLightbox(img);
  });

  /* ================= 4. About Page Stats & Heatmap ================= */

  function formatWordCount(count) {
    if (count >= 10000) return `${(count / 10000).toFixed(1)}w`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
    return String(count);
  }

  function formatDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  async function hydrateAboutPage() {
    const statsCard = document.getElementById('about-site-stats');
    const heatmapEl = document.getElementById('about-heatmap');
    if (!statsCard && !heatmapEl) return;

    const stats = await fetchStatsData();
    if (!stats) return;

    if (statsCard) {
      const start = new Date(`${stats.since || '2025-12-10'}T00:00:00`);
      const days = Math.max(1, Math.floor((Date.now() - start.getTime()) / 86400000));
      const setVal = (key, val) => {
        const node = statsCard.querySelector(`[data-stat="${key}"]`);
        if (node) node.textContent = val;
      };
      setVal('posts', String(stats.totalPosts));
      setVal('words', formatWordCount(stats.totalWords));
      setVal('tags', String(stats.totalTags));
      setVal('days', String(days));
    }

    if (heatmapEl) {
      const statusEl = document.getElementById('about-heatmap-status');
      const postDates = stats.postDates || {};
      const postsByDate = stats.postsByDate || {};

      // Determine end date: latest between today and newest post date so recent posts are always visible.
      let endDate = new Date();
      Object.keys(postDates).forEach((key) => {
        const parsed = new Date(`${key}T00:00:00`);
        if (!Number.isNaN(parsed.getTime()) && parsed > endDate) {
          endDate = parsed;
        }
      });

      const weeks = 52;
      const endDow = endDate.getDay();
      const startDate = new Date(endDate);
      startDate.setDate(endDate.getDate() - (weeks - 1) * 7 - endDow);

      heatmapEl.textContent = '';
      const fragment = document.createDocumentFragment();
      const cursor = new Date(startDate);
      let activeDays = 0;

      for (let w = 0; w < weeks; w += 1) {
        const col = document.createElement('div');
        col.className = 'hm-week';

        for (let d = 0; d < 7; d += 1) {
          const cell = document.createElement('span');
          const key = formatDateKey(cursor);
          const isFuture = cursor > endDate;
          const count = isFuture ? 0 : postDates[key] || 0;
          const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
          if (count > 0) activeDays += 1;

          cell.className = `hm-cell hm-lv-${level}` + (isFuture ? ' is-future' : '');
          if (!isFuture) {
            const titles = postsByDate[key] || [];
            const detail = count
              ? `${key} · ${count} 篇（${titles.join(' / ')}）`
              : `${key} · 暂无更新`;
            cell.title = detail;
            cell.dataset.detail = detail;
          }
          col.appendChild(cell);
          cursor.setDate(cursor.getDate() + 1);
        }
        fragment.appendChild(col);
      }

      heatmapEl.appendChild(fragment);

      const defaultSummary = `近一年内共在 ${activeDays} 个日子留下记录`;
      if (statusEl) statusEl.textContent = defaultSummary;

      if (!heatmapEl.dataset.bound) {
        heatmapEl.dataset.bound = 'true';
        heatmapEl.addEventListener('mouseover', (event) => {
          const cell = event.target.closest('.hm-cell[data-detail]');
          if (cell && statusEl) statusEl.textContent = cell.dataset.detail;
        });
        heatmapEl.addEventListener('mouseleave', () => {
          if (statusEl) statusEl.textContent = defaultSummary;
        });
      }
    }
  }

  /* ================= 5. Links Page One-Click Copy ================= */

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }

  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-copy]');
    if (!btn) return;
    const text = btn.getAttribute('data-copy');
    if (!text) return;

    const original = btn.dataset.originalLabel || btn.textContent;
    btn.dataset.originalLabel = original;

    copyText(text)
      .then(() => {
        btn.textContent = '已复制 ✓';
        btn.classList.add('is-copied');
        window.clearTimeout(btn._copyTimer);
        btn._copyTimer = window.setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove('is-copied');
        }, 1600);
      })
      .catch(() => {
        btn.textContent = '复制失败';
      });
  });

  /* ================= 6. Moments Filter + Sliding Ink Underline ================= */

  function syncMomentsInk(filterBar) {
    if (!filterBar) return;
    const ink = filterBar.querySelector('.moments-filter-ink');
    const activeBtn = filterBar.querySelector('.moments-filter-btn.is-active');
    if (!ink || !activeBtn) return;
    ink.style.width = `${activeBtn.offsetWidth}px`;
    ink.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    ink.classList.add('is-visible');
  }

  document.addEventListener('click', (event) => {
    const btn = event.target.closest('.moments-filter-btn[data-moment-filter]');
    if (!btn) return;
    const wrap = btn.closest('.moments-wrap');
    const filterBar = btn.closest('.moments-filter');
    if (!wrap || !filterBar) return;

    const filter = btn.getAttribute('data-moment-filter');
    filterBar.querySelectorAll('.moments-filter-btn').forEach((el) => {
      el.classList.toggle('is-active', el === btn);
    });
    syncMomentsInk(filterBar);

    wrap.querySelectorAll('.moment-entry').forEach((entry) => {
      const entryTag = entry.getAttribute('data-moment-tag') || '';
      const visible = filter === 'all' || entryTag === filter;
      entry.hidden = !visible;
    });
  });

  window.addEventListener('resize', () => {
    syncMomentsInk(document.querySelector('.moments-filter'));
  });

  function initPageEnhancements() {
    updateReadingProgress();
    hydrateAboutPage();
    syncMomentsInk(document.querySelector('.moments-filter'));
    closeSearch();
    closeLightbox();
  }

  document.addEventListener('DOMContentLoaded', initPageEnhancements);
  document.addEventListener('pjax:success', initPageEnhancements);
  if (document.readyState !== 'loading') initPageEnhancements();
})();
