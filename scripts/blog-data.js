'use strict';

function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<pre[\s\S]*?<\/pre>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function countWords(text) {
  if (!text) return 0;
  const cjk = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (text.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  return cjk + latin;
}

function encodeAssetPath(root, postPath, filename) {
  const cleanRoot = String(root || '/').replace(/\/+$/, '');
  const cleanPostPath = String(postPath || '').replace(/^\/+/, '').replace(/\/+$/, '');
  const segments = cleanPostPath.split('/').filter(Boolean).map(encodeURIComponent);
  const fileSegments = String(filename || '')
    .replace(/^\.?\//, '')
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent);
  return `${cleanRoot}/${segments.concat(fileSegments).join('/')}`;
}

// Repair hexo-asset-image's ".io//" bug on github.io domains and normalize relative <video>/<source> asset URLs.
hexo.extend.filter.register(
  'after_post_render',
  function (data) {
    if (!hexo.config.post_asset_folder || !data.path) return data;
    const root = hexo.config.root || '/';
    const slug = String(data.slug || '').trim();
    const fields = ['content', 'excerpt', 'more'];

    fields.forEach((field) => {
      let html = data[field];
      if (!html || typeof html !== 'string') return;

      // 1. Fix broken "/.io//file.ext" emitted by hexo-asset-image v1.0.0.
      html = html.replace(/(src=["'])\/\.io\/\/+([^"']+)(["'])/gi, (_, pre, file, post) => {
        return `${pre}${encodeAssetPath(root, data.path, file)}${post}`;
      });

      // 2. Normalize relative <video src="..."> / <source src="..."> to encoded post asset URL.
      html = html.replace(
        /(<(?:video|source)\b[^>]*?\bsrc=["'])([^"']+)(["'])/gi,
        (match, pre, rawSrc, post) => {
          if (/^(?:https?:)?\/\/|^\//i.test(rawSrc)) return match;
          let cleaned = rawSrc.replace(/^\.\//, '');
          if (slug && cleaned.startsWith(`${slug}/`)) {
            cleaned = cleaned.slice(slug.length + 1);
          }
          return `${pre}${encodeAssetPath(root, data.path, cleaned)}${post}`;
        },
      );

      data[field] = html;
    });

    return data;
  },
  20,
);

hexo.extend.generator.register('blog_search_and_stats', function (locals) {
  const root = hexo.config.root || '/';
  const posts = locals.posts.sort('-date').toArray();

  const searchItems = [];
  const postDates = Object.create(null);
  const postsByDate = Object.create(null);
  const relationSets = Object.create(null);
  let totalWords = 0;

  posts.forEach((post) => {
    const plain = stripHtml(post.content);
    totalWords += countWords(plain);

    const dateStr = post.date ? post.date.format('YYYY-MM-DD') : '';
    const categories = post.categories ? post.categories.toArray().map((c) => c.name) : [];
    const tags = post.tags ? post.tags.toArray().map((t) => t.name) : [];
    const url = root + String(post.path || '').replace(/^\/+/, '');

    if (dateStr) {
      postDates[dateStr] = (postDates[dateStr] || 0) + 1;
      if (!postsByDate[dateStr]) postsByDate[dateStr] = [];
      postsByDate[dateStr].push(post.title);
    }

    for (let i = 0; i < tags.length; i += 1) {
      if (!relationSets[tags[i]]) relationSets[tags[i]] = new Set();
      for (let j = 0; j < tags.length; j += 1) {
        if (i !== j) relationSets[tags[i]].add(tags[j]);
      }
    }

    searchItems.push({
      title: post.title || '',
      url,
      date: dateStr,
      categories,
      tags,
      excerpt: plain.slice(0, 140),
      content: plain.slice(0, 2200),
    });
  });

  const tagRelations = Object.create(null);
  Object.keys(relationSets).forEach((name) => {
    tagRelations[name] = Array.from(relationSets[name]);
  });

  const categories = locals.categories
    .toArray()
    .map((cat) => ({
      name: cat.name,
      count: cat.length,
      url: root + String(cat.path || '').replace(/^\/+/, ''),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));

  const stats = {
    totalPosts: posts.length,
    totalWords,
    totalTags: locals.tags.length,
    totalCategories: locals.categories.length,
    since: '2025-12-10',
    postDates,
    postsByDate,
    categories,
    tagRelations,
  };

  return [
    {
      path: 'search.json',
      data: JSON.stringify(searchItems),
    },
    {
      path: 'blog-stats.json',
      data: JSON.stringify(stats),
    },
  ];
});
