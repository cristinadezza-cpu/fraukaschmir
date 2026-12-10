// Erzeugt aus content/*.json die fertige statische Seite im Ordner dist/.
// Keine Abhängigkeiten. Cloudflare Pages: Build command "node build.mjs", Output "dist".
// Bauplan: content/_standard/*.json enthält Standardwerte. Leert Pages CMS ein Feld
// (oder fehlt es), wird der Standardwert genommen – so bricht die Seite nie.
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';

const ORIGIN = 'https://www.fraukaschmir.com';
const TODAY = new Date().toISOString().slice(0, 10);

const isEmpty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
function merge(std, cur) {
  if (Array.isArray(std)) return isEmpty(cur) ? std : cur;
  if (std && typeof std === 'object') {
    const out = { ...std };
    for (const k of Object.keys(cur || {})) out[k] = k in std ? merge(std[k], cur[k]) : cur[k];
    return out;
  }
  return isEmpty(cur) ? std : cur;
}
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {});
const read = (n) => merge(readJson(`content/_standard/${n}.json`), readJson(`content/${n}.json`));

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lines = (s = '') => esc(s).split('\n').join('<br>');
const paras = (s = '') => String(s).split(/\n{2,}/).map((p) => `<p>${lines(p)}</p>`).join('\n');
const abs = (u) => (u.startsWith('http') ? u : ORIGIN + u);

const site = read('site');
const home = read('home');
const kontakt = read('kontakt');
const impressum = read('impressum');
const datenschutz = read('datenschutz');

const SERVICES = [
  { key: 'mass', path: '/kaschmir-nach-mass/', nav: 'Nach Maß', data: read('massanfertigung'), type: 'Maßanfertigung Kaschmirbekleidung' },
  { key: 'reparatur', path: '/kaschmir-reparatur-berlin/', nav: 'Reparatur', data: read('reparatur'), type: 'Kaschmir-Reparatur' },
  { key: 'kinder', path: '/kaschmir-kinder-baby/', nav: 'Kinder & Baby', data: read('kinder'), type: 'Kaschmir für Kinder und Babys' },
];

// Bild mit WebP-Varianten: "/assets/img/name-1200.webp" → srcset aus allen vorhandenen Breiten
function img(src, alt, { sizes = '100vw', cls = '', lazy = true, priority = false, w, h } = {}) {
  const m = src.match(/^(.*)-(\d+)\.webp$/);
  let srcset = '';
  if (m) {
    const widths = [500, 600, 700, 933, 1000, 1200, 1400, 2000].filter((x) => existsSync(`assets/img/${m[1].split('/').pop()}-${x}.webp`));
    srcset = widths.map((x) => `${m[1]}-${x}.webp ${x}w`).join(', ');
  }
  return `<img src="${esc(src)}"${srcset ? ` srcset="${srcset}" sizes="${sizes}"` : ''} alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''}${w ? ` width="${w}" height="${h}"` : ''}${lazy && !priority ? ' loading="lazy"' : ''}${priority ? ' fetchpriority="high"' : ''} decoding="async">`;
}

// Öffnungszeiten für Schema.org aus dem sichtbaren Text lesen ("Montag – Freitag", "12:00 – 18:00 Uhr")
const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const DAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function hoursSchema() {
  const out = [];
  for (const h of site.hours || []) {
    const t = String(h.time).match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
    if (!t) continue;
    const found = DAYS.filter((d) => h.days.includes(d));
    let days = found;
    if (found.length === 2 && /[–-]/.test(h.days)) days = DAYS.slice(DAYS.indexOf(found[0]), DAYS.indexOf(found[1]) + 1);
    if (!days.length) continue;
    out.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: days.map((d) => DAYS_EN[DAYS.indexOf(d)]), opens: t[1].padStart(5, '0'), closes: t[2].padStart(5, '0') });
  }
  return out;
}

