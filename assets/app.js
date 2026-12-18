import { PageFlip } from '../vendor/page-flip.module.js?v=3';

/* ------------------------------------------------------------------ setup */
const qs = new URLSearchParams(location.search);
if (qs.has('still')) document.documentElement.classList.add('still');

const $ = (id) => document.getElementById(id);
const body = document.body;
const book = await (await fetch('book.json?v=3')).json();
const N = book.pages.length;
const RATIO = book.w / book.h;
const KEY = 'wm-book-page';
// baseline position inside a line-height:1 box, from each font's hhea metrics
const BASE = { cjk: 0.9325, disp: 0.888, dispi: 0.888 };
const LATIN = /^[\x20-\x7e]+$/;

const chapters = book.toc.filter((c) => c.p >= 2);
const chapterOf = (n) => {
  let ch = null;
  for (const c of chapters) if (c.p <= n) ch = c;
  return ch;
};

/* ------------------------------------------------------------- pages */
const photos = [];
const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

function buildPage(p, i) {
  const page = el('div', 'page');
  page.dataset.i = i;
  if (i === 0 || i === N - 1) { page.dataset.density = 'hard'; page.classList.add('is-cover'); }
  const inner = el('div', 'page-in');
  inner.style.background = p.bg;
  for (const r of p.rule) {
    const d = el('div', 'rule');
    d.style.cssText = `position:absolute;left:${r.x}%;top:${r.y}%;width:${r.w}%;border-top:max(.5px,${(r.t / book.w * 100).toFixed(3)}cqw) solid ${r.c}`;
    inner.append(d);
  }
  for (const im of p.img) {
    const box = `left:${im.x}%;top:${im.y}%;width:${im.bw}%;height:${im.bh}%`;
    if (im.alpha) {
      const ic = el('img', 'icon');
      ic.alt = ''; ic.src = `img/${im.id}.webp`; ic.style.cssText = box; ic.draggable = false;
      inner.append(ic);
      continue;
    }
    const d = el('div', 'ph');
    d.style.cssText = `${box};--avg:${im.a}`;
    d.tabIndex = -1;
    d.setAttribute('role', 'button');
    d.setAttribute('aria-label', im.cap ? `查看照片：${im.cap}` : '查看照片');
    d.dataset.photo = photos.length;
    const img = el('img');
    img.alt = im.cap || '';
    img.decoding = 'async';
    img.draggable = false;
    img.dataset.id = im.id;
    img.dataset.w = im.w; img.dataset.h = im.h; img.dataset.bw = im.bw;
    d.append(img);
    inner.append(d);
    photos.push({ ...im, n: p.n, i });
  }
  for (const t of p.text) {
    const s = el('span', 't ' + t.f);
    s.textContent = t.s;
    s.style.cssText = `left:${t.x}%;top:${t.y}%;font-size:${t.z}cqw;color:${t.c};margin-top:-${BASE[t.f]}em;letter-spacing:${t.ls || 0}em`;
    inner.append(s);
  }
  page.append(inner);
  return page;
}
const pageEls = book.pages.map(buildPage);

let pageW = 400;
function hydrate(lo, hi) {
  const dpr = Math.min(devicePixelRatio || 1, 2.5);
  for (let i = Math.max(0, lo); i <= Math.min(N - 1, hi); i++) {
    for (const img of pageEls[i].querySelectorAll('.ph img:not([src])')) {
      const w = +img.dataset.w, h = +img.dataset.h;
      const sW = w * Math.min(1, 520 / Math.max(w, h));
      const need = (+img.dataset.bw / 100) * pageW * dpr;
      img.onload = () => img.classList.add('ok');
      img.src = `img/${img.dataset.id}-${need <= sW * 1.05 ? 's' : 'm'}.webp`;
      if (img.complete) img.classList.add('ok');
    }
  }
}

/* ---------------------------------------------------- reading state */
let current = 0;
let spreadMode = true;
const visible = (i) => {
  if (!spreadMode || i === 0 || i === N - 1) return [i];
  return i % 2 ? [i, Math.min(i + 1, N - 1)] : [i - 1, i];
};

function tintFor(vis) {
  for (const i of vis) for (const im of book.pages[i].img) if (!im.alpha) return im.a;
  return null;
}

