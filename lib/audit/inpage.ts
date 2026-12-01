// Scripts evaluated inside the audited page. Kept as plain JavaScript strings so the bundler
// cannot inject helpers that do not exist in the browser.

/** Shared helpers, prepended to every in-page script. */
const HELPERS = String.raw`
  const vw = innerWidth, vh = innerHeight;
  let n = document.querySelectorAll('[data-qa-i]').length;
  const mark = (el) => { if (!el) return null; if (!el.dataset.qaI) el.dataset.qaI = String(++n); return el.dataset.qaI; };
  const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const label = (el) => (el.getAttribute('aria-label') || el.getAttribute('alt') || el.innerText || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const section = (el) => el.closest('footer,[class*="footer" i],[id*="footer" i]') ? 'footer' : el.closest('header,[class*="header" i],[id*="header" i]') ? 'header' : el.closest('nav') ? 'navigation' : 'main';
  const lum = (c) => { const m = String(c).match(/[\d.]+/g); if (!m || m.length < 3) return null; const v = m.map(Number); const l = [v[0], v[1], v[2]].map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return { l: 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2], a: v.length > 3 ? v[3] : 1 }; };
  const bgLum = (el) => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage && s.backgroundImage !== 'none') return null; const c = lum(s.backgroundColor); if (c && c.a > 0.9) return c.l; } return 1; };
  const contrastOf = (el) => { const s = getComputedStyle(el); const fg = lum(s.color); const bg = bgLum(el); if (!fg || bg == null || fg.a < 0.5) return null; const a = Math.max(fg.l, bg), b = Math.min(fg.l, bg); return (a + 0.05) / (b + 0.05); };
  const textEls = () => { const out = []; for (const el of document.body.querySelectorAll('*')) { if (out.length > 2500) break; if (['SCRIPT','STYLE','NOSCRIPT','SVG','PATH'].includes(el.tagName)) continue; let direct = false; for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim().length > 1) { direct = true; break; } if (direct && vis(el)) out.push(el); } return out; };
`;

/** Auto-scroll to the bottom (loads lazy content), then back to the top. */
export const AUTO_SCROLL = String.raw`(async () => {
  const end = Date.now() + 7000;
  let y = 0;
  while (Date.now() < end) {
    y += Math.round(innerHeight * 0.8);
    scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 180));
    if (y >= document.documentElement.scrollHeight - innerHeight) break;
  }
  scrollTo(0, 0);
})()`;

/** Closes cookie banners / offer pop-ups, then removes any remaining large overlay. */
export const CLOSE_POPUPS = String.raw`(() => {
  const re = /^(accept( all)?( cookies)?|allow( all)?( cookies)?|agree|i agree|i accept|got it|ok|okay|close|close dialog|close modal|no,? thanks|dismiss|×|✕|x|continue|maybe later|not now)$/i;
  const boxSel = '[role=dialog],[aria-modal=true],[class*=cookie i],[id*=cookie i],[class*=popup i],[id*=popup i],[class*=modal i],[class*=consent i],[id*=consent i],[class*=newsletter i],[class*=klaviyo i],[class*=privacy i]';
  let closed = 0;
  for (const el of document.querySelectorAll('button,[role=button],a,[aria-label]')) {
    const t = (el.getAttribute('aria-label') || el.innerText || '').trim();
    if (!re.test(t) || !el.closest(boxSel)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    try { el.click(); closed++; } catch (e) {}
  }
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' || el.closest('header')) continue;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < innerWidth * innerHeight * 0.3 || (+s.zIndex || 0) < 10) continue;
    el.remove(); closed++;
  }
  document.documentElement.style.overflow = ''; document.body.style.overflow = '';
  return closed;
})()`;