const STORE_ID = `${ORIGIN}/#store`;
function baseSchema() {
  return [
    { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: site.brand, inLanguage: 'de-DE', publisher: { '@id': STORE_ID } },
    {
      '@type': 'ClothingStore',
      '@id': STORE_ID,
      name: site.brand,
      url: `${ORIGIN}/`,
      logo: `${ORIGIN}/assets/img/logo.png`,
      image: [`${ORIGIN}/assets/img/og.jpg`, abs(home.visit_image)],
      description: home.meta_description,
      telephone: site.phone_link,
      email: site.email,
      foundingDate: '2002',
      priceRange: '€€€',
      address: { '@type': 'PostalAddress', streetAddress: site.street, postalCode: site.zip, addressLocality: site.city, addressRegion: 'Berlin', addressCountry: 'DE' },
      hasMap: site.maps_link,
      openingHoursSpecification: hoursSchema(),
      sameAs: [site.instagram, site.facebook].filter(Boolean),
      areaServed: 'Berlin',
    },
  ];
}
const faqSchema = (faq) => ({
  '@type': 'FAQPage',
  mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});
const crumbSchema = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: ORIGIN + it.path })),
});

const phoneBtn = (label = 'Anrufen', cls = 'btn') =>
  `<a class="${cls}" href="tel:${esc(site.phone_link)}"${cls.includes('top-call') ? ` aria-label="Anrufen: ${esc(site.phone_display)}"` : ''}><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg><span>${esc(label)}</span></a>`;

function hoursList(cls = 'hours') {
  return `<dl class="${cls}">${(site.hours || []).map((h) => `<div><dt>${esc(h.days)}</dt><dd>${esc(h.time)}</dd></div>`).join('')}</dl>`;
}

function layout({ path, title, description, active, body, robots, schema = [] }) {
  const navLink = (href, label, key) =>
    `<a href="${href}"${active === key ? ' class="active" aria-current="page"' : ''}>${esc(label)}</a>`;
  const links = [...SERVICES.map((s) => navLink(s.path, s.nav, s.key)), navLink('/kontakt/', 'Kontakt', 'kontakt')].join('\n      ');
  const ld = robots ? '' : `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [...baseSchema(), ...schema] })}</script>`;
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
${robots ? `<meta name="robots" content="${robots}">` : ''}
<link rel="canonical" href="${ORIGIN}${path}">
<meta property="og:type" content="website">
<meta property="og:locale" content="de_DE">
<meta property="og:site_name" content="${esc(site.brand)}">
<meta property="og:title" content="${esc(title)}">
${description ? `<meta property="og:description" content="${esc(description)}">` : ''}
<meta property="og:url" content="${ORIGIN}${path}">
<meta property="og:image" content="${ORIGIN}/assets/img/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#f8f7f4">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/assets/img/favicon-96.png" type="image/png" sizes="96x96">
<link rel="icon" href="/assets/img/favicon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/poppins-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/style.css">
${ld}
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header class="top">
  <a class="logo" href="/" aria-label="Frau Kaschmir – zur Startseite"><img src="/assets/img/logo.png" width="296" height="172" alt="${esc(site.tagline_logo_alt)}"></a>
  <nav class="nav" id="menue" aria-label="Hauptmenü">
      ${links}
  </nav>
  <div class="top-actions">
    ${phoneBtn(site.phone_display, 'btn btn-small top-call')}
    <button class="burger" type="button" aria-expanded="false" aria-controls="menue"><span class="burger-lines" aria-hidden="true"></span><span class="burger-label">Menü</span></button>
  </div>
</header>
<main id="inhalt">
${body}
</main>
<footer class="foot">
  <div class="foot-grid">
    <div>
      <a class="foot-logo" href="/"><img src="/assets/img/logo.png" width="296" height="172" alt="${esc(site.tagline_logo_alt)}" loading="lazy"></a>
    </div>
    <div>
      <h2>Besuch</h2>
      <p>${esc(site.brand)}<br>${esc(site.street)}<br>${esc(site.zip)} ${esc(site.city)}-${esc(site.district)}</p>
      <p class="foot-hours-title">${esc(site.hours_title)}</p>
      ${hoursList('hours hours-small')}
    </div>
    <div>
      <h2>${esc(site.footer_nav_title)}</h2>
      <ul class="plain">
        <li><a href="/">Startseite</a></li>
        ${SERVICES.map((s) => `<li><a href="${s.path}">${esc(s.data.h1)}</a></li>`).join('\n        ')}
        <li><a href="/kontakt/">Kontakt &amp; Öffnungszeiten</a></li>
      </ul>
    </div>
    <div>
      <h2>Kontakt</h2>
      <ul class="plain">
        <li><a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a></li>
        <li><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></li>
        <li><a href="${esc(site.instagram)}" rel="noopener" target="_blank">Instagram</a> · <a href="${esc(site.facebook)}" rel="noopener" target="_blank">Facebook</a></li>
      </ul>
      <h2 class="foot-legal">${esc(site.footer_legal_title)}</h2>
      <ul class="plain">
        <li><a href="/impressum/">Impressum</a></li>
        <li><a href="/datenschutz/">Datenschutzerklärung</a></li>
      </ul>
    </div>
  </div>
  <p class="copy">© ${new Date().getFullYear()} ${esc(site.copyright)}</p>
</footer>
<script>
(function(){var b=document.querySelector('.burger'),n=document.getElementById('menue');if(!b||!n)return;
function set(o){b.setAttribute('aria-expanded',o);document.body.classList.toggle('menu-open',o);}
b.addEventListener('click',function(){set(b.getAttribute('aria-expanded')!=='true');});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&b.getAttribute('aria-expanded')==='true'){set(false);b.focus();}});
n.addEventListener('click',function(e){if(e.target.closest('a'))set(false);});})();
</script>
</body>
</html>
`;
}

function faqBlock(title, faq) {
  if (!faq || !faq.length) return '';
  return `<section class="faq" aria-labelledby="faq-titel">
  <h2 id="faq-titel">${esc(title)}</h2>
  <div class="faq-list">
  ${faq.map((f) => `<div class="faq-item"><h3>${esc(f.q)}</h3><p>${esc(f.a)}</p></div>`).join('\n  ')}
  </div>
