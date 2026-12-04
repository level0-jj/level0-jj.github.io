(() => {
  let activeCleanup = null;
  let lastStageWidth = 0;
  let statsPromise = null;

  function hash(text) {
    let value = 0;
    for (let index = 0; index < text.length; index += 1) {
      value = (value * 31 + text.charCodeAt(index)) >>> 0;
    }
    return value;
  }

  function loadTagRelations() {
    if (!statsPromise) {
      statsPromise = fetch('/blog-stats.json')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => (data && data.tagRelations ? data.tagRelations : {}))
        .catch(() => ({}));
    }
    return statsPromise;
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

    items.forEach((item, index) => {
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
        item.dataset.tone !== undefined ? Number(item.dataset.tone) : index % 8;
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
    const minFont = isCompact ? 13.5 : 15;
    const maxFont = isCompact ? 30 : 40;
    const counts = tags.map((tag) => tag.count);
    const minCount = Math.min(...counts);
    const maxCount = Math.max(...counts);
    const uniqueCounts = Array.from(new Set(counts)).sort((a, b) => a - b);
    const tilts = [0, 0, 0, -4, 4, 0, -3, 3, 0, -5, 5];

    return tags.map((tag) => {
      let fontSize;
      let norm;

      if (maxCount === minCount) {
        norm = 0.5;
        fontSize = minFont + (maxFont - minFont) * (0.3 + ((hash(`${tag.name}:s`) % 100) / 100) * 0.42);
      } else {
        norm = Math.pow((tag.count - minCount) / (maxCount - minCount), 0.72);
        const base = minFont + (maxFont - minFont) * norm;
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
        const maxUp = Math.min(2.2, Math.max(0, (nextBase - base) * 0.25));
        const maxDown = Math.min(1.8, Math.max(0, (base - prevBase) * 0.22));
        const jitterRatio = (hash(`${tag.name}:j`) % 100) / 100;
        const jitter =
          tag.count === maxCount ? 0 : -maxDown + jitterRatio * (maxUp + maxDown);
        fontSize = base + jitter;
      }

      const fontWeight = norm >= 0.7 ? 700 : norm >= 0.3 ? 600 : 500;
      const baseRot = norm >= 0.65 ? 0 : tilts[hash(`${tag.name}:r`) % tilts.length];
      const tier = norm >= 0.7 ? 'major' : norm >= 0.3 ? 'mid' : 'minor';
      const mass = 1 + norm * 1.4;

      return {
        ...tag,
        norm,
        tier,
        mass,
        fontSize: Math.round(fontSize * 10) / 10,
        fontWeight,
        baseRot,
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

    const rawWidth =
      stage.getBoundingClientRect().width ||
      container.getBoundingClientRect().width - 24 ||
      stage.clientWidth;
    const stageWidth = Math.max(280, Math.floor(rawWidth));
    lastStageWidth = stageWidth;
    const isCompact = stageWidth < 520;
    const configuredHeight = Number(container.dataset.wordcloudHeight) || 380;
    const targetHeight = Math.max(isCompact ? 300 : 380, configuredHeight);
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const styledTags = computeMetrics(rawTags, stageWidth).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.fontSize !== a.fontSize) return b.fontSize - a.fontSize;
      return hash(a.name) - hash(b.name);
    });

    // Preserve canvas element while rebuilding interactive nodes.
    let canvas = stage.querySelector('.wordcloud-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'wordcloud-canvas';
      canvas.setAttribute('aria-hidden', 'true');
    }

    stage.querySelectorAll('.wordcloud-item').forEach((el) => el.remove());
    if (!canvas.parentNode) stage.appendChild(canvas);
    stage.classList.remove('is-ready', 'has-active');

    const fragment = document.createDocumentFragment();
    const domEntries = styledTags.map((tag, index) => {
      const link = document.createElement('a');
      link.className = `wordcloud-item wordcloud-tier-${tag.tier} tag-tone-${tag.tone}`;
      link.href = tag.href;
      link.dataset.tagName = tag.name;
      link.dataset.tagCount = String(tag.count);
      link.setAttribute('aria-label', `${tag.name}（${tag.count} 篇文章）`);
      link.style.fontSize = `${tag.fontSize}px`;
      link.style.fontWeight = String(tag.fontWeight);
      link.style.setProperty('--wc-enter-delay', `${Math.min(index * 24, 340)}ms`);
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

    // Measure exact rendered size in a single layout pass.
    const padX = isCompact ? 16 : 22;
    const padY = isCompact ? 10 : 14;
    const measured = domEntries.map(({ tag, link }) => {
      const rawW = link.offsetWidth;
      const rawH = link.offsetHeight;
      return {
        tag,
        link,
        rawW,
        rawH,
        w: rawW + padX,
        h: rawH + padY,
      };
    });

    // Compute balanced equilibrium home positions using an elliptical spiral.
    const aspectX = Math.max(1.38, Math.min(2.1, stageWidth / targetHeight));
    const placed = [];

    measured.forEach((item, index) => {
      const startAngle =
        (((index * 137.508 + (hash(item.tag.name) % 37)) % 360) * Math.PI) / 180;
      let cx = 0;
      let cy = 0;

      if (index > 0) {
        let found = false;
        for (let step = 1; step <= 2200; step += 1) {
          const radius = step * 1.6;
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

      placed.push({ ...item, cx, cy });
    });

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
    const padOuterX = isCompact ? 18 : 36;
    const padOuterY = isCompact ? 32 : 44;

    const stageHeight = Math.max(
      targetHeight,
      Math.ceil(cloudH + padOuterY * 2),
    );
    stage.style.height = `${stageHeight}px`;

    const availW = Math.max(180, stageWidth - padOuterX * 2);
    const availH = Math.max(180, stageHeight - padOuterY * 2);
    const fitScale = Math.min(1, availW / cloudW, availH / cloudH);

    const cloudCenterX = (minX + maxX) * 0.5;
    const cloudCenterY = (minY + maxY) * 0.5;
    const stageCenterX = stageWidth * 0.5;
    const stageCenterY = stageHeight * 0.5;

    // Configure crisp DPR canvas for ambient mist motes & co-occurrence threads.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stageWidth * dpr);
    canvas.height = Math.round(stageHeight * dpr);
    canvas.style.width = `${stageWidth}px`;
    canvas.style.height = `${stageHeight}px`;
    const ctx = canvas.getContext('2d');

    const motesCount = isCompact ? 10 : 16;
    const motes = Array.from({ length: motesCount }, (_, i) => {
      const seed = hash(`mote:${i}:${stageWidth}`);
      return {
        x: ((seed % 997) / 997) * stageWidth,
        y: (((seed >> 4) % 991) / 991) * stageHeight,
        vx: (((seed % 29) / 29) - 0.5) * 0.16,
        vy: ((((seed >> 3) % 31) / 31) - 0.5) * 0.12 - 0.03,
        r: 1.1 + (seed % 15) * 0.11,
        alpha: 0.14 + (seed % 12) * 0.012,
      };
    });

    const nodeByName = new Map();
    const pillByName = new Map();
    const nodes = placed.map((box, index) => {
      const homeX = stageCenterX + (box.cx - cloudCenterX) * fitScale;
      const homeY = stageCenterY + (box.cy - cloudCenterY) * fitScale;
      const seed = hash(`phys:${box.tag.name}`);
      const node = {
        tag: box.tag,
        link: box.link,
        homeX,
        homeY,
        x: homeX,
        y: homeY,
        vx: 0,
        vy: 0,
        rx: (box.rawW * fitScale) * 0.5 + (isCompact ? 7 : 10),
        ry: (box.rawH * fitScale) * 0.5 + (isCompact ? 5 : 7),
        mass: box.tag.mass,
        baseScale: fitScale,
        scale: fitScale,
        vScale: 0,
        baseRot: box.tag.baseRot,
        rot: box.tag.baseRot,
        vRot: 0,
        phaseX: (seed % 628) / 100,
        phaseY: ((seed >> 3) % 628) / 100,
        freq: 0.42 + ((index * 17) % 10) * 0.035,
        ampX: isCompact ? 3.2 : 5.5,
        ampY: isCompact ? 3.8 : 6.2,
      };
      nodeByName.set(box.tag.name, node);
      pillByName.set(box.tag.name, box.tag.pill);
      return node;
    });

    let relations = {};
    loadTagRelations().then((data) => {
      relations = data || {};
    });

    const tooltip = container.querySelector('.wordcloud-tooltip');
    const controller = new AbortController();
    const { signal } = controller;

    let activeName = null;
    let activeRelatedSet = new Set();
    let threadAlpha = 0;
    const pointer = { x: 0, y: 0, inside: false };

    let dragNode = null;
    let dragPointerId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let dragMoved = false;
    let suppressClickName = null;

    function applyNodeTransform(node) {
      node.link.style.transform =
        `translate3d(${node.x.toFixed(1)}px, ${node.y.toFixed(1)}px, 0) ` +
        `translate(-50%, -50%) scale(${node.scale.toFixed(3)}) rotate(${node.rot.toFixed(2)}deg)`;
    }

    function buildTooltip(node) {
      if (!tooltip) return;
      const computedColor = window.getComputedStyle(node.link).color;
      tooltip.textContent = '';

      const dot = document.createElement('span');
      dot.className = 'wordcloud-tooltip-dot';
      if (computedColor) dot.style.background = computedColor;

      const nameSpan = document.createElement('span');
      nameSpan.className = 'wordcloud-tooltip-name';
      nameSpan.textContent = node.tag.name;

      const sep = document.createElement('span');
      sep.className = 'wordcloud-tooltip-sep';
      sep.textContent = '·';

      const countSpan = document.createElement('span');
      countSpan.className = 'wordcloud-tooltip-count';
      countSpan.textContent = `${node.tag.count} 篇`;

      tooltip.append(dot, nameSpan, sep, countSpan);
    }

    function positionTooltip(node) {
      if (!tooltip || !tooltip.classList.contains('is-visible')) return;
      const placeBelow = node.y < 52;
      const tipW = tooltip.offsetWidth || 96;
      const clampedX = Math.max(
        tipW * 0.5 + 14,
        Math.min(stageWidth - tipW * 0.5 - 14, node.x),
      );
      const y = placeBelow
        ? node.y + node.ry * (node.scale / node.baseScale) + 12
        : node.y - node.ry * (node.scale / node.baseScale) - 10;

      tooltip.style.left = `${clampedX.toFixed(1)}px`;
      tooltip.style.top = `${y.toFixed(1)}px`;
      tooltip.classList.toggle('is-below', placeBelow);
    }

    function setActive(name) {
      if (activeName === name) return;

      if (activeName) {
        nodeByName.get(activeName)?.link.classList.remove('is-active');
        pillByName.get(activeName)?.classList.remove('is-cloud-active');
        activeRelatedSet.forEach((rel) => {
          nodeByName.get(rel)?.link.classList.remove('is-related');
        });
      }

      activeName = name;
      activeRelatedSet = new Set();

      if (!name) {
        stage.classList.remove('has-active');
        if (tooltip) {
          tooltip.classList.remove('is-visible');
          tooltip.setAttribute('aria-hidden', 'true');
        }
        return;
      }

      const node = nodeByName.get(name);
      if (!node) return;

      const rels = relations[name] || [];
      rels.forEach((rel) => {
        if (nodeByName.has(rel)) {
          activeRelatedSet.add(rel);
          nodeByName.get(rel).link.classList.add('is-related');
        }
      });

      stage.classList.add('has-active');
      node.link.classList.add('is-active');
      pillByName.get(name)?.classList.add('is-cloud-active');

      if (tooltip) {
        buildTooltip(node);
        tooltip.classList.add('is-visible');
        tooltip.setAttribute('aria-hidden', 'false');
        positionTooltip(node);
      }

      if (reducedMotion) {
        drawCanvas(1);
      }
    }

    // Pointer tracking for subtle magnetic ripple field.
    stage.addEventListener(
      'pointermove',
      (event) => {
        const rect = stage.getBoundingClientRect();
        pointer.x = event.clientX - rect.left;
        pointer.y = event.clientY - rect.top;
        pointer.inside = true;

        if (dragNode && event.pointerId === dragPointerId) {
          const dist = Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY);
          if (dist > 6) {
            dragMoved = true;
            stage.classList.add('is-dragging');
          }
          if (dragMoved) {
            const targetX = Math.max(dragNode.rx + 6, Math.min(stageWidth - dragNode.rx - 6, pointer.x + dragOffsetX));
            const targetY = Math.max(dragNode.ry + 6, Math.min(stageHeight - dragNode.ry - 6, pointer.y + dragOffsetY));
            dragNode.vx = (targetX - dragNode.x) * 0.45;
            dragNode.vy = (targetY - dragNode.y) * 0.45;
            dragNode.x = targetX;
            dragNode.y = targetY;
          }
        }
      },
      { signal },
    );

    stage.addEventListener(
      'pointerleave',
      () => {
        pointer.inside = false;
        if (!dragNode) setActive(null);
      },
      { signal },
    );

    function endDrag(event) {
      if (!dragNode || (event && event.pointerId !== dragPointerId)) return;
      if (dragMoved) {
        suppressClickName = dragNode.tag.name;
        window.setTimeout(() => {
          suppressClickName = null;
        }, 120);
      }
      dragNode.link.classList.remove('is-dragging-node');
      stage.classList.remove('is-dragging');
      dragNode = null;
      dragPointerId = null;
      dragMoved = false;
    }

    window.addEventListener('pointerup', endDrag, { signal });
    window.addEventListener('pointercancel', endDrag, { signal });

    nodes.forEach((node) => {
      const { link, tag } = node;
      link.addEventListener(
        'pointerenter',
        () => {
          if (!dragNode) setActive(tag.name);
        },
        { signal },
      );
      link.addEventListener('focus', () => setActive(tag.name), { signal });
      link.addEventListener(
        'pointerleave',
        () => {
          if (!dragNode && activeName === tag.name) setActive(null);
        },
        { signal },
      );
      link.addEventListener(
        'blur',
        () => {
          if (activeName === tag.name) setActive(null);
        },
        { signal },
      );

      if (!reducedMotion) {
        link.addEventListener(
          'pointerdown',
          (event) => {
            if (event.button !== 0 || event.pointerType === 'touch') return;
            const rect = stage.getBoundingClientRect();
            const px = event.clientX - rect.left;
            const py = event.clientY - rect.top;
            dragNode = node;
            dragPointerId = event.pointerId;
            dragStartX = event.clientX;
            dragStartY = event.clientY;
            dragOffsetX = node.x - px;
            dragOffsetY = node.y - py;
            dragMoved = false;
            link.classList.add('is-dragging-node');
            setActive(tag.name);
          },
          { signal },
        );

        link.addEventListener(
          'click',
          (event) => {
            if (suppressClickName === tag.name) {
              event.preventDefault();
              event.stopPropagation();
            }
          },
          { signal },
        );
      }

      applyNodeTransform(node);
    });

    rawTags.forEach((tag) => {
      tag.pill.addEventListener('mouseenter', () => setActive(tag.name), { signal });
      tag.pill.addEventListener('focus', () => setActive(tag.name), { signal });
      tag.pill.addEventListener('mouseleave', () => setActive(null), { signal });
      tag.pill.addEventListener('blur', () => setActive(null), { signal });
    });

    function drawCanvas(forceThreadAlpha) {
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, stageWidth, stageHeight);

      const isDark = document.documentElement.classList.contains('dark');
      const moteBase = isDark ? '196, 210, 245' : '92, 114, 168';

      // Delicate drifting mist motes.
      for (let i = 0; i < motes.length; i += 1) {
        const mote = motes[i];
        if (!reducedMotion) {
          mote.x += mote.vx;
          mote.y += mote.vy;
          if (mote.x < -6) mote.x = stageWidth + 6;
          if (mote.x > stageWidth + 6) mote.x = -6;
          if (mote.y < -6) mote.y = stageHeight + 6;
          if (mote.y > stageHeight + 6) mote.y = -6;
        }
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${moteBase}, ${mote.alpha})`;
        ctx.fill();
      }

      // Gossamer co-occurrence threads (visible gently on hover).
      const targetAlpha = activeName && activeRelatedSet.size > 0 ? 1 : 0;
      threadAlpha =
        forceThreadAlpha !== undefined
          ? targetAlpha * forceThreadAlpha
          : threadAlpha + (targetAlpha - threadAlpha) * 0.14;

      if (threadAlpha > 0.02 && activeName) {
        const origin = nodeByName.get(activeName);
        if (origin) {
          const lineRgb = isDark ? '186, 204, 255' : '98, 120, 176';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 4]);

          activeRelatedSet.forEach((relName) => {
            const target = nodeByName.get(relName);
            if (!target) return;
            const mx = (origin.x + target.x) * 0.5;
            const my = (origin.y + target.y) * 0.5 - 12;

            ctx.beginPath();
            ctx.moveTo(origin.x, origin.y);
            ctx.quadraticCurveTo(mx, my, target.x, target.y);
            ctx.strokeStyle = `rgba(${lineRgb}, ${(0.34 * threadAlpha).toFixed(3)})`;
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(target.x, target.y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${lineRgb}, ${(0.45 * threadAlpha).toFixed(3)})`;
            ctx.fill();
            ctx.setLineDash([3, 4]);
          });

          ctx.setLineDash([]);
        }
      }

      ctx.restore();
    }

    let rafId = null;
    let isVisible = true;
    let prevTime = performance.now();

    function step(now) {
      rafId = null;
      if (!isVisible) return;

      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const t = now * 0.001;
      const scaleDt = dt * 60;

      // Update soft-body physics forces.
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        const isActive = activeName === n.tag.name;
        const isRelated = activeRelatedSet.has(n.tag.name);

        // Spring scale & rotation.
        const targetScale = isActive
          ? n.baseScale * 1.18
          : isRelated
            ? n.baseScale * 1.05
            : n.baseScale;
        const targetRot = isActive || dragNode === n ? 0 : n.baseRot;

        n.vScale = (n.vScale + (targetScale - n.scale) * 0.16 * scaleDt) * 0.72;
        n.scale += n.vScale;
        n.vRot = (n.vRot + (targetRot - n.rot) * 0.14 * scaleDt) * 0.74;
        n.rot += n.vRot;

        if (dragNode === n) continue;

        const breezeX = Math.sin(t * n.freq + n.phaseX) * n.ampX;
        const breezeY = Math.cos(t * n.freq * 0.85 + n.phaseY) * n.ampY;
        const anchorX = n.homeX + breezeX;
        const anchorY = n.homeY + breezeY;

        if (isActive) {
          // Gently settle active tag under pointer so it is steady to read & click.
          n.vx *= 0.76;
          n.vy *= 0.76;
        } else {
          n.vx += (anchorX - n.x) * 0.015 * scaleDt;
          n.vy += (anchorY - n.y) * 0.015 * scaleDt;

          // Subtle cursor ripple field pushes nearby neighboring tags smoothly aside.
          if (pointer.inside && !dragNode) {
            const dx = n.x - pointer.x;
            const dy = n.y - pointer.y;
            const dist = Math.hypot(dx, dy);
            const fieldRadius = isCompact ? 96 : 132;
            if (dist > 1 && dist < fieldRadius) {
              const falloff = 1 - dist / fieldRadius;
              const push = falloff * falloff * (isCompact ? 0.55 : 0.9) * scaleDt / n.mass;
              n.vx += (dx / dist) * push;
              n.vy += (dy / dist) * push;
            }
          }
        }
      }

      // Pairwise soft-body capsule separation (guarantees zero overlap).
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const sumRx = a.rx * (a.scale / a.baseScale) + b.rx * (b.scale / b.baseScale);
          const sumRy = a.ry * (a.scale / a.baseScale) + b.ry * (b.scale / b.baseScale);

          const nx = dx / sumRx;
          const ny = dy / sumRy;
          const normDistSq = nx * nx + ny * ny;

          if (normDistSq < 1) {
            const normDist = Math.sqrt(normDistSq) || 0.001;
            const overlap = (1 - normDist) * 0.42 * scaleDt;
            const fx = (nx / normDist) * sumRx * overlap * 0.16;
            const fy = (ny / normDist) * sumRy * overlap * 0.16;
            const invTotal = 1 / (a.mass + b.mass);

            if (dragNode !== a && activeName !== a.tag.name) {
              a.vx -= fx * b.mass * invTotal;
              a.vy -= fy * b.mass * invTotal;
            }
            if (dragNode !== b && activeName !== b.tag.name) {
              b.vx += fx * a.mass * invTotal;
              b.vy += fy * a.mass * invTotal;
            }
          }
        }
      }

      // Integrate positions with viscous damping and soft wall containment.
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        if (dragNode !== n) {
          n.vx *= 0.88;
          n.vy *= 0.88;
          n.x += n.vx;
          n.y += n.vy;
        }

        const minBx = n.rx + 8;
        const maxBx = stageWidth - n.rx - 8;
        const minBy = n.ry + 8;
        const maxBy = stageHeight - n.ry - 8;

        if (n.x < minBx) {
          n.x = minBx;
          n.vx = Math.abs(n.vx) * 0.4;
        } else if (n.x > maxBx) {
          n.x = maxBx;
          n.vx = -Math.abs(n.vx) * 0.4;
        }
        if (n.y < minBy) {
          n.y = minBy;
          n.vy = Math.abs(n.vy) * 0.4;
        } else if (n.y > maxBy) {
          n.y = maxBy;
          n.vy = -Math.abs(n.vy) * 0.4;
        }

        applyNodeTransform(n);
      }

      if (activeName) {
        const activeNode = nodeByName.get(activeName);
        if (activeNode) positionTooltip(activeNode);
      }

      drawCanvas();
      rafId = window.requestAnimationFrame(step);
    }

    let observer = null;
    if (!reducedMotion) {
      if ('IntersectionObserver' in window) {
        observer = new IntersectionObserver(
          (entries) => {
            isVisible = Boolean(entries[0]?.isIntersecting);
            if (isVisible && !rafId) {
              prevTime = performance.now();
              rafId = window.requestAnimationFrame(step);
            } else if (!isVisible && rafId) {
              window.cancelAnimationFrame(rafId);
              rafId = null;
            }
          },
          { threshold: 0.05 },
        );
        observer.observe(stage);
      }
      prevTime = performance.now();
      rafId = window.requestAnimationFrame(step);
    } else {
      drawCanvas(0);
    }

    let resizeObserver = null;
    if ('ResizeObserver' in window) {
      let roTimer = null;
      resizeObserver = new ResizeObserver((entries) => {
        const nextW = Math.floor(entries[0]?.contentRect?.width || 0);
        if (nextW > 0 && Math.abs(nextW - lastStageWidth) >= 12) {
          window.clearTimeout(roTimer);
          roTimer = window.setTimeout(() => {
            if (document.body.contains(stage)) layoutWordCloud();
          }, 100);
        }
      });
      resizeObserver.observe(stage);
    }

    activeCleanup = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      resizeObserver?.disconnect();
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

    const existingQuotes = document.querySelectorAll('.friendship-quote');
    let quote = existingQuotes[0] || null;
    for (let i = 1; i < existingQuotes.length; i += 1) {
      existingQuotes[i].remove();
    }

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
      ['海内存知己，天涯若比邻。', '王勃'],
      ['人生得一知己足矣，斯世当以同怀视之。', '鲁迅'],
      ['相知无远近，万里尚为邻。', '张九龄'],
      ['同是天涯沦落人，相逢何必曾相识。', '白居易'],
      ['真正的朋友，是一个灵魂孕育在两个躯体里。', '亚里士多德'],
      ['莫愁前路无知己，天下谁人不识君。', '高适'],
    ];
    const [text, author] = quotes[Math.floor(Math.random() * quotes.length)];
    const textEl = quote.querySelector('.friendship-quote-text');
    const authorEl = quote.querySelector('.friendship-quote-author');
    if (textEl) textEl.textContent = text;
    if (authorEl) authorEl.textContent = `—— ${author}`;
    window.requestAnimationFrame(() => quote.classList.add('is-visible'));
  }

  function scheduleRender() {
    renderFriendshipQuote();
    const stage = document.querySelector('.wordcloud .wordcloud-stage');
    if (!stage) {
      if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
      }
      return;
    }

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
