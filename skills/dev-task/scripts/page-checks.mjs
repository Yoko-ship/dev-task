// Runs inside the page (serialised by Playwright), so it must be self-contained.
export function inspectPage({ phone, limit }) {
  const findings = {};
  const add = (kind, item) => {
    const bucket = (findings[kind] ||= { count: 0, examples: [] });
    bucket.count += 1;
    if (bucket.examples.length < limit && !bucket.examples.includes(item)) bucket.examples.push(item);
  };
  const short = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 80);
  const name = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className.trim()
      ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  };
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return false;
    if (el.checkVisibility) return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  };
  // Content inside a horizontal scroller is reachable, so it is not overflow.
  const insideScroller = (el) => {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(node).overflowX)) return true;
    }
    return false;
  };

  if (phone && !document.querySelector('meta[name=viewport]')) {
    add('no-phone-layout', 'no viewport meta tag, so phones show a shrunken desktop page');
  }

  const pageWidth = document.documentElement.clientWidth;
  const elements = [...document.body.querySelectorAll('*')].filter(visible);

  if (document.documentElement.scrollWidth > pageWidth + 1) {
    add('page-scrolls-sideways', `${document.documentElement.scrollWidth}px of content in a ${pageWidth}px window`);
    for (const el of elements) {
      const box = el.getBoundingClientRect();
      if (box.right + scrollX > pageWidth + 1 && !insideScroller(el)) {
        add('sticks-out-of-window', `${name(el)} reaches ${Math.round(box.right + scrollX)}px`);
      }
    }
  }

  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const colours = new Map();
  const rgba = (css) => {
    if (!colours.has(css)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      colours.set(css, [...ctx.getImageData(0, 0, 1, 1).data]);
    }
    return colours.get(css);
  };
  const luminance = ([r, g, b]) => [r, g, b]
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  // null means "cannot tell" (image, gradient or see-through layer): stay silent.
  const backdrop = (el) => {
    for (let node = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== 'none' || style.opacity !== '1') return null;
      const colour = rgba(style.backgroundColor);
      if (colour[3] === 255) return colour;
      if (colour[3] > 0) return null;
    }
    return matchMedia('(prefers-color-scheme: dark)').matches
      && getComputedStyle(document.documentElement).colorScheme.includes('dark') ? null : [255, 255, 255, 255];
  };

  const RAW_TEXT = [
    ['broken value', /\bundefined\b|\bNaN\b|\[object \w+\]|Invalid Date|^\s*null\s*$/],
    ['unfilled template', /\{\{.*?\}\}|\$\{.*?\}|%\(\w+\)s/],
    ['placeholder copy', /lorem ipsum|\bTODO\b|\bFIXME\b/i],
    ['internal id', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
    ['machine timestamp', /\b\d{4}-\d\d-\d\dT\d\d:\d\d/],
    ['code-style name', /\b[a-z]+(?:_[a-z0-9]+)+\b|\b[A-Z]+(?:_[A-Z0-9]+)+\b/],
    ['translation key', /^\s*[a-z][\w-]*(?:\.[a-z][\w-]*){2,}\s*$/],
    ['long unrounded number', /\d[.,]\d{7,}/],
  ];
  const CODE = 'script,style,noscript,code,pre,kbd,samp,textarea';
  for (const el of elements) {
    if (el.closest(CODE)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
    if (!own) continue;
    const style = getComputedStyle(el);
    for (const [label, pattern] of RAW_TEXT) {
      if (pattern.test(own)) add('raw-text', `${label}: "${short(own)}" in ${name(el)}`);
    }
    if (/hidden|clip/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      add(style.textOverflow === 'ellipsis' ? 'text-shortened-with-ellipsis' : 'text-cut-off', `"${short(own)}" in ${name(el)}`);
    }
    const ink = rgba(style.color);
    const back = ink[3] === 255 && !el.closest(':disabled,[aria-disabled=true]') ? backdrop(el) : null;
    if (back) {
      const [hi, lo] = [luminance(ink), luminance(back)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) add('low-contrast', `${ratio.toFixed(1)}:1 "${short(own)}" in ${name(el)}`);
    }
  }

  for (const image of document.images) {
    if (visible(image) && image.complete && !image.naturalWidth) add('broken-image', image.currentSrc || image.src || name(image));
  }

  const CONTROLS = 'button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab]';
  for (const el of document.querySelectorAll(CONTROLS)) {
    if (!visible(el)) continue;
    const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent || '').join('');
    const label = [
      el.getAttribute('aria-label'), labelledBy, el.title,
      ...[...(el.labels || [])].map((l) => l.textContent),
      /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? '' : el.textContent,
      /^(submit|button|reset)$/.test(el.type) ? el.value : '',
      el.type === 'image' ? el.alt : '',
      ...[...el.querySelectorAll('img[alt],[aria-label],svg title')].map((n) => n.alt || n.getAttribute('aria-label') || n.textContent),
    ].join('').trim();
    if (!label) add('control-without-name', `${name(el)}${el.placeholder ? ` (placeholder only: "${short(el.placeholder)}")` : ''}`);
    const box = el.getBoundingClientRect();
    if (phone && getComputedStyle(el).display !== 'inline' && !el.closest('label') && (box.width < 24 || box.height < 24)) {
      add('small-tap-target', `${Math.round(box.width)}×${Math.round(box.height)}px ${name(el)} "${short(label)}"`);
    }
  }

  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
  for (const [id, count] of ids) if (id && count > 1) add('duplicate-id', `#${id} ×${count}`);

  return { title: document.title, findings, text: document.body.innerText };
}

// Picks what actually scrolls: many apps scroll an inner panel, not the window.
export function scrollTo(top) {
  const root = document.scrollingElement || document.documentElement;
  // Phones zoom out when content is too wide, which inflates innerHeight.
  const innerHeight = document.documentElement.clientHeight;
  let target = root;
  if (root.scrollHeight <= innerHeight + 4) {
    const panels = [...document.querySelectorAll('*')].filter((el) => el.scrollHeight > el.clientHeight + 50
      && el.clientHeight > innerHeight / 2 && el.clientWidth > innerWidth / 2
      && /auto|scroll/.test(getComputedStyle(el).overflowY));
    if (panels.length) target = panels.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  }
  target.scrollTo({ top, behavior: 'instant' });
  return { height: target.scrollHeight, step: target === root ? innerHeight : target.clientHeight };
}