</section>`;
}

function visitBlock(title, text, image, alt, headingTag = 'h2') {
  return `<section class="visit" id="besuch">
  <div class="visit-text">
    <${headingTag}>${esc(title)}</${headingTag}>
    ${text ? `<p class="lead">${esc(text)}</p>` : ''}
    <p class="addr"><strong>${esc(site.brand)}</strong><br>${esc(site.street)}<br>${esc(site.zip)} ${esc(site.city)}-${esc(site.district)}</p>
    <p class="hours-title">${esc(site.hours_title)}</p>
    ${hoursList()}
    <p class="contact-lines"><a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a><br><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
    <div class="btns">
      ${phoneBtn('Anrufen')}
      <a class="btn btn-ghost" href="${esc(site.maps_link)}" rel="noopener" target="_blank">Route in Google Maps</a>
    </div>
  </div>
  ${img(image, alt, { sizes: '(max-width: 900px) 100vw, 50vw', cls: 'visit-img' })}
</section>`;
}

function homePage() {
  const body = `
<section class="hero-title">
  <p class="eyebrow">${esc(home.eyebrow)}</p>
  <h1>${esc(home.headline)}</h1>
  <p class="intro">${esc(home.intro)}</p>
  <div class="btns center">
    ${phoneBtn('Anrufen: ' + site.phone_display)}
    <a class="btn btn-ghost" href="#besuch">Anfahrt &amp; Öffnungszeiten</a>
  </div>
</section>
<section class="band band-hero">
  ${img(home.hero_image, home.hero_image_alt, { priority: true, lazy: false, w: 2000, h: 1333 })}
  <div class="box box-right">
    <h2 class="box-title big">${esc(home.hero_box_title)}</h2>
    <p>${esc(home.hero_box_text)}</p>
    <a class="btn" href="${esc(home.hero_button_link)}">${esc(home.hero_button_text)}</a>
  </div>
</section>
<section class="offers">
  <h2 class="section-title">${esc(home.offers_title)}</h2>
  <div class="cards">
  ${home.offers.map((o) => `<article class="card">
    <a class="card-img" href="${esc(o.link)}" tabindex="-1" aria-hidden="true">${img(o.image, o.image_alt, { sizes: '(max-width: 900px) 100vw, 33vw' })}</a>
    <div class="card-body">
      <h3><a href="${esc(o.link)}">${esc(o.title)}</a></h3>
      <p>${esc(o.text)}</p>
      <a class="more" href="${esc(o.link)}">${esc(o.link_text)} <span aria-hidden="true">→</span></a>
    </div>
  </article>`).join('\n  ')}
  </div>