function onPage(i) {
  current = i;
  const vis = visible(i);
  const last = vis[vis.length - 1];
  body.classList.toggle('is-open', i > 0);
  body.classList.toggle('at-end', i === N - 1);
  hydrate(vis[0] - 4, last + 6);

  // folio
  const f = $('folio');
  if (i === 0) f.textContent = '封面';
  else if (i === N - 1) f.textContent = '封底';
  else {
    const ch = chapterOf(book.pages[last].n);
    const nums = vis.map((k) => book.pages[k].n).join('–');
    f.innerHTML = '';
    if (ch) {
      if (ch.date) f.append(Object.assign(el('i'), { textContent: ch.date }));
      f.append(document.createTextNode(ch.title));
    }
    f.append(Object.assign(el('b'), { textContent: nums }));
  }
  // thread
  setThread(i);
  // ambient
  const tint = tintFor(vis);
  if (tint) body.style.setProperty('--tint', tint); else body.style.removeProperty('--tint');
  // nav state
  $('navPrev').disabled = i === 0;
  $('navNext').disabled = last >= N - 1;
  // page block edges
  {
    const max = Math.max(3, Math.min(9, pageW * 0.022));
    $('frame').style.setProperty('--el', `${(i / (N - 1)) * max}px`);
    $('frame').style.setProperty('--er', `${(1 - i / (N - 1)) * max}px`);
    $('frame').style.setProperty('--shift', !spreadMode ? '0px' : i === 0 ? `${-pageW / 2}px` : i === N - 1 ? `${pageW / 2}px` : '0px');
  }
  // contents highlight
  const ch = chapterOf(book.pages[last].n);
  for (const b of $('tocList').querySelectorAll('button')) b.classList.toggle('cur', ch && +b.dataset.p === ch.p);
  try { localStorage.setItem(KEY, String(i)); } catch {}
}

/* ------------------------------------------------------- flip mode */
let pf = null;
let settings = null;
const frame = $('frame');

function layoutFlip() {
  const desk = $('desk').getBoundingClientRect();
  const narrow = innerWidth < 720;
  const padX = narrow ? 12 : Math.max(72, desk.width * 0.06);
  const padY = narrow ? 8 : Math.max(18, desk.height * 0.04);
  const aw = desk.width - padX * 2, ah = desk.height - padY * 2 - (narrow ? 34 : 40);
  const spreadH = Math.min(ah, aw / 2 / RATIO);
  const singleH = Math.min(ah, aw / RATIO);
  spreadMode = !narrow && spreadH >= singleH * 0.7;
  let ph = Math.floor(spreadMode ? spreadH : singleH);
  pageW = Math.floor(ph * RATIO);
  ph = Math.round(pageW / RATIO);
  frame.style.width = (spreadMode ? pageW * 2 : pageW) + 'px';
  frame.style.height = ph + 'px';
  body.classList.toggle('single', !spreadMode);
  if (settings) {
    settings.minWidth = pageW * 0.9;
    settings.maxWidth = pageW + 1;
    settings.minHeight = 10; settings.maxHeight = ph + 1;
  }
}

function initFlip() {
  layoutFlip();
  pf = new PageFlip($('book'), {
    width: book.w * 4, height: book.h * 4, size: 'stretch',
    minWidth: 50, maxWidth: 6000, minHeight: 50, maxHeight: 8000,
    showCover: true, usePortrait: true, autoSize: false,
    drawShadow: true, maxShadowOpacity: 0.32, flippingTime: 950,
    mobileScrollSupport: false, swipeDistance: 24,
    disableFlipByClick: true, showPageCorners: true, startZIndex: 2,
  });
  settings = pf.getSettings();
  layoutFlip();
  pf.loadFromHTML(pageEls);
  pf.on('flip', (e) => onPage(e.data));
  pf.on('changeOrientation', () => onPage(pf.getCurrentPageIndex()));
  let t;
  addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { layoutFlip(); pf.update(); onPage(pf.getCurrentPageIndex()); resetHydration(); }, 60);
  });

  // click a page edge to turn, click a photo to look closer
  let down = null;
  $('book').addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  $('book').addEventListener('click', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    if (pf.getState() !== 'read') return;
    const ph = e.target.closest('.ph');
    if (ph) { openLightbox(+ph.dataset.photo); return; }
    const r = frame.getBoundingClientRect();
    const right = e.clientX > r.left + r.width / 2;
    if (current === 0) next(); else if (current === N - 1) prev(); else right ? next() : prev();
  });
}

function resetHydration() {
  for (const img of document.querySelectorAll('.ph img')) {
    if (img.src && img.src.includes('-s.webp')) {
      const need = (+img.dataset.bw / 100) * pageW * Math.min(devicePixelRatio || 1, 2.5);
      const w = +img.dataset.w, h = +img.dataset.h;
      if (need > w * Math.min(1, 520 / Math.max(w, h)) * 1.05) img.src = img.src.replace('-s.webp', '-m.webp');
    }
  }
}

