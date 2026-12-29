// Erzeugt aus content/*.json die fertige statische Seite im Ordner dist/.
// Keine Abhängigkeiten. Cloudflare Pages: Build command "node build.mjs", Output "dist".
// Bauplan: content/_standard/*.json enthält Standardwerte. Leert Pages CMS ein Feld
// (oder fehlt es), wird der Standardwert genommen – so bricht die Seite nie.
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';

const ORIGIN = 'https://www.fraukaschmir.com';
const TODAY = new Date().toISOString().slice(0, 10);
const INDEXNOW_KEY = 'f4a9c2e871b34d509a6e1c82b7d40f3e';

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
// Interne Links in Texten: [Linktext](/zielseite/)
const links = (html) => html.replace(/\[([^\]]+)\]\((\/[a-z0-9\/-]*)\)/g, '<a class="inline-link" href="$2">$1</a>');
const paras = (s = '') => String(s).split(/\n{2,}/).map((p) => `<p>${links(lines(p))}</p>`).join('\n');
const abs = (u) => (u.startsWith('http') ? u : ORIGIN + u);

const site = read('site');
const home = read('home');
const kontakt = read('kontakt');
const enKontakt = read('en_kontakt');
const impressum = read('impressum');
const datenschutz = read('datenschutz');
const enHome = read('en_home');
const presse = read('presse');
const ueber = read('ueber-uns');

const SERVICES_PRIMARY = [
  { key: 'boutique', path: '/kaschmir-boutique-berlin/', enPath: '/en/cashmere-shop-berlin/', nav: 'Boutique', data: read('boutique'), type: 'Kaschmir-Boutique & Strickkollektion', areaAllDe: false },
  { key: 'mass', path: '/kaschmir-nach-mass/', enPath: '/en/custom-cashmere-berlin/', nav: 'Nach Maß', data: read('massanfertigung'), type: 'Maßanfertigung Kaschmirbekleidung', areaAllDe: false },
  { key: 'reparatur', path: '/kaschmir-reparatur-berlin/', enPath: '/en/cashmere-repair-berlin/', nav: 'Reparatur', data: { ...read('reparatur'), estimator: true }, type: 'Kaschmir- und Feinstrick-Reparatur', areaAllDe: true },
  { key: 'kinder', path: '/kaschmir-kinder-baby/', nav: 'Kinder & Baby', data: read('kinder'), type: 'Kaschmir für Kinder und Babys', areaAllDe: false },
];

const SERVICES_MORE = [
  { key: 'grosse', path: '/kaschmir-grosse-groessen/', nav: 'Große Größen & Curvy', data: read('grosse-groessen'), type: 'Kaschmirbekleidung in großen Größen, auch nach Maß', areaAllDe: false },
  { key: 'strickreparatur', path: '/strickpullover-reparatur-mottenloch/', nav: 'Strickreparatur & Mottenloch-Check', data: read('strickreparatur'), type: 'Strickpullover- und Feinstrick-Reparatur', areaAllDe: true },
  { key: 'cariaggi', path: '/cariaggi-kaschmir/', nav: 'Cariaggi-Kaschmir (Garn & Herkunft)', data: read('cariaggi'), type: 'Italienischer Cariaggi-Kaschmir', areaAllDe: true },
  { key: 'vicolo', path: '/vicolo-fiorito/', nav: 'Vicolo Fiorito (Label)', data: read('vicolo-fiorito'), type: 'Cashmere-Strickmode des Labels Vicolo Fiorito', areaAllDe: false },
  { key: 'pflege', path: '/kaschmir-pflege-waschen/', nav: 'Kaschmir waschen & Pflege', data: read('pflege'), type: 'Kaschmir-Pflegeberatung', areaAllDe: true },
];

const SERVICES_DE = [...SERVICES_PRIMARY, ...SERVICES_MORE];

const SERVICES_EN = [
  { key: 'en_shop', path: '/en/cashmere-shop-berlin/', dePath: '/kaschmir-boutique-berlin/', nav: 'Boutique', data: read('en_shop'), type: 'Cashmere Boutique Berlin', areaAllDe: false },
  { key: 'en_custom', path: '/en/custom-cashmere-berlin/', dePath: '/kaschmir-nach-mass/', nav: 'Custom Made', data: read('en_custom'), type: 'Custom Cashmere Knitwear', areaAllDe: false },
  { key: 'en_repair', path: '/en/cashmere-repair-berlin/', dePath: '/kaschmir-reparatur-berlin/', nav: 'Repair', data: read('en_repair'), type: 'Cashmere and Fine Knitwear Repair', areaAllDe: true },
];

// Hreflang-Paare (1:1 DE <-> EN)
const HREFLANG_PAIRS = [
  { de: '/', en: '/en/' },
  { de: '/kaschmir-boutique-berlin/', en: '/en/cashmere-shop-berlin/' },
  { de: '/kaschmir-nach-mass/', en: '/en/custom-cashmere-berlin/' },
  { de: '/kaschmir-reparatur-berlin/', en: '/en/cashmere-repair-berlin/' },
  { de: '/kontakt/', en: '/en/contact/' },
];

function hreflangPairFor(path) {
  return HREFLANG_PAIRS.find((p) => p.de === path || p.en === path) || null;
}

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

// Vorübergehende Schließzeit (content/site.json → closure, Daten JJJJ-MM-TT, "until" = letzter geschlossener Tag).
// Der Hinweis blendet sich nach "until" (Berliner Zeit) im Browser selbst aus, auch ohne neuen Build.
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const berlinToday = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const closure = site.closure && isDate(site.closure.from) && isDate(site.closure.until) && site.closure.until >= berlinToday ? site.closure : null;
function closureNote(lang, cls) {
  const text = closure && (lang === 'en' ? closure.text_en : closure.text);
  return text ? `<p class="${cls}" data-closed-until="${closure.until}">${esc(text)}</p>` : '';
}
const closureScript = closure
  ? `<script>(function(){var t=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});document.querySelectorAll('[data-closed-until]').forEach(function(e){if(t>e.getAttribute('data-closed-until'))e.remove();});})();</script>`
  : '';
