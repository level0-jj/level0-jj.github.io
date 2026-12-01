(() => {
  let activeCleanup = null;
  let lastStageWidth = 0;

  function hash(text) {
    let value = 0;
    for (let index = 0; index < text.length; index += 1) {
      value = (value * 31 + text.charCodeAt(index)) >>> 0;
    }
    return value;
  }

  function boxesOverlap(a, b) {
    return (
      Math.abs(a.cx - b.cx) < (a.w + b.w) * 0.5 &&
      Math.abs(a.cy - b.cy) < (a.h + b.h) * 0.5
    );
  }

  function collectTags() {
    const items = Array.from(document.querySelectorAll('.tag-list .tag-list-item'));
    const tags = [];
    const seen = new Set();

    items.forEach((item) => {
      const name = (
        item.dataset.tagName ||
        item.querySelector('.tag-list-name')?.textContent ||
        ''
      ).trim();
      if (!name || seen.has(name)) return;
      seen.add(name);

      const count =
        Number(
          item.dataset.tagCount ||
            item.querySelector('.tag-list-count')?.textContent,
        ) || 1;
      const tone =
        item.dataset.tone !== undefined
          ? Number(item.dataset.tone)
          : hash(name) % 8;
      const customColor = item.style.getPropertyValue('--tag-color').trim();

      tags.push({
        name,
        count,
        href: item.getAttribute('href') || '#',
        tone,
        customColor,
        pill: item,
      });
    });

    return tags;
  }

  function computeMetrics(tags, stageWidth) {
    const isCompact = stageWidth < 520;
    const minFont = isCompact ? 14 : 16;
    const maxFont = isCompact ? 34 : 46;
    const counts = tags.map((tag) => tag.count);
    const minCount = Math.min(...counts);
    const maxCount = Math.max(...counts);
    const uniqueCounts = Array.from(new Set(counts)).sort((a, b) => a - b);
    const rotations = [0, 0, 0, -6, 6, 0, -4, 4, 0, -7, 7];

    return tags.map((tag) => {
      let fontSize;
      let norm;

      if (maxCount === minCount) {
        norm = 0.5;
        const spread = (hash(`${tag.name}:s`) % 100) / 100;
        fontSize = minFont + (maxFont - minFont) * (0.28 + spread * 0.48);
      } else {
        norm = Math.pow((tag.count - minCount) / (maxCount - minCount), 0.72);
        const base = minFont + (maxFont - minFont) * norm;

        // Keep strict visual hierarchy across distinct counts while giving equal-count tags gentle variety.
        const tierIndex = uniqueCounts.indexOf(tag.count);
        const nextCount = uniqueCounts[tierIndex + 1];
        const prevCount = uniqueCounts[tierIndex - 1];
        const nextBase =
          nextCount !== undefined
            ? minFont +
              (maxFont - minFont) *
                Math.pow((nextCount - minCount) / (maxCount - minCount), 0.72)
            : maxFont + 4;
        const prevBase =
          prevCount !== undefined
            ? minFont +
              (maxFont - minFont) *
                Math.pow((prevCount - minCount) / (maxCount - minCount), 0.72)
            : minFont - 2;

        const maxUp = Math.min(2.6, Math.max(0, (nextBase - base) * 0.28));
        const maxDown = Math.min(2.2, Math.max(0, (base - prevBase) * 0.25));
        const jitterRatio = (hash(`${tag.name}:j`) % 100) / 100;
        const jitter =
          tag.count === maxCount
            ? 0
            : -maxDown + jitterRatio * (maxUp + maxDown);
        fontSize = base + jitter;
      }

      const fontWeight = norm >= 0.7 ? 700 : norm >= 0.3 ? 600 : 500;
      const rotate =
        norm >= 0.65
          ? 0
          : rotations[hash(`${tag.name}:r`) % rotations.length];
      const tier = norm >= 0.7 ? 'major' : norm >= 0.3 ? 'mid' : 'minor';

      return {
        ...tag,
        norm,
        tier,
        fontSize: Math.round(fontSize * 10) / 10,
        fontWeight,
        rotate,
      };
    });
  }

  function layoutWordCloud() {
    const container = document.querySelector('.wordcloud');
    const stage = container?.querySelector('.wordcloud-stage');
    if (!container || !stage) return;

    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }

    const rawTags = collectTags();
    if (!rawTags.length) return;

    const stageWidth = Math.max(260, stage.clientWidth || container.clientWidth - 32);
    lastStageWidth = stageWidth;
    const isCompact = stageWidth < 520;
    const configuredHeight = Number(container.dataset.wordcloudHeight) || 350;
    const targetHeight = Math.max(isCompact ? 240 : 280, Math.min(420, configuredHeight));

    const styledTags = computeMetrics(rawTags, stageWidth).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.fontSize !== a.fontSize) return b.fontSize - a.fontSize;
      return hash(a.name) - hash(b.name);
    });

    stage.textContent = '';
    stage.classList.remove('is-ready', 'has-active');

    const fragment = document.createDocumentFragment();
    const nodes = styledTags.map((tag, index) => {
      const link = document.createElement('a');
      link.className = `wordcloud-item wordcloud-tier-${tag.tier} tag-tone-${tag.tone}`;
      link.href = tag.href;
      link.dataset.tagName = tag.name;
      link.dataset.tagCount = String(tag.count);
      link.setAttribute('aria-label', `${tag.name}（${tag.count} 篇文章）`);
      link.style.fontSize = `${tag.fontSize}px`;
      link.style.fontWeight = String(tag.fontWeight);
      link.style.setProperty('--wc-rot', `${tag.rotate}deg`);
      link.style.setProperty('--wc-enter-delay', `${Math.min(index * 28, 420)}ms`);
      link.style.setProperty('--wc-float-delay', `${-((hash(tag.name) % 40) / 10).toFixed(1)}s`);
      link.style.setProperty('--wc-float-duration', `${(5.2 + (hash(`${tag.name}:f`) % 24) / 10).toFixed(1)}s`);
      if (tag.customColor) {
        link.style.setProperty('--tag-color', tag.customColor);
      }

      const wordSpan = document.createElement('span');
      wordSpan.className = 'wordcloud-word';
      wordSpan.textContent = tag.name;
      link.appendChild(wordSpan);

      fragment.appendChild(link);
      return { tag, link };
    });

    stage.appendChild(fragment);

    // Measure natural box dimensions in a single pass.
    const padX = isCompact ? 12 : 16;
    const padY = isCompact ? 7 : 10;
    const measured = nodes.map(({ tag, link }) => {
      const w = link.offsetWidth;
      const h = link.offsetHeight;
      const rad = (Math.abs(tag.rotate) * Math.PI) / 180;
      const rotW = w * Math.cos(rad) + h * Math.sin(rad);
      const rotH = w * Math.sin(rad) + h * Math.cos(rad);
      return {
        tag,
        link,
        w: rotW + padX,
        h: rotH + padY,
      };
    });

    // Elliptical Archimedean spiral placement with collision-free AABB checks.
    const aspectX = Math.max(1.35, Math.min(2.15, stageWidth / targetHeight));
    const placed = [];

    measured.forEach((item, index) => {
      const startAngle =
        (((index * 137.508 + (hash(item.tag.name) % 37)) % 360) * Math.PI) / 180;
      let cx = 0;
      let cy = 0;

      if (index > 0) {
        let found = false;
        const maxSteps = 2200;
        for (let step = 1; step <= maxSteps; step += 1) {
          const radius = step * 1.45;
          const angle = startAngle + step * 0.24;
          const candidate = {
            cx: Math.cos(angle) * radius * aspectX,
            cy: Math.sin(angle) * radius,
            w: item.w,
            h: item.h,
          };

          let collides = false;
          for (let j = 0; j < placed.length; j += 1) {
            if (boxesOverlap(candidate, placed[j])) {
              collides = true;
              break;
            }
          }

          if (!collides) {
            cx = candidate.cx;
            cy = candidate.cy;
            found = true;
            break;
          }
        }

        if (!found) {
          const fallbackRadius = 180 + index * 14;
          cx = Math.cos(startAngle) * fallbackRadius * aspectX;
          cy = Math.sin(startAngle) * fallbackRadius;
        }
      }

      placed.push({
        ...item,
        cx,
        cy,
      });
    });

    // Compute exact bounding box to auto-center and auto-fit cleanly inside the stage.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    placed.forEach((box) => {
      minX = Math.min(minX, box.cx - box.w * 0.5);
      maxX = Math.max(maxX, box.cx + box.w * 0.5);
      minY = Math.min(minY, box.cy - box.h * 0.5);
      maxY = Math.max(maxY, box.cy + box.h * 0.5);
    });

    const cloudW = Math.max(1, maxX - minX);
    const cloudH = Math.max(1, maxY - minY);
    const padOuterX = isCompact ? 16 : 28;
    const padOuterY = isCompact ? 26 : 34;

    const idealHeight = Math.max(
      isCompact ? 225 : 260,
      Math.min(targetHeight, Math.ceil(cloudH + padOuterY * 2)),
    );
    stage.style.height = `${idealHeight}px`;

    const availW = Math.max(160, stageWidth - padOuterX * 2);
    const availH = Math.max(140, idealHeight - padOuterY * 2);
    const fitScale = Math.min(1, availW / cloudW, availH / cloudH);

    const cloudCenterX = (minX + maxX) * 0.5;
    const cloudCenterY = (minY + maxY) * 0.5;
    const stageCenterX = stageWidth * 0.5;
    const stageCenterY = idealHeight * 0.5;

    const itemByName = new Map();
    const pillByName = new Map();

    placed.forEach((box) => {
      const finalX = stageCenterX + (box.cx - cloudCenterX) * fitScale;
      const finalY = stageCenterY + (box.cy - cloudCenterY) * fitScale;
      box.link.style.setProperty('--wc-x', `${finalX.toFixed(1)}px`);
      box.link.style.setProperty('--wc-y', `${finalY.toFixed(1)}px`);
      box.link.style.setProperty('--wc-scale', fitScale.toFixed(3));
      itemByName.set(box.tag.name, box);
      pillByName.set(box.tag.name, box.tag.pill);
    });

    // Interactive spotlight, floating glass tooltip, and bidirectional tag-list sync.
    const tooltip = container.querySelector('.wordcloud-tooltip');
    const controller = new AbortController();
    const { signal } = controller;

    function buildTooltip(name, count, colorValue) {
      if (!tooltip) return;
      tooltip.textContent = '';

      const dot = document.createElement('span');
      dot.className = 'wordcloud-tooltip-dot';
      if (colorValue) dot.style.background = colorValue;

      const label = document.createElement('span');
      label.className = 'wordcloud-tooltip-name';
      label.textContent = name;

      const sep = document.createElement('span');
      sep.className = 'wordcloud-tooltip-sep';
      sep.textContent = '·';

      const countSpan = document.createElement('span');
      countSpan.className = 'wordcloud-tooltip-count';
      countSpan.textContent = `${count} 篇文章`;

      tooltip.append(dot, label, sep, countSpan);
    }

    function positionTooltip(link) {
      if (!tooltip) return;
      const containerRect = container.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      const centerX = linkRect.left - containerRect.left + linkRect.width * 0.5;
      const topY = linkRect.top - containerRect.top;
      const placeBelow = topY < 54;
      const y = placeBelow
        ? linkRect.bottom - containerRect.top + 10
        : topY - 10;

      const tipWidth = tooltip.offsetWidth || 120;
      const clampedX = Math.max(
        tipWidth * 0.5 + 12,
        Math.min(containerRect.width - tipWidth * 0.5 - 12, centerX),
      );

      tooltip.style.left = `${clampedX.toFixed(1)}px`;
      tooltip.style.top = `${y.toFixed(1)}px`;
      tooltip.classList.toggle('is-below', placeBelow);
    }

    let currentActive = null;

    function setActive(name, showTip = true) {
      if (currentActive === name) return;

      if (currentActive) {
        itemByName.get(currentActive)?.link.classList.remove('is-active');
        pillByName.get(currentActive)?.classList.remove('is-cloud-active');
      }

      currentActive = name;

      if (!name) {
        stage.classList.remove('has-active');
        if (tooltip) {
          tooltip.classList.remove('is-visible');
          tooltip.setAttribute('aria-hidden', 'true');
        }
        return;
      }

      const entry = itemByName.get(name);
      const pill = pillByName.get(name);
      if (!entry) return;

      stage.classList.add('has-active');
      entry.link.classList.add('is-active');
      pill?.classList.add('is-cloud-active');

      if (tooltip && showTip) {
        const computedColor = window.getComputedStyle(entry.link).color;
        buildTooltip(entry.tag.name, entry.tag.count, computedColor);
        tooltip.classList.add('is-visible');
        tooltip.setAttribute('aria-hidden', 'false');
        positionTooltip(entry.link);
      }
    }

    placed.forEach(({ tag, link }) => {
      link.addEventListener('mouseenter', () => setActive(tag.name, true), { signal });
      link.addEventListener('focus', () => setActive(tag.name, true), { signal });
      link.addEventListener('mouseleave', () => setActive(null), { signal });
      link.addEventListener('blur', () => setActive(null), { signal });
    });

    rawTags.forEach((tag) => {
      tag.pill.addEventListener('mouseenter', () => setActive(tag.name, true), { signal });
      tag.pill.addEventListener('focus', () => setActive(tag.name, true), { signal });
      tag.pill.addEventListener('mouseleave', () => setActive(null), { signal });
      tag.pill.addEventListener('blur', () => setActive(null), { signal });
    });

    activeCleanup = () => {
      setActive(null);
      controller.abort();
    };

    window.requestAnimationFrame(() => {
      stage.classList.add('is-ready');
    });
  }

  function renderFriendshipQuote() {
    const links = document.getElementById('links');
    if (!links) return;

    let quote = document.querySelector('.friendship-quote');
    if (!quote) {
      quote = document.createElement('div');
      quote.className = 'friendship-quote';
      quote.setAttribute('role', 'note');
      quote.setAttribute('aria-label', '友情名言');

      const textElement = document.createElement('p');
      textElement.className = 'friendship-quote-text';
      const authorElement = document.createElement('cite');
      authorElement.className = 'friendship-quote-author';
      quote.append(textElement, authorElement);
      links.insertAdjacentElement('afterend', quote);
    }

    const quotes = [
      ['真正的朋友，是一个灵魂孕育在两个躯体里。', '亚里士多德'],
      ['人生得一知己足矣，斯世当以同怀视之。', '鲁迅'],
      ['海内存知己，天涯若比邻。', '王勃'],
      ['同是天涯沦落人，相逢何必曾相识。', '白居易'],
      ['友谊是人生的调味品，也是人生的止痛药。', '爱默生'],
      ['最好的镜子是老朋友。', '乔治·赫伯特'],
    ];
    const [text, author] = quotes[Math.floor(Math.random() * quotes.length)];
    quote.querySelector('.friendship-quote-text').textContent = text;
    quote.querySelector('.friendship-quote-author').textContent = `—— ${author}`;
    window.requestAnimationFrame(() => quote.classList.add('is-visible'));
  }

  function scheduleRender() {
    renderFriendshipQuote();
    const stage = document.querySelector('.wordcloud .wordcloud-stage');
    if (!stage) return;

    layoutWordCloud();

    if (
      document.fonts &&
      document.fonts.status !== 'loaded' &&
      typeof document.fonts.ready?.then === 'function'
    ) {
      document.fonts.ready.then(() => {
        if (document.body.contains(stage)) {
          layoutWordCloud();
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', scheduleRender);
  document.addEventListener('pjax:success', scheduleRender);

  if (document.readyState !== 'loading') scheduleRender();

  let resizeTimer;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const stage = document.querySelector('.wordcloud .wordcloud-stage');
      if (!stage) return;
      const nextWidth = stage.clientWidth;
      if (Math.abs(nextWidth - lastStageWidth) >= 12) {
        layoutWordCloud();
      }
    }, 160);
  });
})();