/* ------------------------------------------------------ navigation */
function next() {
  pf.flipNext();
}
function prev() {
  pf.flipPrev();
}
function goTo(i) {
  i = Math.max(0, Math.min(N - 1, i));
  const vis = visible(current);
  if (vis.includes(i)) return;
  if (Math.abs(i - current) <= (spreadMode ? 4 : 2)) { pf.flip(i); return; }
  frame.classList.add('jump');
  setTimeout(() => {
    pf.turnToPage(i);
    onPage(pf.getCurrentPageIndex());
    requestAnimationFrame(() => frame.classList.remove('jump'));
  }, 260);
}
$('navPrev').onclick = prev;
$('navNext').onclick = next;
$('btnOpen').onclick = next;

/* ------------------------------------------------------------ thread */
const thread = $('thread');
const tip = $('tip');
const knots = chapters.filter((c) => c.date).map((c) => {
  const k = el('span', 'knot');
  k.style.left = ((c.p - 1) / (N - 1)) * 100 + '%';
  k.dataset.p = c.p;
  $('knots').append(k);
  return k;
});
for (const [label, p, cls] of [['2016', 5, 'end'], ['2019', 13, 'mid'], ['2026', 21, 'mid'], ['2026.11', 121, 'end']]) {
  const s = el('span', cls);
  s.textContent = label;
  s.style.left = ((p - 1) / (N - 1)) * 100 + '%';
  $('years').append(s);
}
function setThread(i) {
  thread.style.setProperty('--x', (i / (N - 1)) * 100 + '%');
  thread.setAttribute('aria-valuenow', book.pages[i].n);
  thread.setAttribute('aria-valuetext', `第 ${book.pages[i].n} 页`);
  const n = book.pages[i].n;
  for (const k of knots) k.classList.toggle('past', +k.dataset.p <= n);
}
function threadIndex(e) {
  const r = thread.getBoundingClientRect();
  const fx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  return { i: Math.round(fx * (N - 1)), fx };
}
function showTip(i, fx) {
  const n = book.pages[i].n;
  const ch = i === 0 ? null : chapterOf(n);
  tip.querySelector('.tip-date').textContent = ch?.date || '';
  tip.querySelector('.tip-title').textContent = i === 0 ? '封面' : i === N - 1 ? '封底' : ch?.title || '';
  tip.querySelector('.tip-page').textContent = n;
  const r = thread.getBoundingClientRect();
  const half = tip.offsetWidth / 2;
  const x = Math.max(half - 8, Math.min(r.width - half + 8, fx * r.width));
  tip.style.left = x + 'px';
  tip.classList.add('on');
  for (const k of knots) k.classList.toggle('hot', ch && +k.dataset.p === ch.p);
}
function hideTip() { tip.classList.remove('on'); knots.forEach((k) => k.classList.remove('hot')); }
let dragging = false;
thread.addEventListener('pointerdown', (e) => {
  dragging = true; thread.setPointerCapture(e.pointerId); thread.classList.add('dragging');
  const { i, fx } = threadIndex(e); showTip(i, fx); thread.style.setProperty('--x', fx * 100 + '%');
});
thread.addEventListener('pointermove', (e) => {
  const { i, fx } = threadIndex(e);
  showTip(i, fx);
  if (dragging) thread.style.setProperty('--x', fx * 100 + '%');
});
thread.addEventListener('pointerup', (e) => {
  if (!dragging) return;
  dragging = false; thread.classList.remove('dragging');
  const { i } = threadIndex(e);
  if (e.pointerType !== 'mouse') hideTip();
  goTo(i);
  setThread(i);
});
thread.addEventListener('pointerleave', () => { if (!dragging) hideTip(); });
thread.addEventListener('pointercancel', () => { dragging = false; thread.classList.remove('dragging'); hideTip(); setThread(current); });

