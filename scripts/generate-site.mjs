import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import {
  RUBS, RNAME, archiveOptions, dateLabel, editionDate, editionPath, editorialBox, esc,
  front, headlineLinks, navigation, normRub, photoPath, picture, section, sectionPath,
  story, storyDate, storyKind, storyPath,
} from '../site/journal.mjs';
import { metadata, newsSitemap, robots, sitemap } from './seo.mjs';
import { filterNewsWindow } from './news-window.mjs';

const source = fileURLToPath(new URL('..', import.meta.url));
const staticAssets = [
  'apple-touch-icon.png', 'favicon.png', 'favicon.svg', 'fonts', 'icons', 'logo.jpg',
  'manifest.webmanifest', 'photos', 'thumb.jpg', 'editions', 'opinions', 'sw.js', '_headers', '_redirects',
];
const sections = {
  rdc:'Suivez les actualités nationales de la République démocratique du Congo dans l’édition du jour.',
  economie:'Les actualités économiques et financières de la RDC, de l’Afrique et du monde.',
  enquetes:'Les enquêtes et reportages de LE MARTEAU et de ses correspondants.',
  sports:'Les nouvelles du sport en RDC, en Afrique et dans le monde.',
  culture:'Les actualités de la culture et de la société dans l’édition du jour de LE MARTEAU.',
  inter:'Les nouvelles d’Afrique et du monde dans l’édition du jour de LE MARTEAU.',
  verif:'Les vérifications des rumeurs et des images qui circulent, avec les liens vers les sources citées.',
  opinions:'Les éditoriaux et opinions de la rédaction de LE MARTEAU.',
};