/** Main UI + suggestion checks. Argument: { device, isHome, ui, suggestions }. */
export const PAGE_CHECKS = String.raw`(async (args) => {
  ${HELPERS}
  const out = [];
  const add = (check, el, data) => out.push({ check, ref: mark(el), label: el ? label(el) : '', section: el ? section(el) : 'page', data: data || {} });
  const touch = args.device !== 'desktop';
  const isShop = !!document.querySelector('a[href*="/cart"], [class*="cart-icon" i], [aria-label*="cart" i]') || /add to (cart|bag|basket)/i.test(document.body.innerText || '');
  const bodyText = document.body.innerText || '';
  const texts = textEls();

  if (args.ui) {
    // Horizontal scroll
    const sw = document.documentElement.scrollWidth;
    if (sw > vw + 4) {
      let worst = null, right = vw + 1;
      for (const el of document.body.querySelectorAll('*')) { const r = el.getBoundingClientRect(); if (r.right > right && r.width < sw + 2 && r.width > 0 && vis(el)) { right = r.right; worst = el; } }
      add('h-scroll', worst, { sw, vw });
    }
    // Images
    const imgs = [...document.images];
    const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.getAttribute('src')) && getComputedStyle(i).display !== 'none');
    if (broken.length) add('broken-img', broken[0], { count: broken.length, src: (broken[0].currentSrc || broken[0].src || '').slice(0, 120) });
    const shown = imgs.filter((i) => vis(i) && i.naturalWidth > 0);
    const noAlt = shown.filter((i) => !i.hasAttribute('alt') && i.getAttribute('role') !== 'presentation' && i.getBoundingClientRect().width > 40);
    if (noAlt.length) add('no-alt', noAlt[0], { count: noAlt.length });
    const stretched = shown.filter((i) => { const r = i.getBoundingClientRect(); const fit = getComputedStyle(i).objectFit; if (r.width < 60 || r.height < 60 || (fit && fit !== 'fill')) return false; const d = (i.naturalWidth / i.naturalHeight) / (r.width / r.height); return d > 1.2 || d < 0.83; });
    if (stretched.length) add('stretched-img', stretched[0], { count: stretched.length });
    const lowRes = shown.filter((i) => { const r = i.getBoundingClientRect(); return r.width > 150 && i.naturalWidth < r.width * 0.7; });
    if (lowRes.length) add('lowres-img', lowRes[0], { count: lowRes.length, natural: lowRes[0].naturalWidth, shown: Math.round(lowRes[0].getBoundingClientRect().width) });
    // Contrast, grouped by area
    const bad = {};
    for (const el of texts) {
      const ratio = contrastOf(el); if (ratio == null) continue;
      const s = getComputedStyle(el); const size = parseFloat(s.fontSize); const large = size >= 24 || (size >= 18.6 && +s.fontWeight >= 700);
      if (ratio >= (large ? 3 : 4.5)) continue;
      const area = el.closest('button,[class*="btn" i],[class*="button" i]') ? 'button' : section(el);
      if (!bad[area]) bad[area] = { el, ratio, count: 0 };
      bad[area].count++;
      if (ratio < bad[area].ratio) { bad[area].el = el; bad[area].ratio = ratio; }
    }
    for (const area in bad) add('contrast', bad[area].el, { area, ratio: Math.round(bad[area].ratio * 100) / 100, count: bad[area].count });
    // Headings
    const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis);
    const h1 = hs.filter((h) => h.tagName === 'H1');
    if (!h1.length) add('no-h1', null);
    else if (h1.length > 1) add('multi-h1', h1[1], { count: h1.length });
    let prev = 0;
    for (const h of hs) { const lv = +h.tagName[1]; if (prev && lv > prev + 1) { add('skip-heading', h, { from: prev, to: lv }); break; } prev = lv; }
    const empty = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].find((h) => !h.innerText.trim() && !h.querySelector('img,svg'));
    if (empty) add('empty-heading', empty, { tag: empty.tagName });
    // Fonts
    const fams = {};
    for (const el of texts) { const f = getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim(); fams[f] = (fams[f] || 0) + 1; }
    const used = Object.keys(fams).filter((f) => fams[f] >= 3);
    if (used.length > 3) add('many-fonts', null, { fonts: used.slice(0, 6).join(', ') });
    // Touch devices: small text and small tap targets
    if (touch) {
      const small = texts.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12);
      if (small.length >= 5) add('small-text', small[0], { count: small.length });
      const taps = [...document.querySelectorAll('a[href],button')].filter((el) => { if (!vis(el) || el.closest('p,li p')) return false; const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24; });
      if (taps.length >= 3) add('tap-small', taps[0], { count: taps.length });
    }
    // Fixed / floating elements covering footer links
    scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 500));
    for (const a of document.querySelectorAll('footer a, [class*="footer" i] a')) {
      const r = a.getBoundingClientRect();
      if (!vis(a) || r.top < 0 || r.bottom > vh) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || a.contains(hit) || hit.contains(a)) continue;
      let fixed = null;
      for (let e = hit; e && e !== document.body; e = e.parentElement) { if (['fixed', 'sticky'].includes(getComputedStyle(e).position)) { fixed = e; break; } }
      if (fixed) { add('fixed-overlap', a, { by: label(fixed).slice(0, 40) || fixed.tagName.toLowerCase() }); break; }
    }
    scrollTo(0, 0);
  }

  if (args.suggestions) {
    const logo = [...document.querySelectorAll('header img, header svg, [class*="header" i] img, [class*="logo" i] img, [class*="logo" i] svg, img[alt*="logo" i]')].filter((el) => vis(el) && /logo/i.test((el.getAttribute('class') || '') + (el.getAttribute('alt') || '') + (el.closest('[class*="logo" i],[id*="logo" i]') ? 'logo' : ''))).sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    if (logo && logo.getBoundingClientRect().width < (vw < 500 ? 80 : 110)) add('logo-small', logo, { w: Math.round(logo.getBoundingClientRect().width) });
    const pm = bodyText.match(/powered by (shopify|wordpress|wix|squarespace|woocommerce|bigcommerce)/i);
    if (pm) { const el = [...document.querySelectorAll('footer *, [class*="footer" i] *')].reverse().find((e) => /powered by/i.test(e.innerText || '')); add('powered-by', el || null, { platform: pm[1] }); }
    const main = document.querySelector('main') || document.body;
    const hero = [...main.querySelectorAll('section, div, picture, video, img')].find((e) => { const r = e.getBoundingClientRect(); return r.top < 250 && r.height > vh * 1.05 && r.width > vw * 0.8 && (e.querySelector('img,video,picture') || getComputedStyle(e).backgroundImage !== 'none' || /IMG|VIDEO|PICTURE/.test(e.tagName)) && e.children.length < 15; });
    if (hero && args.device === 'desktop') add('banner-tall', hero, { h: Math.round(hero.getBoundingClientRect().height), vh });
    const atc = [...document.querySelectorAll('button, input[type=submit]')].find((b) => vis(b) && /add to (cart|bag|basket)/i.test(b.innerText || b.value || ''));
    if (args.isHome) {
      const cta = [...main.querySelectorAll('a, button')].find((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return vis(e) && r.top < vh && r.top > 0 && (e.innerText || '').trim().length > 1 && !e.closest('header,nav') && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderWidth) > 0); });
      if (!cta) add('no-cta', null);
      if (!document.querySelector('input[type=search], input[name=q], a[href*="search"], [aria-label*="search" i], [class*="search" i]')) add('no-search', null);
      if (!document.querySelector('input[type=email]')) add('no-newsletter', null);
      if (!document.querySelector('link[rel*="icon"]')) add('no-favicon', null);
      if (!document.querySelector('a[href*="instagram."], a[href*="facebook."], a[href*="twitter."], a[href*="x.com"], a[href*="youtube."], a[href*="tiktok."], a[href*="linkedin."], a[href*="pinterest."]')) add('no-social', null);
      if (isShop && !/shipping|delivery|return|refund/i.test(bodyText)) add('no-trust', null);
      if (document.documentElement.scrollHeight > vh * 5 && !/back to top|scroll to top/i.test(bodyText) && !document.querySelector('[class*="back-to-top" i],[class*="scroll-top" i],[class*="backtotop" i],[aria-label*="top" i]')) add('no-back-top', null);
      if (args.device === 'desktop') {
        const header = document.querySelector('header') || document.querySelector('[class*="header" i]');
        if (header) { scrollTo(0, 1200); await new Promise((r) => setTimeout(r, 400)); const r = header.getBoundingClientRect(); if (r.bottom <= 1 || !vis(header)) add('no-sticky', null); scrollTo(0, 0); }
      }
    }
    if (atc) {
      if (!/review|rating|★|stars/i.test(bodyText)) add('no-reviews', null);
      if (!/you may also like|related products|recommended|similar products|frequently bought/i.test(bodyText)) add('no-related', null);
      if (args.device === 'mobile' && atc.getBoundingClientRect().top > vh) add('atc-fold', atc, {});
      const qty = document.querySelector('input[name=quantity], input[type=number][name*=qty i], quantity-input');
      if (qty && args.device !== 'mobile') { const q = qty.getBoundingClientRect(), a = atc.getBoundingClientRect(); if (a.top >= q.bottom - 2) add('atc-beside', atc, {}); }
    }
  }

  // Links for the server-side broken-link check
  const seen = new Set(); const links = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.href; if (!/^https?:/i.test(href) || seen.has(href.split('#')[0])) continue;
    seen.add(href.split('#')[0]);
    links.push({ href: href.split('#')[0], ref: mark(a), label: label(a) || (a.querySelector('svg,img') ? 'icon' : ''), section: section(a) });
    if (links.length >= 60) break;
  }
  const h1el = document.querySelector('h1'); const p = document.querySelector('main p, p');
  return { issues: out, links, meta: { h1Size: h1el ? getComputedStyle(h1el).fontSize : undefined, bodySize: p ? getComputedStyle(p).fontSize : undefined } };
})`;