/* -------------------------------------------------------------- toc */
const tocList = $('tocList');
{
  let prevDate = null, prevYear = null;
  for (const c of chapters) {
    const li = el('li');
    const year = (c.date || '').slice(0, 4);
    if (year && prevYear && year !== prevYear) li.className = 'new-year';
    if (year) prevYear = year;
    const b = el('button');
    b.dataset.p = c.p;
    const d = el('span', 'd'); d.textContent = c.date && c.date !== prevDate ? c.date : '';
    if (c.date) prevDate = c.date;
    const tt = el('span', 'ttl' + (LATIN.test(c.title) ? ' latin' : '')); tt.textContent = c.title;
    const pg = el('span', 'pg'); pg.textContent = c.p;
    b.append(d, tt, pg);
    b.onclick = () => { closeToc(); goTo(c.p - 1); };
    li.append(b);
    tocList.append(li);
  }
}
let lastFocus = null;
function openToc() {
  lastFocus = document.activeElement;
  $('toc').hidden = false;
  (tocList.querySelector('.cur') || tocList.querySelector('button')).focus();
  tocList.querySelector('.cur')?.scrollIntoView({ block: 'center' });
}
function closeToc() { $('toc').hidden = true; lastFocus?.focus?.(); }
$('btnToc').onclick = openToc;
$('tocClose').onclick = closeToc;
$('toc').addEventListener('click', (e) => { if (e.target === $('toc')) closeToc(); });

/* --------------------------------------------------------- lightbox */
let lbIndex = -1;
function openLightbox(k) {
  lbIndex = (k + photos.length) % photos.length;
  const ph = photos[lbIndex];
  const img = $('lbImg');
  img.style.background = ph.a;
  img.src = `img/${ph.id}-l.webp`;
  img.alt = ph.cap || '';
  img.style.aspectRatio = `${ph.w} / ${ph.h}`;
  $('lbCap').textContent = ph.cap || '';
  $('lbPage').textContent = `第 ${ph.n} 页`;
  $('lbCount').textContent = `${lbIndex + 1} / ${photos.length}`;
  if ($('lightbox').hidden) { lastFocus = document.activeElement; $('lightbox').hidden = false; $('lbClose').focus(); }
  img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
}
function closeLightbox() {
  $('lightbox').hidden = true;
  const ph = photos[lbIndex];
  if (ph && !visible(current).includes(ph.i)) goTo(ph.i);
  lastFocus?.focus?.();
}
$('lbPrev').onclick = () => openLightbox(lbIndex - 1);
$('lbNext').onclick = () => openLightbox(lbIndex + 1);
$('lbClose').onclick = closeLightbox;
$('lightbox').addEventListener('click', (e) => { if (e.target === $('lightbox') || e.target.classList.contains('lb-imgwrap')) closeLightbox(); });
{
  let sx = null;
  $('lightbox').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  $('lightbox').addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 40) openLightbox(lbIndex + (dx < 0 ? 1 : -1));
  });
}

/* -------------------------------------------------------- keyboard */
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!$('lightbox').hidden) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') openLightbox(lbIndex + 1);
    else if (e.key === 'ArrowLeft') openLightbox(lbIndex - 1);
    return;
  }
  if (!$('toc').hidden) { if (e.key === 'Escape') closeToc(); return; }
  if (e.target.closest?.('.ph') && (e.key === 'Enter' || e.key === ' ')) { openLightbox(+e.target.closest('.ph').dataset.photo); e.preventDefault(); return; }
  if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
  switch (e.key) {
    case 'ArrowRight': case 'PageDown': case ' ': next(); e.preventDefault(); break;
    case 'ArrowLeft': case 'PageUp': prev(); e.preventDefault(); break;
    case 'Home': goTo(0); break;
    case 'End': goTo(N - 1); break;
    case 't': case 'T': openToc(); break;
    case 'f': case 'F': toggleFull(); break;
  }
});

/* ------------------------------------------------------- fullscreen */
function toggleFull() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen();
}
if (document.fullscreenEnabled) {
  $('btnFull').hidden = false;
  $('btnFull').onclick = toggleFull;
  document.addEventListener('fullscreenchange', () => { $('btnFull').textContent = document.fullscreenElement ? '退出全屏' : '全屏'; });
}

/* ------------------------------------------------------------ start */
await Promise.race([
  Promise.all([
    document.fonts.load('16px BookSC', '陪你度过的漫长岁月'),
    document.fonts.load('16px BookDisplay', '2016'),
    document.fonts.load('italic 16px BookDisplay', '2016'),
  ]),
  new Promise((r) => setTimeout(r, 2500)),
]);
initFlip();
onPage(0);

let saved = 0;
try { saved = +localStorage.getItem(KEY) || 0; } catch {}
const startAt = qs.has('p') ? Math.max(0, Math.min(N - 1, +qs.get('p') - 1)) : 0;
if (startAt > 0) {
  pf.turnToPage(startAt); onPage(pf.getCurrentPageIndex());
} else if (saved > 2 && saved < N - 1) {
  const r = $('btnResume');
  r.hidden = false;
  r.textContent = `继续读第 ${book.pages[saved].n} 页`;
  r.onclick = () => goTo(saved);
}
void body.offsetWidth; setTimeout(() => body.classList.add('ready'), 30);
