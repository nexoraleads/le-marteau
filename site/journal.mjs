export const RUBS = [
  ['une', 'À la une'], ['rdc', 'Actualités nationales'], ['economie', 'Économie et finances'],
  ['enquetes', 'Enquêtes et reportages'], ['sports', 'Sports'], ['culture', 'Culture et société'],
  ['inter', 'Afrique et international'], ['verif', 'Vrai ou faux'], ['opinions', 'Opinions'],
];
export const RNAME = Object.fromEntries(RUBS);
export const RSHORT = {rdc:'Nationale', economie:'Économie', enquetes:'Enquêtes', culture:'Culture', inter:'International'};
export const RALIAS = {afrique:'inter', monde:'inter', societe:'culture', sport:'sports', enquete:'enquetes', reportage:'enquetes'};
export const normRub = a => { if (a && RALIAS[a.rub]) a.rub = RALIAS[a.rub]; return a; };

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const safeUrl = u => /^https:\/\//.test(String(u || '')) ? String(u) : '';
export const editionPath = date => `/editions/${date}/`;
export const sectionPath = name => name === 'une' ? '/' : `/rubriques/${name}/`;
export function storyPath(story, edition) {
  const id = encodeURIComponent(story.id);
  if (story.affirmation) return `/verifications/${edition}/${id}/`;
  return edition ? `/articles/${edition}/${id}/` : `/opinions/${id}/`;
}

export function dateLabel(date, lang = 'fr', weekday = false) {
  const day = String(date).slice(0, 10);
  return new Intl.DateTimeFormat(lang, {
    day:'numeric', month:'long', year:'numeric', timeZone:'UTC', ...(weekday ? {weekday:'long'} : {}),
  }).format(new Date(`${day}T00:00:00Z`));
}