/** Finds the mobile menu toggle and returns its ref and the number of visible links. */
export const MENU_PROBE = String.raw`(() => {
  ${HELPERS}
  const btn = [...document.querySelectorAll('header button, header summary, header [role=button], header a, button[aria-controls], [class*="hamburger" i], [class*="menu-toggle" i], [class*="nav-toggle" i], [class*="burger" i], [aria-label*="menu" i]')]
    .find((el) => vis(el) && /menu|hamburger|burger|navigation|nav-toggle|drawer/i.test((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('class') || '') + ' ' + (el.innerText || '').slice(0, 20) + ' ' + (el.getAttribute('aria-controls') || '')));
  document.querySelectorAll("[data-qa-v]").forEach((a) => a.removeAttribute("data-qa-v"));
  [...document.querySelectorAll("a[href]")].forEach((a) => { if (vis(a)) a.setAttribute("data-qa-v", "1"); });
  return { ref: mark(btn), links: 0 };
})()`;

export const VISIBLE_LINKS = String.raw`(() => {
  ${HELPERS}
  // Links that became visible since MENU_PROBE (i.e. the opened menu).
  return [...document.querySelectorAll("a[href]:not([data-qa-v])")].filter((a) => { if (!vis(a)) return false; const r = a.getBoundingClientRect(); return r.top < vh && r.bottom > 0 && r.left < vw && r.right > 0; }).length;
})()`;