</section>
<section class="quality" id="qualitaet">
  ${img(home.quality_image, home.quality_image_alt, { sizes: '(max-width: 900px) 100vw, 50vw', cls: 'quality-img' })}
  <div class="quality-text">
    <h2>${esc(home.quality_title)}</h2>
    ${paras(home.quality_text)}
  </div>
</section>
${faqBlock(home.faq_title, home.faq)}
<section class="band band-service">
  ${img(home.service_image, home.service_image_alt, { w: 2000, h: 1333 })}
  <div class="box box-left">
    <h2 class="box-title">${esc(home.service_title)}</h2>
    <p>${esc(home.service_text)}</p>
    ${phoneBtn(home.service_button_text)}
  </div>
</section>
${visitBlock(home.visit_title, home.visit_text, home.visit_image, home.visit_image_alt)}`;
  return layout({ path: '/', title: home.meta_title, description: home.meta_description, active: 'home', body, schema: [faqSchema(home.faq)] });
}

function servicePage(s) {
  const d = s.data;
  const others = SERVICES.filter((x) => x.key !== s.key);
  const sections = d.sections.map((sec, i) => {
    const g = (d.gallery || [])[i];
    return `<section class="text-block${g ? ' with-img' : ''}">
    <div>
      <h2>${esc(sec.heading)}</h2>
      ${paras(sec.text)}
    </div>
    ${g ? img(g.image, g.image_alt, { sizes: '(max-width: 900px) 100vw, 40vw', cls: 'block-img' }) : ''}
  </section>`;
  }).join('\n');
  const body = `
<nav class="crumbs" aria-label="Brotkrumen"><a href="/">Startseite</a> <span aria-hidden="true">›</span> <span aria-current="page">${esc(d.h1)}</span></nav>
<section class="page-hero">
  <div class="page-hero-text">
    <p class="eyebrow">${esc(d.eyebrow)}</p>
    <h1>${esc(d.h1)}</h1>
    <p class="intro">${esc(d.intro)}</p>
    <div class="btns">
      ${phoneBtn('Anrufen: ' + site.phone_display)}
      <a class="btn btn-ghost" href="/kontakt/">Anfahrt &amp; Öffnungszeiten</a>
    </div>
  </div>
  ${img(d.image, d.image_alt, { priority: true, lazy: false, sizes: '(max-width: 900px) 100vw, 45vw', cls: 'page-hero-img' })}
</section>
<section class="facts" aria-label="Auf einen Blick">
  <dl>
  ${d.facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('\n  ')}
  </dl>
</section>
${d.steps && d.steps.length ? `<section class="steps">
  <h2>${esc(d.steps_title)}</h2>
  <ol>
  ${d.steps.map((st) => `<li>${esc(st.text)}</li>`).join('\n  ')}
  </ol>
</section>` : ''}
${sections}
${faqBlock('Häufige Fragen', d.faq)}
<section class="cta">
  <h2>${esc(d.cta_title)}</h2>
  <p>${esc(d.cta_text)}</p>
  <div class="btns center">
    ${phoneBtn('Anrufen: ' + site.phone_display)}
    <a class="btn btn-ghost" href="mailto:${esc(site.email)}">E-Mail schreiben</a>
  </div>
  <p class="cta-addr">${esc(site.brand)} · ${esc(site.street)} · ${esc(site.zip)} ${esc(site.city)}-${esc(site.district)}</p>
</section>
<section class="more-links">
  <h2>Mehr von Frau Kaschmir</h2>
  <ul>
    ${others.map((o) => `<li><a href="${o.path}">${esc(o.data.h1)}</a></li>`).join('\n    ')}
    <li><a href="/">Startseite</a></li>
  </ul>