export function photoPath(photo) {
  const src = photo?.src;
  if (/^\/?photos\/[A-Za-z0-9_.-]+$/.test(src || '')) return '/' + src.replace(/^\//, '');
  if (/^\/_blob\/[A-Za-z0-9_-]+$/.test(src || '')) return src;
  return '';
}

export function picture(src, alt, images, {priority = false, sizes = '100vw', dimensions, eager = false} = {}) {
  const image = images[src];
  const size = image || dimensions;
  const img = `<img src="${esc(src)}" alt="${esc(alt)}"${size ? ` width="${size.width}" height="${size.height}"` : ''}${priority ? ' fetchpriority="high"' : (eager ? '' : ' loading="lazy"')} decoding="async">`;
  return image?.srcset
    ? `<picture><source type="image/webp" srcset="${esc(image.srcset)}" sizes="${esc(sizes)}">${img}</picture>`
    : img;
}

function figure(photo, images, options) {
  const src = photoPath(photo);
  if (!src) return '';
  return `<figure class="fig">${picture(src, photo.legende || '', images, options)}<figcaption>${esc(photo.legende)}${photo.credit ? ` <b>${esc(photo.credit)}</b>` : ''}</figcaption></figure>`;
}

export function archiveOptions(dates, selected) {
  return dates.map(d => `<option value="${d}"${d === selected ? ' selected' : ''}>${dateLabel(d)}</option>`).join('');
}

export function editionDate(edition) {
  const valid = edition.maj && Number.isFinite(Date.parse(edition.maj));
  const time = valid ? new Intl.DateTimeFormat('fr', {timeZone:'Africa/Kinshasa', hour:'2-digit', minute:'2-digit', hourCycle:'h23'})
    .formatToParts(new Date(edition.maj)) : [];
  const [hour, minute] = time.filter(part => part.type === 'hour' || part.type === 'minute').map(part => part.value);
  return {
    title: 'Édition du ' + dateLabel(edition.date, 'fr', true),
    update: hour ? `Mise à jour à ${hour} h ${minute} (Kinshasa)` : '',
  };
}

function sectionLink(name, archive) {
  return archive ? `${editionPath(archive)}#${name}` : sectionPath(name);
}

export function navigation(archive, current) {
  return RUBS.map(([key, name]) => `<a href="${sectionLink(key, archive)}" data-r="${key}" title="${name}"${current === key ? ' aria-current="page"' : ''}>${RSHORT[key] || name}</a>`).join('');
}

const span = (n, i) => n === 1 ? ' full' : ((n % 3 === 2 && i === 0) || (n % 3 === 1 && (i === 0 || i === n - 1)) ? ' big' : '');
const promoLabel = a => a.lang === 'de' ? 'Verlagsankündigung · Werbung' : 'Annonce promotionnelle';
const kicker = a => a.type === 'promotion' ? promoLabel(a) : (a.kicker || RNAME[a.rub] || '');
const language = a => a.lang === 'de' ? ' lang="de"' : '';
const srcLine = a => (a.sources || []).length ? `<div class="src">Sources : ${a.sources.map(s => esc(s.nom)).join(', ')}</div>` : '';

function card(a, date, width = '') {
  const labels = a.lang === 'de' ? 'Quellen' : 'Sources';
  return `<article class="card${width}"${language(a)}><span class="kick">${esc(kicker(a))}</span><h3><a href="${storyPath(a, date)}">${esc(a.titre)}</a></h3><p>${esc(a.chapo)}</p>${(a.sources || []).length ? `<div class="src">${labels} : ${a.sources.map(s => esc(s.nom)).join(', ')}</div>` : ''}</article>`;
}

function sourceLinks(sources) {
  return (sources || []).map(s => {
    const url = safeUrl(s.url);
    const name = esc(s.nom);
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${name} ↗</a>` : name;
  });
}

const VLAB = {faux:'FAUX', trompeur:'TROMPEUR', vrai:'VRAI', inverifiable:'INVÉRIFIABLE'};
function verdict(value) {
  const key = String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return Object.hasOwn(VLAB, key) ? key : 'inverifiable';
}

function verificationCard(v, date, full = false) {
  const key = verdict(v.verdict);
  return `<article class="vfc"><span class="stamp st-${key}">${VLAB[key]}</span><h3><a href="${storyPath(v, date)}">${esc(v.affirmation)}</a></h3>
    ${(v.explication || []).slice(0, full ? undefined : 1).map(t => `<p>${esc(t)}</p>`).join('')}
    ${v.ou ? `<p class="src" style="font:500 13px Archivo,Arial,sans-serif;color:var(--mut)">Vu sur : ${esc(v.ou)}</p>` : ''}
    <div class="src">Vérification : ${sourceLinks(v.sources).join(', ')}</div></article>`;
}

const LGN = {ln:'Lingala', sw:'Kiswahili', kg:'Kikongo', lua:'Tshiluba'};
function langBox(edition) {
  const translations = edition.langues || {};
  const keys = Object.keys(LGN).filter(key => translations[key]);
  if (!keys.length) return '';
  const tabs = keys.map((key, i) => `<button data-lg="${key}" data-text="${esc(translations[key])}" aria-controls="lgt" aria-pressed="${i === 0}">${LGN[key]}</button>`).join('');
  return `<div class="lg"><div class="tabs" role="group" aria-label="Résumé dans une autre langue">${tabs}</div><p id="lgt" lang="${keys[0]}">${esc(translations[keys[0]])}</p><small>Résumé de la une traduit automatiquement ; signalez-nous toute erreur.</small></div>`;
}

function waBox(edition) {
  const text = edition.whatsapp;
  if (!text) return '';
  return `<div class="wa"><h3>Le résumé du jour</h3><p>Les titres du jour, prêts à partager sur WhatsApp.</p><div class="b"><a href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Partager sur WhatsApp</a><button id="wacp" data-text="${esc(text)}">Copier le texte</button></div></div>`;
}

export function headlineLinks(edition) {
  return '<b>LE FIL</b>' + edition.articles.filter(a => a.id !== edition.une)
    .map(a => `<a href="${storyPath(a, edition.date)}"${language(a)}>${esc(a.titre)}</a>`).join('');
}

export function editorialBox(editorials) {
  const a = editorials[0];
  if (!a) return '';
  const href = storyPath(a);
  return `<div class="wrap"><div><span class="kick">${esc(a.kicker || 'Éditorial')}</span><h2><a href="${href}">${esc(a.titre)}</a></h2><p>${esc(a.chapo)}</p></div>
  <div><div class="by">${esc(a.auteur)} · <time datetime="${esc(a.date)}">${esc(dateLabel(a.date))}</time></div><a class="btnr" href="${href}">Lire l’éditorial</a></div></div>`;
}

export function front(edition, images, archive) {
  const {date, articles, chiffre, verif = [], photos = []} = edition;
  const lead = articles.find(a => a.id === edition.une) || articles[0];
  const others = articles.filter(a => a !== lead);
  const path = storyPath(lead, date);
  const figureOptions = {priority:true, sizes:'(max-width: 900px) calc(100vw - 40px), (max-width: 1240px) 65vw, 800px'};
  let html = `<section class="une"><div class="main">${figure(lead.photo, images, figureOptions)}<span class="kick">À la une · ${esc(kicker(lead))}</span>
    <div${language(lead)}><h1><a href="${path}">${esc(lead.titre)}</a></h1><p class="chapo">${esc(lead.chapo)}</p></div>
    <ul class="pts">${(lead.texte || []).slice(0, 2).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <a class="btnr" href="${path}">Lire l’article</a>${srcLine(lead)}${langBox(edition)}</div>
    <div class="side">${chiffre ? `<div class="chif"><span>Le chiffre du jour</span><b>${esc(chiffre.valeur)}</b><p>${esc(chiffre.texte)}</p>${chiffre.article ? `<p style="margin-top:10px"><a href="${storyPath({id:chiffre.article}, date)}">Lire →</a></p>` : ''}</div>` : ''}
    <div class="alire"><h3>À lire aussi</h3>${others.slice(0, 4).map(a => `<a href="${storyPath(a, date)}"><small>${esc(RNAME[a.rub])}</small><span${language(a)}>${esc(a.titre)}</span></a>`).join('')}</div>${waBox(edition)}</div></section>`;
  if (verif.length) html += `<section class="sec" id="s-verif"><header><h2>Vrai ou faux ?</h2><a href="${sectionLink('verif', archive)}">Toutes les vérifications →</a></header><div class="vf">${verif.slice(0, 2).map(v => verificationCard(v, date)).join('')}</div></section>`;
  for (const [key, label] of RUBS.slice(1).filter(([key]) => key !== 'verif')) {
    const list = others.filter(a => a.rub === key);
    if (!list.length) continue;
    html += `<section class="sec" id="s-${key}"><header><h2>${label}</h2><a href="${sectionLink(key, archive)}">Toute la rubrique →</a></header><div class="cards">${list.map((a,i) => card(a, date, span(list.length,i))).join('')}</div></section>`;
  }
  const gallery = photos.map(p => figure(p, images, {sizes:'(max-width: 560px) calc(100vw - 40px), (max-width: 900px) 45vw, 390px'})).join('');
  if (gallery) html += `<section class="sec"><header><h2>Images de nos reporters</h2><span class="src">Photos de nos journalistes sur le terrain</span></header><div class="gal">${gallery}</div></section>`;
  return html;
}

export function section(key, edition, editorials, archive) {
  const {date, articles, verif = []} = edition;
  const heading = key === 'verif' ? 'Vrai ou faux ?' : RNAME[key];
  const sub = key === 'verif' ? 'Des rumeurs qui circulent, vérifiées par des fact-checkeurs reconnus' : `Édition du ${dateLabel(date)}`;
  const list = articles.filter(a => a.rub === key).map(a => ({a, date}));
  if (key === 'opinions') list.push(...editorials.map(a => ({a})));
  const cards = key === 'verif'
    ? (verif.length ? `<div class="vf">${verif.map(v => verificationCard(v, date, true)).join('')}</div>` : '<p class="empty">Aucune vérification dans cette édition.</p>')
    : (list.length ? `<div class="cards">${list.map((item, i) => card(item.a, item.date, span(list.length, i))).join('')}</div>` : '<p class="empty">Aucun article dans cette rubrique aujourd’hui.</p>');
  return `<a class="back" href="${sectionLink('une', archive)}">← Retour à la une</a><section class="sec" style="margin-top:0"><header><h1>${heading}</h1><span class="src">${sub}</span></header>${cards}</section>`;
}

export const editionByline = 'La rédaction du Marteau';
export const storyDate = (a, edition) => a.datePublished || a.date || edition;
export const storyKind = a => a.affirmation ? 'verification' : (a.type === 'promotion' ? 'promotion' : (a.rub === 'opinions' ? 'opinion' : 'news'));

function articleText(text) {
  // Link existing URLs in the published text without interpreting it as HTML.
  return String(text ?? '').split(/(https:\/\/[^\s<>"“”]+)/g)
    .map((part, i) => i % 2 ? `<a href="${esc(part)}" target="_blank" rel="noopener">${esc(part)}</a>` : esc(part)).join('');
}

export function story(a, edition, images, {alternate, fromEdition = true} = {}) {
  const kind = storyKind(a);
  const op = kind === 'opinion';
  const fact = kind === 'verification';
  const de = a.lang === 'de';
  const date = storyDate(a, fromEdition ? edition.date : undefined);
  const body = fact ? (a.explication || []).map(t => `<p>${esc(t)}</p>`).join('') :
    (a.corps || (a.texte || []).map(t => ['p', t])).map(([type, value]) => {
      const text = articleText(value);
      if (type === 'h2') return `<h2>${text}</h2>`;
      if (['pull', 'note', 'end'].includes(type)) return `<div class="${type}">${text}</div>`;
      return `<p>${text}</p>`;
    }).join('');
  const back = sectionLink(op ? 'opinions' : (fact ? 'verif' : 'une'), fromEdition ? edition.date : null);
  const backLabel = de ? 'Zurück zur Ausgabe' : (op ? 'Opinions' : fact ? 'Toutes les vérifications' : 'Retour à la une');
  const related = fact ? [] : edition.articles.filter(x => x.rub === a.rub && x.id !== a.id && x.type !== 'promotion').slice(0, 4);
  const sources = sourceLinks(a.sources);
  const tag = fact ? `<span class="stamp st-${verdict(a.verdict)}">${VLAB[verdict(a.verdict)]}</span>` : `<span class="kick${op ? ' dk' : ''}">${esc(kicker(a))}</span>`;
  const byline = a.auteur ? `<span>${de ? 'Von' : 'Par'} <b>${esc(a.auteur)}</b></span>`
    : `<span>Par <b>${editionByline}</b>, d’après les sources citées</span>`;
  const translation = alternate ? `<span><a href="${alternate.path}" lang="${alternate.lang}" hreflang="${alternate.lang}">${de ? 'Version française' : 'Deutsche Fassung'}</a></span>` : '';
  const photo = figure(a.photo, images, {priority:true, sizes:'(max-width: 900px) calc(100vw - 88px), 760px'});
  return `<a class="back" href="${back}">← ${backLabel}</a>
  <div class="art"><article>${tag}<h1>${esc(a.titre || a.affirmation)}</h1>${a.chapo ? `<p class="chapo">${esc(a.chapo)}</p>` : ''}
  <div class="meta">${byline}<time datetime="${esc(date)}">${esc(dateLabel(date, de ? 'de' : 'fr'))}</time>${a.lieu ? `<span>${esc(a.lieu)}</span>` : ''}${translation}</div>
  ${photo}<div class="body">${body}${fact && a.ou ? `<p>Vu sur : ${esc(a.ou)}</p>` : ''}</div></article>
  <aside>${op ? '<div class="box"><h2>Opinion</h2><ul><li>Ce texte est un éditorial : il exprime la position du journal, distincte des brèves d’information.</li></ul></div>' : ''}
  ${sources.length ? `<div class="box"><h2>${de ? 'Quellen' : fact ? 'Vérification' : 'Sources'}</h2><ul>${sources.map(s => `<li>${s}</li>`).join('')}</ul></div>` : ''}
  ${related.length ? `<div class="box" lang="fr"><h2>Dans la même rubrique</h2><ul>${related.map(x => `<li><a href="${storyPath(x, edition.date)}"${language(x)}>${esc(x.titre)}</a></li>`).join('')}</ul></div>` : ''}</aside></div>`;
}

export function searchResults(query, edition, editorials, archive) {
  const term = query.toLowerCase();
  const matches = [...edition.articles.map(a => ({a, date:edition.date})), ...editorials.map(a => ({a}))]
    .filter(({a}) => [a.titre, a.chapo, a.kicker, a.lieu, ...(a.texte || []), ...(a.corps || []).map(c => c[1])]
      .join(' ').toLowerCase().includes(term));
  return `<a class="back" href="${sectionLink('une', archive)}">← Retour à la une</a><section class="sec" style="margin-top:0"><header><h1>Recherche : « ${esc(query)} »</h1><span class="src">${matches.length} résultat${matches.length > 1 ? 's' : ''}</span></header>
  ${matches.length ? `<div class="cards">${matches.map(({a, date}) => card(a, date)).join('')}</div>` : '<p class="empty">Aucun article ne correspond dans cette édition.</p>'}</section>`;
}