/** Lists testable forms (contact / newsletter). */
export const FIND_FORMS = String.raw`(() => {
  ${HELPERS}
  const forms = [];
  document.querySelectorAll('form').forEach((f, i) => {
    if (f.getAttribute('role') === 'search' || /search/i.test(f.getAttribute('action') || '') || f.querySelector('input[type=search], input[name=q]')) return;
    if (/cart|checkout|login|account|password/i.test(f.getAttribute('action') || '')) return;
    const email = f.querySelector('input[type=email], input[name*=email i]');
    if (!email && !f.querySelector('textarea')) return;
    if (!vis(f) && !vis(email || f)) return;
    const captcha = !!f.querySelector('iframe[src*=recaptcha], iframe[src*=hcaptcha], .g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey]');
    const textarea = !!f.querySelector('textarea');
    const named = f.closest('section,div')?.querySelector('h2,h3,h4');
    forms.push({ index: i, kind: textarea ? 'contact' : 'newsletter', captcha, section: section(f), title: named ? named.innerText.trim().slice(0, 50) : '' });
  });
  return forms;
})()`;

/** Reads text/state after a submit attempt. Argument: form index. */
export const FORM_STATE = String.raw`((index) => {
  ${HELPERS}
  const f = document.querySelectorAll('form')[index];
  const invalid = f ? !!f.querySelector(':invalid') : false;
  const text = document.body.innerText || '';
  let successEl = null;
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.children.length > 3) continue;
    const t = (el.innerText || '').trim();
    if (t.length > 3 && t.length < 200 && /thank|success|subscribed|received|been sent|in touch|welcome|signed up|confirm/i.test(t)) { successEl = el; break; }
  }
  return { formRef: mark(f), invalid, text, url: location.href, successRef: mark(successEl), successText: successEl ? successEl.innerText.trim().slice(0, 120) : '', successContrast: successEl ? (contrastOf(successEl) || null) : null };
})`;

