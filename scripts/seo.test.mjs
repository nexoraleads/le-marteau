import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { generateSite } from './generate-site.mjs';
import { filterNewsWindow } from './news-window.mjs';

const now = Date.parse('2026-12-21T20:00:00Z');
const origin = 'https://lemarteaurdc.com';
const newsPath = '/articles/2026-12-21/sange-frn-fardc-versions-contraires/';
const announcement = '/articles/2026-12-21/kanda-diamala-sando-trois-livres/';
const german = '/articles/2026-12-21/kanda-diamala-sando-trois-livres-de/';

const html = (root, path) => readFile(join(root, path.endsWith('/') ? path + 'index.html' : path + '.html'), 'utf8');
const locations = xml => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);

test('published pages, canonical sitemap, metadata and legacy links come from the edition archive', async t => {
  const output = await mkdtemp(join(tmpdir(), 'marteau-preview-'));
  t.after(() => rm(output, {recursive:true, force:true}));
  const {pages, records} = await generateSite(output, {now});
  const xml = await readFile(join(output, 'sitemap.xml'), 'utf8');
  const indexable = pages.filter(page => !page.noindex);
  assert.deepEqual(locations(xml), indexable.map(page => origin + page.path));
  assert.equal(new Set(locations(xml)).size, locations(xml).length);
  assert.equal(records.length, pages.filter(page => page.record).length);
  for (const page of pages) {
    const doc = await html(output, page.path);
    assert.ok(doc.includes(`<link rel="canonical" href="${origin + page.path}">`), page.path);
    assert.ok(doc.includes('<meta name="description"'), page.path);
    assert.ok(doc.includes('<h1'), page.path);
    assert.equal(doc.includes('content="noindex, follow"'), Boolean(page.noindex), page.path);
    assert.doesNotMatch(doc, /<!-- (?:content|page-seo|navigation) -->/);
  }

  const editorial = await html(output, '/opinions/edito-kitona/');
  assert.match(editorial, /"@type":"OpinionNewsArticle"/);
  const news = await html(output, newsPath);
  assert.match(news, /"@type":"NewsArticle"/);
  assert.match(news, /"datePublished":"2026-12-21"/);
  assert.match(news, /"name":"La rédaction du Marteau"/);
  assert.doesNotMatch(news, /"dateModified":/);

  for (const [url, other, lang, alternate] of [[announcement, german, 'fr', 'de'], [german, announcement, 'de', 'fr']]) {
    const doc = await html(output, url);
    assert.ok(doc.includes(`<html lang="${lang}">`));
    assert.ok(doc.includes(`hreflang="${alternate}" href="${origin + other}"`));
    assert.ok(doc.includes(`hreflang="${lang}" href="${origin + url}"`));
    assert.ok(doc.includes('https://www.amazon.de/stores/author/B0HX4X8NFK/allbooks'));
    assert.match(doc, /class="kick">(?:Annonce promotionnelle|Verlagsankündigung · Werbung)/);
    assert.doesNotMatch(doc, /"@type":"NewsArticle"/);
  }

  const legacy = JSON.parse(await readFile(join(output, 'site-assets/article-links.json'), 'utf8'));
  assert.deepEqual(legacy['kitona-fdlr'], ['/articles/2026-12-13/kitona-fdlr/']);
  assert.deepEqual(legacy['edito-kitona'], ['/opinions/edito-kitona/']);
  const robotText = await readFile(join(output, 'robots.txt'), 'utf8');
  assert.match(robotText, /^User-agent: \*/);
  for (const name of ['sitemap.xml', 'news-sitemap.xml']) assert.ok(robotText.includes(`Sitemap: ${origin}/${name}`));

  const newsXml = await readFile(join(output, 'news-sitemap.xml'), 'utf8');
  assert.ok(locations(newsXml).includes(origin + newsPath));
  assert.ok(locations(newsXml).every(url => locations(xml).includes(url)));
  assert.doesNotMatch(newsXml, /kanda-diamala-sando-trois-livres|\/opinions\/|\/verifications\/|2026-12-18/);
  assert.deepEqual(locations(filterNewsWindow(newsXml, now + 48 * 3600_000)), []);
});

test('a newly indexed published edition appears automatically in the archive and both sitemaps', async t => {
  const sandbox = await mkdtemp(join(tmpdir(), 'marteau-publishing-'));
  t.after(() => rm(sandbox, {recursive:true, force:true}));
  const source = new URL('../', import.meta.url);
  const assets = ['index.html','impressum.html','datenschutz.html','apple-touch-icon.png','favicon.png','favicon.svg',
    'fonts','icons','logo.jpg','manifest.webmanifest','photos','thumb.jpg','editions','opinions','sw.js','_headers','_redirects','site'];
  await Promise.all(assets.map(asset => cp(new URL(asset, source), join(sandbox, asset), {recursive:true})));
  const date = '2026-12-22';
  const indexPath = join(sandbox, 'editions/index.json');
  const index = JSON.parse(await readFile(indexPath, 'utf8'));
  index.editions.unshift(date);
  const testArticle = {id:'test-edition', titre:'Test & vérification', rub:'rdc', chapo:'Donnée de test.', texte:['Donnée de test.']};
  await Promise.all([
    writeFile(indexPath, JSON.stringify(index)),
    writeFile(join(sandbox, 'editions', date + '.json'), JSON.stringify({date, une:testArticle.id, articles:[testArticle]})),
  ]);
  const output = join(sandbox, 'preview');
  await generateSite(output, {root:sandbox, now:Date.parse('2026-12-22T12:00:00Z')});
  const path = `/articles/${date}/${testArticle.id}/`;
  const homepage = await html(output, '/');
  assert.ok(homepage.includes(`href="${path}">Test &amp; vérification`));
  for (const file of ['sitemap.xml', 'news-sitemap.xml']) {
    const xml = await readFile(join(output, file), 'utf8');
    assert.ok(locations(xml).includes(origin + path));
  }
  assert.match(await html(output, path), /<p>Donnée de test\.<\/p>/);
});

test('the Netlify news route ages entries out of a previously generated sitemap', async t => {
  const { default: handler } = await import('../netlify/edge-functions/news-sitemap.ts');
  const snapshot = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset>\n'
    + '  <url><loc>https://lemarteaurdc.com/a/</loc><news:publication_date>2026-12-21</news:publication_date></url>\n'
    + '  <url><loc>https://lemarteaurdc.com/b/</loc><news:publication_date>2026-12-22T11:45:00+01:00</news:publication_date></url>\n'
    + '</urlset>\n';
  t.mock.method(Date, 'now', () => Date.parse('2026-12-23T04:00:00Z'));
  const context = {
    next: async options => {
      assert.equal(options.sendConditionalRequest, false);
      return new Response(snapshot, {headers:{'X-Robots-Tag':'noindex'}});
    },
  };
  const response = await handler(new Request(origin + '/news-sitemap.xml'), context);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'application/xml; charset=utf-8');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
  assert.deepEqual(locations(await response.text()), [origin + '/b/']);
});