</section>`;
  const service = {
    '@type': 'Service',
    name: d.h1,
    serviceType: s.type,
    description: d.meta_description,
    url: ORIGIN + s.path,
    provider: { '@id': STORE_ID },
    areaServed: { '@type': 'City', name: 'Berlin' },
  };
  if (d.price_min) {
    service.offers = { '@type': 'Offer', priceCurrency: 'EUR', priceSpecification: { '@type': 'PriceSpecification', priceCurrency: 'EUR', minPrice: Number(d.price_min), ...(d.price_max ? { maxPrice: Number(d.price_max) } : {}) } };
  }
  return layout({
    path: s.path, title: d.meta_title, description: d.meta_description, active: s.key, body,
    schema: [service, faqSchema(d.faq), crumbSchema([{ name: 'Startseite', path: '/' }, { name: d.h1, path: s.path }])],
  });
}

function kontaktPage() {
  const body = `
<nav class="crumbs" aria-label="Brotkrumen"><a href="/">Startseite</a> <span aria-hidden="true">›</span> <span aria-current="page">${esc(kontakt.title)}</span></nav>
<section class="contact-head">
  <h1>${esc(kontakt.title)}</h1>
  <p class="intro">${esc(kontakt.intro)}</p>
</section>
${visitBlock(kontakt.visit_title, '', kontakt.image, kontakt.image_alt)}
<section class="text-block narrow">
  <div>
    <h2>${esc(kontakt.post_title)}</h2>
    <p>${esc(kontakt.post_text)}</p>
    <p><a href="/kaschmir-reparatur-berlin/">Mehr zur Kaschmir-Reparatur <span aria-hidden="true">→</span></a></p>
  </div>
</section>`;
  return layout({
    path: '/kontakt/', title: kontakt.meta_title, description: kontakt.meta_description, active: 'kontakt', body,
    schema: [crumbSchema([{ name: 'Startseite', path: '/' }, { name: kontakt.title, path: '/kontakt/' }])],
  });
}

// "## Überschrift" und Absätze (Leerzeile), einfache Zeilenumbrüche bleiben erhalten.
function legalPage(path, data) {
  const html = data.body
    .split(/\n{2,}/)
    .map((block) =>
      block.startsWith('### ')
        ? `<h3>${esc(block.slice(4))}</h3>`
        : block.startsWith('## ')
        ? `<h2>${esc(block.slice(3))}</h2>`
        : `<p>${lines(block)}</p>`
    )
    .join('\n');
  const body = `<section class="legal"><h1>${esc(data.title)}</h1>\n${html}\n</section>`;
  return layout({ path, title: data.meta_title, description: '', active: '', body, robots: 'noindex' });
}

function write(path, html) {
  const dir = path === '/' ? 'dist' : `dist${path}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/index.html`, html);
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('assets', 'dist/assets', { recursive: true });
if (existsSync('assets/favicon.ico')) cpSync('assets/favicon.ico', 'dist/favicon.ico');

write('/', homePage());
for (const s of SERVICES) write(s.path, servicePage(s));
write('/kontakt/', kontaktPage());
write('/impressum/', legalPage('/impressum/', impressum));
write('/datenschutz/', legalPage('/datenschutz/', datenschutz));

writeFileSync(
  'dist/404.html',
  layout({ path: '/404.html', title: 'Seite nicht gefunden – Frau Kaschmir', description: '', active: '', robots: 'noindex',
    body: '<section class="legal"><h1>Seite nicht gefunden</h1><p>Diese Seite gibt es leider nicht. <a href="/">Zur Startseite</a></p></section>' })
);
const urls = ['/', ...SERVICES.map((s) => s.path), '/kontakt/'];
writeFileSync(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${ORIGIN}${u}</loc><lastmod>${TODAY}</lastmod></url>`).join('\n')}\n</urlset>\n`
);
writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
writeFileSync('dist/site.webmanifest', JSON.stringify({
  name: site.brand, short_name: site.brand, start_url: '/', display: 'browser', background_color: '#f8f7f4', theme_color: '#f8f7f4',
  icons: [{ src: '/assets/img/favicon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/img/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
}, null, 2));
if (existsSync('_headers')) cpSync('_headers', 'dist/_headers');
console.log('Build fertig: dist/ (' + urls.length + ' Seiten in der Sitemap)');