/** Fills a form. Argument: { index, values, invalidEmail, empty }. */
export const FILL_FORM = String.raw`((a) => {
  const f = document.querySelectorAll('form')[a.index]; if (!f) return false;
  const set = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const d = Object.getOwnPropertyDescriptor(proto, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  for (const el of f.querySelectorAll('input, textarea, select')) {
    const type = (el.getAttribute('type') || 'text').toLowerCase(); const nm = ((el.getAttribute('name') || '') + ' ' + (el.id || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('autocomplete') || '')).toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'file', 'search', 'password'].includes(type)) continue;
    if (a.empty) { if (type === 'checkbox' || type === 'radio') el.checked = false; else if (el.tagName !== 'SELECT') set(el, ''); continue; }
    if (type === 'checkbox') { if (el.required || /consent|agree|terms|accept|privacy/.test(nm)) el.checked = true; continue; }
    if (type === 'radio') { if (!f.querySelector('input[type=radio][name="' + el.name + '"]:checked')) el.checked = true; continue; }
    if (el.tagName === 'SELECT') { if (el.options.length > 1) { el.selectedIndex = 1; el.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
    let v = 'Test';
    if (type === 'email' || /email/.test(nm)) v = a.invalidEmail ? 'abc@' : a.values.email;
    else if (type === 'tel' || /phone|mobile|tel/.test(nm)) v = a.values.phone;
    else if (el.tagName === 'TEXTAREA' || /message|comment|body|enquiry|inquiry/.test(nm)) v = a.values.message;
    else if (/first/.test(nm)) v = a.values.name.split(' ')[0];
    else if (/last|surname/.test(nm)) v = a.values.name.split(' ').slice(1).join(' ') || 'Tester';
    else if (/name/.test(nm)) v = a.values.name;
    else if (type === 'number') v = '1';
    else if (type === 'date') v = '2030-01-01';
    else if (type === 'url') v = 'https://example.com';
    set(el, v);
  }
  return true;
})`;

/** Draws a red highlight box around an element (or nothing) for the screenshot. Argument: ref or null. */
export const HIGHLIGHT = String.raw`((ref) => {
  document.getElementById('__qa_box')?.remove();
  const el = ref ? document.querySelector('[data-qa-i="' + ref + '"]') : null;
  if (!el) return false;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  const b = document.createElement('div'); b.id = '__qa_box';
  b.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #ef4444;border-radius:4px;box-shadow:0 0 0 3px rgba(239,68,68,.25);left:' + (r.left - 4) + 'px;top:' + (r.top - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px';
  document.body.appendChild(b);
  return true;
})`;