const closureSchema = closure
  ? { specialOpeningHoursSpecification: [{ '@type': 'OpeningHoursSpecification', opens: '00:00', closes: '00:00', validFrom: closure.from, validThrough: closure.until }] }
  : {};

const EN_HOURS = [
  { days: 'Monday – Friday', time: '12:00 – 18:00' },
  { days: 'Saturday', time: '11:00 – 17:00' },
  { days: 'Sunday', time: 'Closed' },
];

const STORE_ID = `${ORIGIN}/#store`;
function baseSchema(lang = 'de') {
  const isEn = lang === 'en';
  return [
    {
      '@type': 'WebSite',
      '@id': `${ORIGIN}/${isEn ? 'en/' : ''}#website`,
      url: `${ORIGIN}/${isEn ? 'en/' : ''}`,
      name: site.brand,
      inLanguage: isEn ? 'en' : 'de-DE',
      publisher: { '@id': STORE_ID },
    },
    {
      '@type': ['ClothingStore', 'LocalBusiness'],
      '@id': STORE_ID,
      name: site.brand,
      url: `${ORIGIN}/`,
      logo: `${ORIGIN}/assets/img/logo.png`,
      image: [`${ORIGIN}/assets/img/og.jpg`, abs(home.visit_image)],
      description: isEn ? enHome.meta_description : home.meta_description,
      telephone: site.phone_link,
      email: site.email,
      foundingDate: '2002',
      founder: { '@type': 'Person', name: 'Maria Cristina Dezza' },
      priceRange: '€€€',
      address: { '@type': 'PostalAddress', streetAddress: site.street, postalCode: site.zip, addressLocality: site.city, addressRegion: 'Berlin', addressCountry: 'DE' },
      geo: { '@type': 'GeoCoordinates', latitude: 52.4859, longitude: 13.3531 },
      hasMap: site.maps_link,
      openingHoursSpecification: hoursSchema(),
      ...closureSchema,
      sameAs: [site.instagram, site.facebook].filter(Boolean),
      areaServed: [{ '@type': 'City', name: 'Berlin' }, { '@type': 'Country', name: 'DE' }],
      knowsLanguage: ['de', 'en', 'it'],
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

const phoneBtn = (label = 'Anrufen', cls = 'btn', lang = 'de') =>
  `<a class="${cls}" href="tel:${esc(site.phone_link)}"${cls.includes('top-call') ? ` aria-label="${lang === 'en' ? 'Call' : 'Anrufen'}: ${esc(site.phone_display)}"` : ''}><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg><span>${esc(label)}</span></a>`;

function hoursList(cls = 'hours', lang = 'de') {
  const list = lang === 'en' ? EN_HOURS : (site.hours || []);
  return `<dl class="${cls}">${list.map((h) => `<div><dt>${esc(h.days)}</dt><dd>${esc(h.time)}</dd></div>`).join('')}</dl>`;
}

// Interaktiver 3-Klick-Reparatur- & Rettungs-Check (DE & EN, reines HTML/JS ohne externe Abhängigkeiten)
function estimatorBlock(lang = 'de') {
  const isEn = lang === 'en';
  const cfg = isEn
    ? {
        title: '3-Click Knitwear Repair & Rescue Check',
        sub: 'Select fabric and damage type for an instant workshop estimate from Frau Kaschmir in Berlin.',
        s1: '1. Garment Material',
        mats: [
          { id: 'cashmere', label: '100% Pure Cashmere' },
          { id: 'blend', label: 'Cashmere Blend (Silk / Wool)' },
          { id: 'merino', label: 'Fine Merino / Luxury Wool Knit' },
        ],
        s2: '2. Type of Damage',
        dmgs: [
          { id: 'one_hole', label: 'Single moth hole', badge: 'Repairable at Frau Kaschmir', verdict: 'Ideal candidate for invisible hand-mending', cost: 'approx. €5 – €25', time: '1 – 2 weeks', tip: 'Do not pull loose threads. If moths were spotted recently, freeze the dry sweater in a sealed bag for 3–5 days before drop-off or shipping.' },
          { id: 'multi_hole', label: 'Several small moth holes', badge: 'Repairable at Frau Kaschmir', verdict: 'Worth rescuing – far below traditional reweaving minimums', cost: 'approx. €20 – €50 (extensive up to ~€100)', time: '1 – 2 weeks', tip: 'Traditional reweavers often charge €42–€48 per single hole. Mark all tiny holes gently with a contrasting thread or note before sending.' },
          { id: 'run', label: 'Dropped stitch / snag / run', badge: 'Repairable at Frau Kaschmir', verdict: 'Stitches can be secured and picked back up cleanly', cost: 'approx. €5 – €30', time: '1 – 2 weeks', tip: 'Never cut a pulled loop or snag! Cutting breaks the continuous yarn; leave the loop intact so our workshop can work it back into the knit.' },
          { id: 'seam', label: 'Open seam / cuff / worn edge', badge: 'Repairable at Frau Kaschmir', verdict: 'Clean restoration of cuffs, necklines, and knit seams', cost: 'approx. €10 – €45', time: '1 – 2 weeks', tip: 'If you still have the small pouch of spare yarn that came with your garment, include it – otherwise we match fine yarn from our stock.' },
          { id: 'shrunk', label: 'Shrunk after hot wash', badge: 'Honest Atelier Assessment', verdict: 'Slightly shrunk knitwear can relax; heavily felted wool cannot be reversed', cost: 'Home rescue or free honest check in-store', time: '30 min soak + flat drying', tip: 'Soak gently for 30 minutes in lukewarm water with mild hair conditioner, press water out in a towel without wringing, and reshape centimeter by centimeter while drying flat.' },
        ],
        cLabel: 'Estimated Cost',
        tLabel: 'Turnaround',
        wLabel: 'Drop-Off / Mail-In',
        wVal: 'Berlin-Schöneberg or Post (DE)',
        callBtn: 'Call +49 176 32638055',
        copyBtn: 'Copy Mail-In Address',
        copied: 'Copied: Frau Kaschmir, Belziger Straße 24, 10823 Berlin',
      }
    : {
        title: '3-Klick-Reparatur- & Rettungs-Check',
        sub: 'Wählen Sie Material und Schadensbild für eine sofortige Einschätzung aus dem Berliner Atelier von Frau Kaschmir.',
        s1: '1. Material Ihres Lieblingsstücks',
        mats: [
          { id: 'cashmere', label: '100 % Kaschmir' },
          { id: 'blend', label: 'Kaschmir-Mix (Seide / Wolle)' },
          { id: 'merino', label: 'Edler Feinstrick (Merino / Schurwolle)' },
        ],
        s2: '2. Was ist passiert?',
        dmgs: [
          { id: 'one_hole', label: 'Einzelnes Mottenloch', badge: 'Bei Frau Kaschmir rettbar', verdict: 'Sehr gut von Hand auszubessern – auch bei Fremdmarken', cost: 'meist 5 – 25 €', time: '1 – 2 Wochen', tip: 'Erste Hilfe: Nicht an Fäden ziehen. Bei frischem Mottenverdacht das trockene Stück vor Abgabe oder Versand 3–5 Tage im verschlossenen Beutel einfrieren.' },
          { id: 'multi_hole', label: 'Mehrere kleine Mottenlöcher', badge: 'Bei Frau Kaschmir rettbar', verdict: 'Lohnt sich – deutlich günstiger als klassische Kunststopferei-Mindestpreise', cost: 'meist 20 – 50 € (sehr großflächig bis ca. 100 €)', time: '1 – 2 Wochen', tip: 'Klassische Kunststopfereien starten oft erst bei 42–48 € pro einzelnem Loch. Legen Sie gern einen Zettel mit Hinweis auf alle entdeckten Stellen bei.' },
          { id: 'run', label: 'Laufmasche / gezogener Faden', badge: 'Bei Frau Kaschmir rettbar', verdict: 'Masche lässt sich sichern und sauber ins Strickbild zurückführen', cost: 'meist 5 – 30 €', time: '1 – 2 Wochen', tip: 'Wichtig: Einen gezogenen Faden auf keinen Fall abschneiden! Solange die Schlaufe intakt ist, können wir sie ohne neues Loch sichern.' },
          { id: 'seam', label: 'Bündchen / Naht / dünne Stelle', badge: 'Bei Frau Kaschmir rettbar', verdict: 'Sorgfältige Instandsetzung an Bündchen, Kragen, Naht oder Ellenbogen', cost: 'meist 10 – 45 €', time: '1 – 2 Wochen', tip: 'Falls Sie vom Kauf noch das kleine Tütchen mit Original-Ersatzgarn besitzen, geben Sie es gern mit ab.' },
          { id: 'shrunk', label: 'Beim Waschen eingelaufen', badge: 'Ehrliche Atelier-Einschätzung', verdict: 'Leicht eingegangen oft dehnbar – feste Verfilzung ist physikalisch nicht umkehrbar', cost: 'Selbst-Rettung zu Hause oder kurzer Blick im Laden', time: '30 Min. Bad + liegend trocknen', tip: 'Tipp: 30 Minuten in lauwarmem Wasser mit etwas milder Haarspülung entspannen, im Handtuch sanft ausdrücken (nie wringen!) und feucht Zentimeter für Zentimeter flach in Form ziehen.' },
        ],
        cLabel: 'Richtpreis',
        tLabel: 'Bearbeitungszeit',
        wLabel: 'Annahme',
        wVal: 'Laden Schöneberg & Postversand DE',
        callBtn: 'Jetzt anrufen: ' + site.phone_display,
        copyBtn: 'Postadresse kopieren',
        copied: 'Kopiert: Frau Kaschmir, Belziger Straße 24, 10823 Berlin',
      };

  const d0 = cfg.dmgs[0];
  return `<section class="estimator" id="reparatur-check" aria-labelledby="est-titel">
  <div class="est-box">
    <div class="est-head">
      <h2 id="est-titel">${esc(cfg.title)}</h2>
      <p>${esc(cfg.sub)}</p>
    </div>
    <div class="est-step">
      <span class="est-label">${esc(cfg.s1)}</span>
      <div class="est-opts" role="group" aria-label="${esc(cfg.s1)}">
        ${cfg.mats.map((m, i) => `<button type="button" class="est-opt" data-est-mat="${m.id}" aria-pressed="${i === 0 ? 'true' : 'false'}">${esc(m.label)}</button>`).join('')}
      </div>
    </div>
    <div class="est-step">
      <span class="est-label">${esc(cfg.s2)}</span>
      <div class="est-opts" role="group" aria-label="${esc(cfg.s2)}">
        ${cfg.dmgs.map((d, i) => `<button type="button" class="est-opt" data-est-dmg="${d.id}" aria-pressed="${i === 0 ? 'true' : 'false'}">${esc(d.label)}</button>`).join('')}
      </div>
    </div>
    <div class="est-result" aria-live="polite">
      <span class="est-badge" id="est-badge">${esc(d0.badge)}</span>
      <div class="est-verdict" id="est-verdict">${esc(d0.verdict)}</div>
      <dl class="est-meta">
        <div><dt>${esc(cfg.cLabel)}</dt><dd id="est-cost">${esc(d0.cost)}</dd></div>
        <div><dt>${esc(cfg.tLabel)}</dt><dd id="est-time">${esc(d0.time)}</dd></div>
        <div><dt>${esc(cfg.wLabel)}</dt><dd>${esc(cfg.wVal)}</dd></div>
      </dl>
      <p class="est-tip" id="est-tip">${esc(d0.tip)}</p>
      <div class="btns">
        ${phoneBtn(cfg.callBtn, 'btn', lang)}
        <button type="button" class="btn btn-ghost" id="est-copy">${esc(cfg.copyBtn)}</button>
        <span class="est-copy-msg" id="est-msg" aria-live="polite"></span>
      </div>
    </div>
  </div>
  <script>
  (function(){
    var DATA=${JSON.stringify(Object.fromEntries(cfg.dmgs.map((d) => [d.id, d])))};
    var COPIED=${JSON.stringify(cfg.copied)};
    var box=document.getElementById('reparatur-check');if(!box)return;
    box.addEventListener('click',function(e){
      var bm=e.target.closest('[data-est-mat]');
      if(bm){box.querySelectorAll('[data-est-mat]').forEach(function(b){b.setAttribute('aria-pressed',b===bm?'true':'false');});return;}
      var bd=e.target.closest('[data-est-dmg]');
      if(bd){
        box.querySelectorAll('[data-est-dmg]').forEach(function(b){b.setAttribute('aria-pressed',b===bd?'true':'false');});
        var d=DATA[bd.getAttribute('data-est-dmg')];if(!d)return;
        document.getElementById('est-badge').textContent=d.badge;
        document.getElementById('est-verdict').textContent=d.verdict;
        document.getElementById('est-cost').textContent=d.cost;
        document.getElementById('est-time').textContent=d.time;
        document.getElementById('est-tip').textContent=d.tip;
      }
      if(e.target.closest('#est-copy')&&navigator.clipboard){
        navigator.clipboard.writeText('Frau Kaschmir, Belziger Straße 24, 10823 Berlin');
        document.getElementById('est-msg').textContent=COPIED;
      }
    });
  })();
  </script>
</section>`;
}

function layout({ path, title, description, active, body, robots, schema = [], lang = 'de' }) {
  const isEn = lang === 'en';
  const navLink = (href, label, key) =>
    `<a href="${href}"${active === key ? ' class="active" aria-current="page"' : ''}>${esc(label)}</a>`;

  let navHtml = '';
  if (isEn) {
    navHtml = [
      ...SERVICES_EN.map((s) => navLink(s.path, s.nav, s.key)),
      navLink('/en/contact/', 'Contact', 'en_kontakt'),
    ].join('\n      ');
  } else {
    const moreActive = active === 'ueber' || SERVICES_MORE.some((s) => s.key === active);
    const dropItems = [navLink('/ueber-uns/', 'Über uns & Geschichte', 'ueber'), ...SERVICES_MORE.map((s) => navLink(s.path, s.nav, s.key))].join('\n          ');
    navHtml = [
      ...SERVICES_PRIMARY.map((s) => navLink(s.path, s.nav, s.key)),
      `<div class="nav-drop">
        <button type="button" class="nav-drop-btn${moreActive ? ' active' : ''}" aria-expanded="false"><span>Mehr</span><span class="nav-drop-caret" aria-hidden="true">▾</span></button>
        <div class="nav-drop-menu">
          ${dropItems}
        </div>
      </div>`,
      navLink('/kontakt/', 'Kontakt', 'kontakt'),
    ].join('\n      ');
  }

  const pair = hreflangPairFor(path);
  const switchHref = pair ? (isEn ? pair.de : pair.en) : (isEn ? '/' : '/en/');
  const switchLabel = isEn ? 'DE' : 'EN';
  const switchTitle = isEn ? 'Auf Deutsch ansehen' : 'View in English';

  const hreflangTags = pair
    ? `\n<link rel="alternate" hreflang="de" href="${ORIGIN}${pair.de}">\n<link rel="alternate" hreflang="en" href="${ORIGIN}${pair.en}">\n<link rel="alternate" hreflang="x-default" href="${ORIGIN}${pair.de}">`
    : '';

  const robotsMeta = robots
    ? `<meta name="robots" content="${robots}">`
    : `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">`;

  const ld = robots ? '' : `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [...baseSchema(lang), ...schema] })}</script>`;

  const footerLinks = isEn
    ? [
        `<li><a href="/en/">Home (EN)</a></li>`,
        ...SERVICES_EN.map((s) => `<li><a href="${s.path}">${esc(s.data.h1)}</a></li>`),
        `<li><a href="/en/contact/">Contact &amp; Opening Hours</a></li>`,
        `<li><a href="/">Deutsche Version</a></li>`,
      ].join('\n        ')
    : [
        `<li><a href="/">Startseite</a></li>`,
        `<li><a href="/ueber-uns/">Über uns &amp; Geschichte</a></li>`,
        ...SERVICES_DE.map((s) => `<li><a href="${s.path}">${esc(s.data.h1)}</a></li>`),
        `<li><a href="/kontakt/">Kontakt &amp; Öffnungszeiten</a></li>`,
        `<li><a href="/en/">English Overview</a></li>`,
      ].join('\n        ');

  return `<!doctype html>
<html lang="${isEn ? 'en' : 'de'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
${robotsMeta}
<link rel="canonical" href="${ORIGIN}${path}">${hreflangTags}
<meta property="og:type" content="website">
<meta property="og:locale" content="${isEn ? 'en_US' : 'de_DE'}">
<meta property="og:site_name" content="${esc(site.brand)}">
<meta property="og:title" content="${esc(title)}">
${description ? `<meta property="og:description" content="${esc(description)}">` : ''}
<meta property="og:url" content="${ORIGIN}${path}">
<meta property="og:image" content="${ORIGIN}/assets/img/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
${description ? `<meta name="twitter:description" content="${esc(description)}">` : ''}
<meta name="twitter:image" content="${ORIGIN}/assets/img/og.jpg">
<meta name="theme-color" content="#f8f7f4">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/assets/img/favicon-48.png" type="image/png" sizes="48x48">
<link rel="icon" href="/assets/img/favicon-96.png" type="image/png" sizes="96x96">
<link rel="icon" href="/assets/img/favicon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/poppins-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/style.css">
${ld}
</head>
<body>
<a class="skip" href="#inhalt">${isEn ? 'Skip to content' : 'Zum Inhalt springen'}</a>
<header class="top">
  <a class="logo" href="${isEn ? '/en/' : '/'}" aria-label="${esc(site.brand)} – ${isEn ? 'Home' : 'zur Startseite'}"><img src="/assets/img/logo.png" width="296" height="172" alt="${esc(site.tagline_logo_alt)}"></a>
  <nav class="nav" id="menue" aria-label="${isEn ? 'Main navigation' : 'Hauptmenü'}">
      ${navHtml}
  </nav>
  <div class="top-actions">
    <a class="lang-link" href="${switchHref}" hreflang="${isEn ? 'de' : 'en'}" aria-label="${switchTitle}" title="${switchTitle}">${switchLabel}</a>
    ${phoneBtn(site.phone_display, 'btn btn-small top-call', lang)}
    <button class="burger" type="button" aria-expanded="false" aria-controls="menue"><span class="burger-lines" aria-hidden="true"></span><span class="burger-label">${isEn ? 'Menu' : 'Menü'}</span></button>
  </div>
</header>
${closureNote(lang, 'closure-bar')}
<main id="inhalt">
${body}
</main>
<footer class="foot">
  <div class="foot-grid">
    <div>
      <a class="foot-logo" href="${isEn ? '/en/' : '/'}"><img src="/assets/img/logo.png" width="296" height="172" alt="${esc(site.tagline_logo_alt)}" loading="lazy"></a>
    </div>
    <div>
      <h2>${isEn ? 'Visit Boutique' : 'Besuch'}</h2>
      <p>${esc(site.brand)}<br>${esc(site.street)}<br>${esc(site.zip)} ${esc(site.city)}-${esc(site.district)}</p>
      <p class="foot-hours-title">${isEn ? 'Opening Hours (Winter)' : esc(site.hours_title)}</p>
      ${closureNote(lang, 'closure-note')}
      ${hoursList('hours hours-small', lang)}
    </div>
    <div>
      <h2>${esc(site.footer_nav_title)}</h2>
      <ul class="plain">
        ${footerLinks}
      </ul>
    </div>
    <div>
      <h2>${isEn ? 'Contact' : 'Kontakt'}</h2>
      <ul class="plain">
        <li><a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a></li>
        <li><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></li>
        <li><a href="${esc(site.instagram)}" rel="noopener" target="_blank">Instagram</a> · <a href="${esc(site.facebook)}" rel="noopener" target="_blank">Facebook</a></li>
      </ul>
      <h2 class="foot-legal">${isEn ? 'Legal' : esc(site.footer_legal_title)}</h2>
      <ul class="plain">
        <li><a href="/impressum/">${isEn ? 'Imprint (Impressum)' : 'Impressum'}</a></li>
        <li><a href="/datenschutz/">${isEn ? 'Privacy Policy' : 'Datenschutzerklärung'}</a></li>
      </ul>
    </div>
  </div>
  <p class="copy">© ${new Date().getFullYear()} ${esc(isEn ? 'Frau Kaschmir · 100% Italian Cashmere in Berlin since 2002' : site.copyright)}</p>
</footer>
${closureScript}
<script>
(function(){
  var b=document.querySelector('.burger'),n=document.getElementById('menue');
  var drops=document.querySelectorAll('.nav-drop');
  function closeDrops(){drops.forEach(function(d){d.classList.remove('open');var btn=d.querySelector('.nav-drop-btn');if(btn)btn.setAttribute('aria-expanded','false');});}
  drops.forEach(function(d){
    var btn=d.querySelector('.nav-drop-btn');if(!btn)return;
    btn.addEventListener('click',function(e){
      e.stopPropagation();
      var open=!d.classList.contains('open');
      closeDrops();
      if(open){d.classList.add('open');btn.setAttribute('aria-expanded','true');}
    });
  });
  document.addEventListener('click',function(e){if(!e.target.closest('.nav-drop'))closeDrops();});
  if(!b||!n)return;
  function set(o){b.setAttribute('aria-expanded',o);document.body.classList.toggle('menu-open',o);if(!o)closeDrops();}
  b.addEventListener('click',function(){set(b.getAttribute('aria-expanded')!=='true');});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'){closeDrops();if(b.getAttribute('aria-expanded')==='true'){set(false);b.focus();}}});
  n.addEventListener('click',function(e){if(e.target.closest('a'))set(false);});
})();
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

// Vergleichstabelle (optional, Feld "compare")
function compareBlock(c) {
  if (!c || !c.rows || !c.rows.length) return '';
  return `<section class="compare" aria-labelledby="vergleich-titel">
  <h2 id="vergleich-titel">${esc(c.title)}</h2>
  <table>
    <thead><tr><td></td><th scope="col">${esc(c.col_a)}</th><th scope="col">${esc(c.col_b)}</th></tr></thead>
    <tbody>
    ${c.rows.map((r) => `<tr><th scope="row">${esc(r.label)}</th><td data-col="${esc(c.col_a)}">${esc(r.a)}</td><td data-col="${esc(c.col_b)}">${esc(r.b)}</td></tr>`).join('\n    ')}
    </tbody>
  </table>
</section>`;
}

function visitBlock(title, text, image, alt, headingTag = 'h2', lang = 'de') {
  const isEn = lang === 'en';
  return `<section class="visit" id="besuch">
  <div class="visit-text">
    <${headingTag}>${esc(title)}</${headingTag}>
    ${text ? `<p class="lead">${esc(text)}</p>` : ''}
    <p class="addr"><strong>${esc(site.brand)}</strong><br>${esc(site.street)}<br>${esc(site.zip)} ${esc(site.city)}-${esc(site.district)}</p>
    <p class="hours-title">${isEn ? 'Opening Hours (Winter)' : esc(site.hours_title)}</p>
    ${closureNote(lang, 'closure-note')}
    ${hoursList('hours', lang)}
    <p class="contact-lines"><a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a><br><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
    <div class="btns">
      ${phoneBtn(isEn ? 'Call Boutique' : 'Anrufen', 'btn', lang)}
      <a class="btn btn-ghost" href="${esc(site.maps_link)}" rel="noopener" target="_blank">${isEn ? 'Directions in Google Maps' : 'Route in Google Maps'}</a>
    </div>
  </div>
  ${img(image, alt, { sizes: '(max-width: 900px) 100vw, 50vw', cls: 'visit-img' })}
</section>`;
}

// Zeitungsausschnitt: Presse-Hinweis im Zeitungsstil, Klick führt zum Originalartikel
function clippingBlock(image, alt) {
  const p = presse;
  return `<section class="clipping" aria-label="Presse">
  <article class="clip">
    <header class="clip-mast"><span>${esc(p.kicker)} · ${esc(p.magazine)}</span><span>${esc(p.issue)}</span></header>
    ${img(image || p.image, alt || p.image_alt, { sizes: '(max-width: 700px) 100vw, 220px', cls: 'clip-img' })}
    <div class="clip-body">
      <p class="clip-section">${esc(p.section)}</p>
      <h3><a class="clip-link" href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.headline)}</a></h3>
      <p class="clip-teaser">${esc(p.teaser)}</p>
      <p class="clip-more">${esc(p.link_text)} <span aria-hidden="true">↗</span></p>
    </div>
  </article>
</section>`;
}

function ueberUnsPage() {
  const d = ueber;
  const path = '/ueber-uns/';
  const sections = d.sections.map((sec, i) => {
    const has = !!(sec.image && sec.image.trim());
    return `<section class="text-block about-block${has ? ' with-img' : ' about-note'}">
    <div>
      <h2>${esc(sec.heading)}</h2>
      ${paras(sec.text)}
    </div>
    ${has ? img(sec.image, sec.image_alt, { sizes: '(max-width: 900px) 100vw, 40vw', cls: 'block-img' }) : ''}
  </section>`;
  }).join('\n');
  const body = `
<nav class="crumbs" aria-label="Brotkrumen"><a href="/">Startseite</a> <span aria-hidden="true">›</span> <span aria-current="page">Über uns &amp; Geschichte</span></nav>
<section class="page-hero">
  <div class="page-hero-text">
    <p class="eyebrow">${esc(d.eyebrow)}</p>
    <h1>${esc(d.h1)}</h1>
    <p class="intro">${esc(d.intro)}</p>
    <div class="btns">
      ${phoneBtn('Anrufen: ' + site.phone_display, 'btn')}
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
${compareBlock(d.compare)}
${sections}
${clippingBlock('/assets/img/cristina-dezza-hellblau-pullover-1200.webp', 'Cristina Dezza mit hellblauem Kaschmirpullover, porträtiert im Magazin meinKiez Schöneberg')}
${faqBlock(d.faq_title, d.faq)}
${visitBlock(d.visit_title, d.visit_text, d.visit_image, d.visit_image_alt, 'h2')}
<section class="cta">
  <h2>${esc(d.cta_title)}</h2>
  <p>${esc(d.cta_text)}</p>
  <div class="btns center">
    ${phoneBtn('Anrufen: ' + site.phone_display, 'btn')}
    <a class="btn btn-ghost" href="mailto:${esc(site.email)}">E-Mail schreiben</a>
  </div>
</section>
<section class="more-links">
  <h2>Mehr von Frau Kaschmir</h2>
  <ul>
    ${SERVICES_PRIMARY.map((o) => `<li><a href="${o.path}">${esc(o.data.h1)}</a></li>`).join('\n    ')}
    <li><a href="/kaschmir-pflege-waschen/">${esc(read('pflege').h1)}</a></li>
    <li><a href="/">Startseite</a></li>
  </ul>
</section>`;
  const about = {
    '@type': 'AboutPage',
    '@id': `${ORIGIN}${path}#about`,
    url: ORIGIN + path,
    name: d.h1,
    about: { '@id': STORE_ID },
    mentions: {
      '@type': 'NewsArticle',
      headline: presse.headline,
      url: presse.link,
      about: { '@type': 'Person', name: 'Maria Cristina Dezza' },
      publisher: { '@type': 'Organization', name: 'meinKiez', url: 'https://www.mein-kiez.de' },
    },
  };
  return layout({
    path, title: d.meta_title, description: d.meta_description, active: 'ueber', body,
    schema: [about, faqSchema(d.faq), crumbSchema([{ name: 'Startseite', path: '/' }, { name: 'Über uns & Geschichte', path }])],
  });
}

