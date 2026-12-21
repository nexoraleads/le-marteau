import { esc, editionByline, photoPath, safeUrl, storyDate, storyKind } from '../site/journal.mjs';

export const origin = 'https://lemarteaurdc.com';
export const publisher = 'LE MARTEAU';
export const absolute = path => new URL(path, origin).href;
const organizationId = absolute('/#organisation');
const websiteId = absolute('/#site');
const thumb = {path:'/thumb.jpg', width:1200, height:630, alt:'LE MARTEAU – Frapper juste. Informer vrai.'};
const types = {news:'NewsArticle', opinion:'OpinionNewsArticle', promotion:'Article', verification:'Article'};
const locales = {fr:'fr_CD', de:'de_DE'};

const identity = [
  {
    '@type':'NewsMediaOrganization', '@id':organizationId, name:publisher, url:absolute('/'),
    logo:{'@type':'ImageObject', url:absolute('/logo.jpg'), width:720, height:480},
    email:'info@lemarteaurdc.com',
    parentOrganization:{
      '@type':'Organization', name:'RIDR e.V.',
      legalName:'REGROUPMENT D’INTEGRATION POUR LE DEVELOPPEMENT RURAL DÜSSELDORF e.V.',
      address:{'@type':'PostalAddress', streetAddress:'Wiesbadener Straße 102', postalCode:'47138', addressLocality:'Duisburg', addressCountry:'DE'},
    },
    publishingPrinciples:absolute('/impressum'),
    ethicsPolicy:absolute('/#editorial'),
    correctionsPolicy:absolute('/#editorial'),
  },
  {
    '@type':'WebSite', '@id':websiteId, name:publisher, url:absolute('/'),
    inLanguage:['fr', 'de'], publisher:{'@id':organizationId},
  },
];

function description(text) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (value.length <= 160) return value;
  return value.slice(0, 157).replace(/\s+\S*$/, '') + '…';
}

function author(a) {
  const name = a.auteur || editionByline;
  if (name === 'KDS Éditions / LE MARTEAU') {
    return [{ '@type':'Organization', name:'KDS Éditions' }, { '@id':organizationId }];
  }
  if (name.toLowerCase() === editionByline.toLowerCase() || a.authorType === 'Organization') return {'@type':'Organization', name};
  return {'@type':'Person', name};
}

function articleData(record, image, summary) {
  const {a, path, lang, edition, alternate} = record;
  const kind = storyKind(a);
  const citations = (a.sources || []).map(s => safeUrl(s.url)).filter(Boolean);
  return {
    '@type':types[kind], '@id':absolute(path + '#article'),
    headline:a.titre || a.affirmation, description:summary, inLanguage:lang,
    mainEntityOfPage:absolute(path), isPartOf:{'@id':websiteId}, publisher:{'@id':organizationId},
    datePublished:storyDate(a, edition), ...(a.dateModified ? {dateModified:a.dateModified} : {}),
    author:author(a), articleSection:record.section,
    ...(image ? {image:absolute(image.path)} : {}),
    ...(citations.length ? {citation:citations} : {}),
    ...(kind === 'promotion' ? {genre:lang === 'de' ? 'Verlagsankündigung' : 'Annonce promotionnelle'} : {}),
    ...(kind === 'verification' ? {genre:'Vérification de faits'} : {}),
    ...(a.translationOf && alternate ? {translationOfWork:{'@id':absolute(alternate.path + '#article')}} : {}),
  };
}

export function metadata(page, images) {
  const {path, lang = 'fr', record, noindex} = page;
  const {a, edition, alternate} = record || {};
  const canonical = absolute(path);
  const title = `${page.title} | ${publisher}`;
  const summary = description(page.description);
  const photo = photoPath(a?.photo);
  const articleImage = photo ? {path:photo, ...images[photo], alt:a.photo.legende || ''} : null;
  const image = articleImage || thumb;
  const imageUrl = absolute(image.path);
  const graph = record ? [...identity, articleData(record, articleImage, summary)] : identity;
  const meta = (key, name, value) => `<meta ${key}="${name}" content="${esc(value)}">`;
  const og = (name, value) => meta('property', name, value);
  const named = (name, value) => meta('name', name, value);
  const hrefLang = (language, url) => `<link rel="alternate" hreflang="${language}" href="${esc(url)}">`;
  return [
    `<title>${esc(title)}</title>`, named('description', summary),
    `<link rel="canonical" href="${esc(canonical)}">`,
    ...(alternate ? [hrefLang(lang, canonical), hrefLang(alternate.lang, absolute(alternate.path))] : []),
    ...(noindex ? [named('robots', 'noindex, follow')] : []),
    og('og:type', record ? 'article' : 'website'), og('og:site_name', publisher),
    og('og:title', title), og('og:description', summary), og('og:url', canonical),
    og('og:locale', locales[lang] || lang), ...(alternate ? [og('og:locale:alternate', locales[alternate.lang] || alternate.lang)] : []),
    og('og:image', imageUrl), ...(image.alt ? [og('og:image:alt', image.alt)] : []),
    ...(image.width ? [og('og:image:width', image.width), og('og:image:height', image.height)] : []),
    ...(record ? [og('article:published_time', storyDate(a, edition)), og('article:section', record.section)] : []),
    named('twitter:card', 'summary_large_image'), named('twitter:title', title),
    named('twitter:description', summary), named('twitter:image', imageUrl),
    ...(image.alt ? [named('twitter:image:alt', image.alt)] : []),
    `<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org', '@graph':graph}).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
}

const XML = '<?xml version="1.0" encoding="UTF-8"?>';
const SITEMAP = 'http://www.sitemaps.org/schemas/sitemap/0.9';

export function sitemap(pages) {
  const entries = pages.filter(page => !page.noindex).map(page => `  <url><loc>${esc(absolute(page.path))}</loc>${page.lastmod ? `<lastmod>${esc(page.lastmod)}</lastmod>` : ''}</url>`);
  return `${XML}\n<urlset xmlns="${SITEMAP}">\n${entries.join('\n')}\n</urlset>\n`;
}

export function newsSitemap(records) {
  const entries = records.filter(({a}) => storyKind(a) === 'news').map(({a, path, lang, edition}) => {
    const date = storyDate(a, edition);
    return `  <url><loc>${esc(absolute(path))}</loc><news:news><news:publication><news:name>${publisher}</news:name><news:language>${esc(lang)}</news:language></news:publication><news:publication_date>${esc(date)}</news:publication_date><news:title>${esc(a.titre.replace(/\s+/g, ' ').trim())}</news:title></news:news></url>`;
  });
  return `${XML}\n<urlset xmlns="${SITEMAP}" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

export const robots = `User-agent: *\nAllow: /\n\nSitemap: ${absolute('/sitemap.xml')}\nSitemap: ${absolute('/news-sitemap.xml')}\n`;