async function readJSON(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

function fill(template, slots) {
  return template.replace(/<!-- ([a-z-]+) -->/g, (marker, key) => Object.hasOwn(slots, key) ? slots[key] : marker);
}

async function editionCatalog(root) {
  const index = await readJSON(join(root, 'editions/index.json'));
  const dates = [...new Set(index.editions)].sort().reverse();
  if (!dates.length || dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
    throw new Error('The edition index must contain published dates in YYYY-MM-DD format.');
  }
  const editions = await Promise.all(dates.map(async date => {
    const edition = await readJSON(join(root, 'editions', date + '.json'));
    if (edition.date !== date || !edition.articles?.length) throw new Error(`Invalid published edition: ${date}`);
    edition.articles.forEach(normRub);
    return edition;
  }));
  const opinions = await readJSON(join(root, 'opinions/index.json'));
  const editorials = opinions.articles.sort((a,b) => String(b.date).localeCompare(String(a.date)));
  const records = [
    ...editions.flatMap(ed => [...ed.articles, ...(ed.verif || [])].map(a => ({a, ed, edition:ed.date}))),
    ...editorials.map(a => ({a, ed:editions[0]})),
  ];
  const paths = new Set();
  for (const record of records) {
    const {a, edition} = record;
    const date = storyDate(a, edition);
    if (!/^[A-Za-z0-9_-]+$/.test(a.id) || !(a.titre || a.affirmation) || !date || !Number.isFinite(Date.parse(date))) {
      throw new Error(`Published story has an invalid ID, title or date: ${a.id} (${edition || 'opinions'})`);
    }
    record.path = storyPath(a, edition);
    if (paths.has(record.path)) throw new Error(`Duplicate story path: ${record.path}`);
    paths.add(record.path);
    record.lang = a.lang === 'de' ? 'de' : 'fr';
    const kind = storyKind(a);
    record.section = kind === 'promotion'
      ? (record.lang === 'de' ? 'Verlagsankündigung' : 'Annonce promotionnelle')
      : RNAME[kind === 'verification' ? 'verif' : a.rub] || RNAME.une;
  }

  const byId = Map.groupBy(records, record => record.a.id);
  for (const record of records.filter(row => row.a.translationOf)) {
    const candidates = byId.get(record.a.translationOf) || [];
    const target = candidates.find(row => row.edition === record.edition) || (candidates.length === 1 ? candidates[0] : null);
    if (!target || target.lang === record.lang || target.alternate || record.alternate) {
      throw new Error(`Invalid French–German translation pair: ${record.path}`);
    }
    target.alternate = {path:record.path, lang:record.lang};
    record.alternate = {path:target.path, lang:target.lang};
  }

  // Keep the newest match first for old fragment URLs without an edition.
  const legacyLinks = Object.fromEntries(
    [...byId].map(([id, rows]) => [id, rows.map(row => row.path)]),
  );
  return {dates, editions, editorials, records, legacyLinks};
}

async function makeImages(root, output, editions, records) {
  const photos = [
    ...records.map(({a}) => a.photo),
    ...editions.flatMap(ed => ed.photos || []),
  ];
  const requested = new Set(['/logo.jpg', ...photos.map(photoPath).filter(p => p.startsWith('/photos/'))]);
  const knownPhotos = new Set(await readdir(join(root, 'photos')));
  const paths = [...requested].filter(path => path === '/logo.jpg' || knownPhotos.has(path.slice('/photos/'.length)));
  const entries = [];
  await mkdir(join(output, 'site-assets/images'), {recursive:true});
  for (const path of paths) {
    const data = await readFile(join(root, path));
    const image = sharp(data);
    const {width, height} = (await image.metadata()).autoOrient;
    const fingerprint = createHash('sha256').update(data).digest('hex').slice(0, 16);
    const widths = [...new Set([360, 720, 1080, 1440].map(size => Math.min(size, width)))];
    const srcset = await Promise.all(widths.map(async size => {
      const variant = `/site-assets/images/${fingerprint}-${size}.webp`;
      await image.clone().rotate().resize({width:size}).webp({quality:80}).toFile(join(output, variant));
      return `${variant} ${size}w`;
    }));
    entries.push([path, {width, height, srcset:srcset.join(', ')}]);
  }
  return Object.fromEntries(entries);
}

export async function generateSite(output, {root = source, now = Date.now()} = {}) {
  const {dates, editions, editorials, records, legacyLinks} = await editionCatalog(root);
  const latest = editions[0];
  const [template, legalTemplate, privacyTemplate] = await Promise.all(
    ['index.html', 'impressum.html', 'datenschutz.html'].map(file => readFile(join(root, file), 'utf8')),
  );
  await mkdir(output, {recursive:true});
  await Promise.all(staticAssets.map(asset => cp(join(root, asset), join(output, asset), {recursive:true})));
  const images = await makeImages(root, output, editions, records);
  await Promise.all(['app.mjs', 'journal.mjs', 'styles.css'].map(file => cp(join(root, 'site', file), join(output, 'site-assets', file))));
  await writeFile(join(output, 'site-assets/article-links.json'), JSON.stringify(legacyLinks));

  const editorial = editorialBox(editorials);
  const logo = picture('/logo.jpg', 'LE MARTEAU – Frapper juste. Informer vrai.', images, {
    sizes:'(max-width: 833px) 200px, (max-width: 1208px) 24vw, 290px',
    dimensions:{width:720, height:480}, eager:true,
  });
  const archiveLinks = `<details class="archive-links"><summary>Archives par date</summary><ul>${dates.map(date => `<li><a href="${editionPath(date)}">${dateLabel(date)}</a></li>`).join('')}</ul></details>`;
  const pages = [];

  async function writePage(page, html) {
    const file = join(output, page.path.endsWith('/') ? page.path + 'index.html' : page.path + '.html');
    await mkdir(dirname(file), {recursive:true});
    await writeFile(file, html);
    pages.push(page);
  }

  async function journalPage(page, edition, content, options = {}) {
    const {title, update} = editionDate(edition);
    const archive = options.archive ? edition.date : '';
    const showEditorial = Boolean(editorial && options.editorial);
    const html = fill(template, {
      'page-seo':metadata(page, images), language:page.lang || 'fr',
      edition:edition.date, archive, logo,
      'edition-title':esc(title), 'edition-update':esc(update),
      'editions-options':archiveOptions(dates, edition.date),
      navigation:navigation(archive, options.current),
      headlines:headlineLinks(edition), content,
      'editorial-hidden':showEditorial ? '' : ' hidden', editorial, 'archive-links':archiveLinks,
    });
    await writePage(page, html);
  }

  await journalPage({
    path:'/', title:'Actualités de la RDC, d’Afrique et du monde',
    description:'Suivez l’actualité de la République démocratique du Congo, de l’Afrique et du monde. Brèves sourcées, reportages, vérifications et éditoriaux.',
    lastmod:latest.maj || latest.date,
  }, latest, front(latest, images), {current:'une', editorial:true});

  for (const edition of editions) {
    const lead = edition.articles.find(a => a.id === edition.une) || edition.articles[0];
    await journalPage({
      path:editionPath(edition.date), title:`Édition du ${dateLabel(edition.date)}`,
      description:`Archives de LE MARTEAU du ${dateLabel(edition.date)}. À la une : ${lead.titre}`,
      lastmod:edition.maj || edition.date,
    }, edition, front(edition, images, edition.date), {archive:true, current:'une', editorial:true});
  }

  for (const [key, title] of RUBS.slice(1)) {
    const hasEntries = latest.articles.some(a => a.rub === key)
      || (key === 'verif' && latest.verif?.length) || (key === 'opinions' && editorials.length);
    await journalPage({
      path:sectionPath(key), title, description:sections[key], noindex:!hasEntries,
    }, latest, section(key, latest, editorials), {current:key, editorial:key !== 'opinions'});
  }

  for (const record of records) {
    const {a, ed, edition, path, lang, alternate} = record;
    await journalPage({
      path, lang, record, title:a.titre || a.affirmation,
      description:a.chapo || a.explication?.[0] || a.affirmation || a.titre, lastmod:a.dateModified,
    }, ed, story(a, ed, images, {alternate, fromEdition:Boolean(edition)}), {archive:Boolean(edition)});
  }

  for (const [page, html] of [
    [{path:'/impressum', title:'Mentions légales et rédaction', description:'Éditeur, responsable du contenu éditorial et coordonnées du journal LE MARTEAU, publié par l’association RIDR e.V. à Duisburg.'}, legalTemplate],
    [{path:'/datenschutz', title:'Politique de confidentialité', description:'Informations sur l’hébergement, les notifications, la lecture hors ligne et les droits des visiteurs de LE MARTEAU.'}, privacyTemplate],
  ]) {
    page.noindex = true;
    await writePage(page, fill(html, {'page-seo':metadata(page, images)}));
  }

  const latestFirst = records.toSorted((left, right) => Date.parse(storyDate(right.a, right.edition)) - Date.parse(storyDate(left.a, left.edition)));
  await Promise.all([
    writeFile(join(output, 'sitemap.xml'), sitemap(pages)),
    writeFile(join(output, 'news-sitemap.xml'), filterNewsWindow(newsSitemap(latestFirst), now)),
    writeFile(join(output, 'robots.txt'), robots),
  ]);
  return {pages, records};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = join(source, 'dist');
  await rm(output, {recursive:true, force:true});
  const {pages} = await generateSite(output);
  console.log(`Generated ${pages.length} pages, sitemaps, and robots.txt.`);
}