function renderHomePage(d, lang = 'de') {
  const isEn = lang === 'en';
  const path = isEn ? '/en/' : '/';
  const extraLinks = isEn
    ? ''
    : `<section class="more-links">
  <h2>Wissen, Pflege &amp; Spezialthemen</h2>
  <ul>
    ${SERVICES_MORE.map((s) => `<li><a href="${s.path}">${esc(s.data.h1)}</a></li>`).join('\n    ')}
    <li><a href="/kaschmir-kinder-baby/">${esc(read('kinder').h1)}</a></li>
  </ul>
</section>`;
  const body = `
<section class="hero-title">
  <p class="eyebrow">${esc(d.eyebrow)}</p>
  <h1>${esc(d.headline)}</h1>
  <p class="intro">${esc(d.intro)}</p>
  <div class="btns center">
    ${phoneBtn((isEn ? 'Call: ' : 'Anrufen: ') + site.phone_display, 'btn', lang)}
    <a class="btn btn-ghost" href="#besuch">${isEn ? 'Directions & Opening Hours' : 'Anfahrt & Öffnungszeiten'}</a>
  </div>
</section>
<section class="band band-hero">
  ${img(d.hero_image, d.hero_image_alt, { priority: true, lazy: false, w: 2000, h: 1333 })}
  <div class="box box-right">
    <h2 class="box-title big">${esc(d.hero_box_title)}</h2>
    <p>${esc(d.hero_box_text)}</p>
    <a class="btn" href="${esc(d.hero_button_link)}">${esc(d.hero_button_text)}</a>
  </div>
</section>
<section class="offers">
  <h2 class="section-title">${esc(d.offers_title)}</h2>
  <div class="cards">
  ${d.offers.map((o) => `<article class="card">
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
  ${img(d.quality_image, d.quality_image_alt, { sizes: '(max-width: 900px) 100vw, 50vw', cls: 'quality-img' })}
  <div class="quality-text">
    <h2>${esc(d.quality_title)}</h2>
    ${paras(d.quality_text)}
  </div>
</section>
${isEn ? '' : `<section class="quality story" id="geschichte">
  <div class="quality-text">
    <p class="eyebrow">Über uns</p>
    <h2>${esc(d.story_title)}</h2>
    <p>${esc(d.story_text)}</p>
    <a class="btn" href="${esc(d.story_button_link)}">${esc(d.story_button_text)}</a>
  </div>
  ${img(d.story_image, d.story_image_alt, { sizes: '(max-width: 900px) 100vw, 50vw', cls: 'quality-img story-img' })}
</section>
${clippingBlock()}`}
${faqBlock(d.faq_title, d.faq)}
<section class="band band-service">
  ${img(d.service_image, d.service_image_alt, { w: 2000, h: 1333 })}
  <div class="box box-left">
    <h2 class="box-title">${esc(d.service_title)}</h2>
    <p>${esc(d.service_text)}</p>
    ${phoneBtn(d.service_button_text, 'btn', lang)}
  </div>
</section>
${visitBlock(d.visit_title, d.visit_text, d.visit_image, d.visit_image_alt, 'h2', lang)}
${extraLinks}`;
  return layout({ path, title: d.meta_title, description: d.meta_description, active: 'home', body, schema: [faqSchema(d.faq)], lang });
}

function servicePage(s, allPool, lang = 'de') {
  const isEn = lang === 'en';
  const d = s.data;
  const others = allPool.filter((x) => x.key !== s.key);
  const homePath = isEn ? '/en/' : '/';
  const homeName = isEn ? 'Home' : 'Startseite';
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
<nav class="crumbs" aria-label="${isEn ? 'Breadcrumbs' : 'Brotkrumen'}"><a href="${homePath}">${homeName}</a> <span aria-hidden="true">›</span> <span aria-current="page">${esc(d.h1)}</span></nav>
<section class="page-hero">
  <div class="page-hero-text">
    <p class="eyebrow">${esc(d.eyebrow)}</p>
    <h1>${esc(d.h1)}</h1>
    <p class="intro">${esc(d.intro)}</p>
    <div class="btns">
      ${phoneBtn((isEn ? 'Call: ' : 'Anrufen: ') + site.phone_display, 'btn', lang)}
      <a class="btn btn-ghost" href="${isEn ? '/en/contact/' : '/kontakt/'}">${isEn ? 'Store & Opening Hours' : 'Anfahrt & Öffnungszeiten'}</a>
    </div>
  </div>
  ${img(d.image, d.image_alt, { priority: true, lazy: false, sizes: '(max-width: 900px) 100vw, 45vw', cls: 'page-hero-img' })}
</section>
<section class="facts" aria-label="${isEn ? 'At a glance' : 'Auf einen Blick'}">
  <dl>
  ${d.facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('\n  ')}
  </dl>
</section>
${d.estimator ? estimatorBlock(lang) : ''}
${d.steps && d.steps.length ? `<section class="steps">
  <h2>${esc(d.steps_title)}</h2>
  <ol>
  ${d.steps.map((st) => `<li>${esc(st.text)}</li>`).join('\n  ')}
  </ol>
</section>` : ''}
${compareBlock(d.compare)}
${sections}
${faqBlock(isEn ? 'Frequently Asked Questions' : 'Häufige Fragen', d.faq)}
<section class="cta">
  <h2>${esc(d.cta_title)}</h2>
  <p>${esc(d.cta_text)}</p>
  <div class="btns center">
    ${phoneBtn((isEn ? 'Call: ' : 'Anrufen: ') + site.phone_display, 'btn', lang)}
    <a class="btn btn-ghost" href="mailto:${esc(site.email)}">${isEn ? 'Send Email' : 'E-Mail schreiben'}</a>
  </div>
  <p class="cta-addr">${esc(site.brand)} · ${esc(site.street)} · ${esc(site.zip)} ${esc(site.city)}-${esc(site.district)}</p>
</section>
<section class="more-links">
  <h2>${isEn ? 'More from Frau Kaschmir' : 'Mehr von Frau Kaschmir'}</h2>
  <ul>
    ${others.map((o) => `<li><a href="${o.path}">${esc(o.data.h1)}</a></li>`).join('\n    ')}
    <li><a href="${homePath}">${homeName}</a></li>
  </ul>
</section>`;
  const service = {
    '@type': 'Service',
    name: d.h1,
    serviceType: s.type,
    description: d.meta_description,
    url: ORIGIN + s.path,
    provider: { '@id': STORE_ID },
    areaServed: s.areaAllDe
      ? [{ '@type': 'City', name: 'Berlin' }, { '@type': 'Country', name: 'DE' }]
      : { '@type': 'City', name: 'Berlin' },
  };
  if (d.price_min) {
    service.offers = { '@type': 'Offer', priceCurrency: 'EUR', priceSpecification: { '@type': 'PriceSpecification', priceCurrency: 'EUR', minPrice: Number(d.price_min), ...(d.price_max ? { maxPrice: Number(d.price_max) } : {}) } };
  }
  return layout({
    path: s.path, title: d.meta_title, description: d.meta_description, active: s.key, body, lang,
    schema: [service, ...(d.faq && d.faq.length ? [faqSchema(d.faq)] : []), crumbSchema([{ name: homeName, path: homePath }, { name: d.h1, path: s.path }])],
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
    <p><a href="/kaschmir-reparatur-berlin/">Mehr zur Kaschmir-Reparatur <span aria-hidden="true">→</span></a> · <a href="/strickpullover-reparatur-mottenloch/">Zum 3-Klick-Reparatur-Check <span aria-hidden="true">→</span></a></p>
  </div>
</section>`;
  return layout({
    path: '/kontakt/', title: kontakt.meta_title, description: kontakt.meta_description, active: 'kontakt', body,
    schema: [crumbSchema([{ name: 'Startseite', path: '/' }, { name: kontakt.title, path: '/kontakt/' }])],
  });
}

function enKontaktPage() {
  const body = `
<nav class="crumbs" aria-label="Breadcrumbs"><a href="/en/">Home</a> <span aria-hidden="true">›</span> <span aria-current="page">${esc(enKontakt.title)}</span></nav>
<section class="contact-head">
  <h1>${esc(enKontakt.title)}</h1>
  <p class="intro">${esc(enKontakt.intro)}</p>
</section>
${visitBlock(enKontakt.visit_title, '', enKontakt.image, enKontakt.image_alt, 'h2', 'en')}
<section class="text-block narrow">
  <div>
    <h2>${esc(enKontakt.post_title)}</h2>
    <p>${esc(enKontakt.post_text)}</p>
    <p><a href="/en/cashmere-repair-berlin/">Cashmere &amp; Knitwear Repair &amp; Estimator <span aria-hidden="true">→</span></a> · <a href="/en/custom-cashmere-berlin/">Custom Cashmere Made to Measure <span aria-hidden="true">→</span></a></p>
  </div>
</section>`;
  return layout({
    path: '/en/contact/', title: enKontakt.meta_title, description: enKontakt.meta_description, active: 'en_kontakt', body, lang: 'en',
    schema: [crumbSchema([{ name: 'Home', path: '/en/' }, { name: enKontakt.title, path: '/en/contact/' }])],
  });
}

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

// DE Pages
write('/', renderHomePage(home, 'de'));
for (const s of SERVICES_DE) write(s.path, servicePage(s, SERVICES_DE, 'de'));
write('/ueber-uns/', ueberUnsPage());
write('/kontakt/', kontaktPage());
write('/impressum/', legalPage('/impressum/', impressum));
write('/datenschutz/', legalPage('/datenschutz/', datenschutz));

// EN Pages
write('/en/', renderHomePage(enHome, 'en'));
for (const s of SERVICES_EN) write(s.path, servicePage(s, SERVICES_EN, 'en'));
write('/en/contact/', enKontaktPage());

writeFileSync(
  'dist/404.html',
  layout({ path: '/404.html', title: 'Seite nicht gefunden – Frau Kaschmir', description: '', active: '', robots: 'noindex',
    body: '<section class="legal"><h1>Seite nicht gefunden</h1><p>Diese Seite gibt es leider nicht. <a href="/">Zur Startseite</a> · <a href="/en/">English Home</a></p></section>' })
);

const urls = [
  '/',
  ...SERVICES_DE.map((s) => s.path),
  '/ueber-uns/',
  '/kontakt/',
  '/en/',
  ...SERVICES_EN.map((s) => s.path),
  '/en/contact/',
];

function sitemapEntry(u) {
  const pair = hreflangPairFor(u);
  const links = pair
    ? `\n    <xhtml:link rel="alternate" hreflang="de" href="${ORIGIN}${pair.de}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}${pair.en}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${pair.de}"/>`
    : '';
  return `  <url>\n    <loc>${ORIGIN}${u}</loc>\n    <lastmod>${TODAY}</lastmod>${links}\n  </url>`;
}

writeFileSync(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map(sitemapEntry).join('\n')}\n</urlset>\n`
);
writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
writeFileSync(`dist/${INDEXNOW_KEY}.txt`, `${INDEXNOW_KEY}\n`);
writeFileSync('dist/site.webmanifest', JSON.stringify({
  name: site.brand, short_name: site.brand, start_url: '/', display: 'browser', background_color: '#f8f7f4', theme_color: '#f8f7f4',
  icons: [{ src: '/assets/img/favicon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/img/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
}, null, 2));
if (existsSync('_headers')) cpSync('_headers', 'dist/_headers');
console.log('Build fertig: dist/ (' + urls.length + ' indexierbare Seiten in der Sitemap + IndexNow Key)');
