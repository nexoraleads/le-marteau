import {
  RNAME, RALIAS, esc, normRub, editionPath, section, searchResults,
} from './journal.mjs';

const $ = id => document.getElementById(id);
const {edition: initialEdition, archive} = document.body.dataset;
const initialView = $('view').innerHTML;
const initialNav = $('rubs').querySelector('[aria-current="page"]')?.dataset.r;
const initialEditorialHidden = $('edito').hidden;
const frontPage = archive ? editionPath(archive) : '/';
let ED;
let requestNumber = 0;
const cache = new Map();

function getJSON(path) {
  if (!cache.has(path)) {
    const loading = fetch(path).then(r => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).catch(error => {
      cache.delete(path);
      throw error;
    });
    cache.set(path, loading);
  }
  return cache.get(path);
}

async function editionData() {
  const edition = await getJSON(`/editions/${initialEdition}.json`);
  edition.articles.forEach(normRub);
  ED = edition;
  return edition;
}

async function editorialData() {
  const data = await getJSON('/opinions/index.json');
  return data.articles.slice().sort((a,b) => String(b.date).localeCompare(String(a.date)));
}

function setNav(key) {
  for (const a of $('rubs').querySelectorAll('a')) {
    if (a.dataset.r === key) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function setView(html, key, hideEditorial, status = '') {
  $('view').lang = 'fr';
  $('view').innerHTML = html;
  setNav(key);
  $('edito').hidden = hideEditorial;
  $('view-status').textContent = status;
}

function replaceLegacy(path) {
  location.replace(path + location.search);
}

async function route() {
  const request = ++requestNumber;
  const hash = location.hash === '#view' ? '' : location.hash.slice(1);
  try {
    const legacyEdition = /^e-(\d{4}-\d{2}-\d{2})$/.exec(hash);
    if (legacyEdition) {
      const index = await getJSON('/editions/index.json');
      if (request === requestNumber && index.editions.includes(legacyEdition[1])) {
        replaceLegacy(editionPath(legacyEdition[1]));
      }
      return;
    }
    if (hash.startsWith('a-')) {
      const id = decodeURIComponent(hash.slice(2));
      const index = await getJSON('/site-assets/article-links.json');
      if (request !== requestNumber) return;
      const paths = Object.hasOwn(index, id) ? index[id] : [];
      const path = paths.find(url => url.includes(`/${initialEdition}/`)) || paths[0];
      if (path) replaceLegacy(path);
      else setView('<p class="empty">Cet article ne fait pas partie des éditions disponibles.</p>', '', true);
      return;
    }
    if (hash === 'reporters' || hash === 'redaction') {
      // The existing administrative views and platform permissions remain in place.
      await editionData();
      if (request !== requestNumber) return;
      $('view').lang = 'fr';
      setNav(hash);
      if (hash === 'reporters') reporters();
      else redaction();
    } else if (Object.hasOwn(RNAME, RALIAS[hash] || hash) && hash !== 'une') {
      const key = RALIAS[hash] || hash;
      if (!archive) {
        replaceLegacy(`/rubriques/${key}/`);
        return;
      }
      const [edition, editorials] = await Promise.all([editionData(), editorialData()]);
      if (request !== requestNumber) return;
      setView(section(key, edition, editorials, archive), key, key === 'opinions', RNAME[key]);
    } else {
      $('view').innerHTML = initialView;
      $('view').removeAttribute('lang');
      $('view-status').textContent = '';
      $('edito').hidden = initialEditorialHidden;
      setNav(initialNav);
    }
    scrollTo(0, 0);
  } catch {
    if (request === requestNumber) setView('<p class="empty">L’édition n’a pas pu être chargée. Rechargez la page dans un instant.</p>', '', true);
  }
}

let searchTimeout;
$('q').oninput = () => {
  const request = ++requestNumber;
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(async () => {
    const query = $('q').value.trim();
    if (!query) {
      await route();
      return;
    }
    try {
      const [edition, editorials] = await Promise.all([editionData(), editorialData()]);
      if (request === requestNumber) setView(searchResults(query, edition, editorials, archive), '', true, `Résultats pour « ${query} »`);
    } catch {
      if (request === requestNumber) setView('<p class="empty">La recherche n’a pas pu être chargée.</p>', '', true);
    }
  }, 200);
};

$('ed').onchange = () => { location.assign(editionPath($('ed').value)); };
addEventListener('hashchange', () => {
  if (location.hash === '#view') return;
  clearTimeout(searchTimeout);
  $('q').value = '';
  route();
});

document.addEventListener('click', async event => {
  const button = event.target.closest('.lg button[data-lg]');
  if (button) {
    for (const tab of $('view').querySelectorAll('.lg button')) tab.setAttribute('aria-pressed', String(tab === button));
    const text = $('lgt');
    if (text) {
      text.lang = button.dataset.lg;
      text.textContent = button.dataset.text;
    }
  }
  if (event.target.id === 'wacp') {
    try {
      await navigator.clipboard.writeText(event.target.dataset.text);
      event.target.textContent = 'Texte copié';
    } catch {
      event.target.textContent = 'Copie refusée';
    }
  }
});

function edito(show) {
  $('edito').hidden = !show;
}

// ---------- Espace reporters (visible only to people who may upload)
let DB=null,AS=null,U=null,UID=null,OWNER=false,REP=[],DEC={},PUB={},repOn=false,ME='';
const PERS={non:'Aucune personne reconnaissable',accord:'Adultes reconnaissables, avec leur accord','sans-accord':'Personnes reconnaissables, sans accord connu',mineurs:'Mineurs reconnaissables'};
const pad2=x=>String(x).padStart(2,'0');
const nowLocal=()=>{const d=new Date();return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`};
const frWhen=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s||'');return m?`${m[3]}/${m[2]}/${m[1]} à ${m[4]} h ${m[5]}`:(s||'')};
const blobOk=u=>/^\/_blob\/[A-Za-z0-9_-]+$/.test(String(u||''));
async function shrink(file){
  // Re-encode the photo: max 1800 px, JPEG. This also removes GPS and other hidden metadata.
  const bmp=await createImageBitmap(file);
  const k=Math.min(1,1800/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('encode')),'image/jpeg',.85));
}
function reporters(){
  if(!repOn){$('view').innerHTML=`<a class="back" href="${frontPage}">← Retour à la une</a><p class="empty">L’Espace reporters est réservé aux journalistes invités sur ce journal.</p>`;edito(false);return}
  const opts=(ED?ED.articles:[]).map(a=>`<option value="${esc(a.id)}">${esc(a.titre)}</option>`).join('');
  $('view').innerHTML=`<a class="back" href="${frontPage}">← Retour à la une</a>
  <div class="rep"><div class="panel"><h2>Envoyer une photo</h2><p class="src" style="margin:0">La photo est réduite et ses métadonnées (dont la position GPS) sont effacées avant l’envoi.</p>
   <label for="rf">Photo</label><input id="rf" type="file" accept="image/*"><img id="rpv" class="prev" alt="" hidden>
   <label for="rl">Légende (ce que l’on voit, qui, où, quand)</label><textarea id="rl" maxlength="400"></textarea>
   <label for="rq">Lieu</label><input id="rq" maxlength="120" placeholder="ex. Muanda, Kongo-Central">
   <label for="rw">Date et heure de la prise de vue</label><input id="rw" type="datetime-local" value="${nowLocal()}">
   <label for="rs">Sujet</label><select id="rs"><option value="">Nouveau sujet / autre</option>${opts}</select>
   <label for="rt">Précisions pour la rédaction (facultatif)</label><input id="rt" maxlength="200">
   <label for="rp">Personnes reconnaissables sur la photo</label><select id="rp">${Object.entries(PERS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
   <label for="rc">Signature pour le crédit photo</label><input id="rc" maxlength="80" value="${esc(ME)}">
   <label class="chk"><input id="ra" type="checkbox"> <span>Je suis l’auteur de cette photo et j’autorise LE MARTEAU à la publier.</span></label>
   <button class="btn" id="rsend">Envoyer à la rédaction</button><div class="msg" id="rm"></div></div>
  <div class="panel"><h2>${OWNER?'Photos à valider':'Photos envoyées'}</h2><p class="src" style="margin:0 0 8px">${OWNER?'Seules les photos validées paraissent dans l’édition du lendemain matin.':'La rédaction en chef valide chaque photo avant publication.'}</p><div id="rlist"></div></div></div>`;
  edito(false);
  $('rf').onchange=()=>{const f=$('rf').files[0],p=$('rpv');if(f){p.src=URL.createObjectURL(f);p.hidden=false}else p.hidden=true};
  $('rsend').onclick=send;
  repList();
}
async function repList(){
  const el=$('rlist');if(!el)return;
  const l=REP.slice().sort((a,b)=>(b.at||0)-(a.at||0));
  el.innerHTML=l.length?l.map(r=>{
    const d=DEC[r.id],pub=PUB[r.id];
    const st=pub?'<span class="st ok">Publiée</span>':d?(d.status==='ok'?'<span class="st ok">Validée</span>':'<span class="st no">Refusée</span>'):'<span class="st w">En attente</span>';
    const risk=r.personnes==='sans-accord'||r.personnes==='mineurs'?`<span class="st warn">${esc(PERS[r.personnes])}</span>`:'';
    return `<div class="rrow">${blobOk(r.url)?`<img src="${esc(r.url)}" alt="">`:'<div></div>'}<div>${st}${risk}<p>${esc(r.legende)}</p>
     <small>${esc(r.lieu||'Lieu non précisé')} · ${esc(frWhen(r.quand))} · ${esc(r.credit||'')}</small>
     ${r.sujet?`<small>Sujet : ${esc((byId(r.sujet)||{}).titre||r.sujet)}</small>`:''}${r.note?`<small>Note : ${esc(r.note)}</small>`:''}
     ${OWNER&&!pub?`<div class="acts"><button class="btn2" data-v="ok" data-id="${esc(r.id)}">Valider</button><button class="btn2" data-v="non" data-id="${esc(r.id)}">Refuser</button></div>`:''}</div></div>`}).join('')
    :'<p class="empty">Aucune photo pour le moment.</p>';
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('#rlist button[data-v]');if(!b||!DB)return;
  b.disabled=true;
  try{await DB.doc('decisions/'+b.dataset.id).set({id:b.dataset.id,status:b.dataset.v,at:Date.now()})}catch(err){b.disabled=false}
});
async function send(){
  const f=$('rf').files[0],m=$('rm');
  const say=(t,k)=>{m.textContent=t;m.className='msg'+(k?' '+k:'')};
  if(!f){say('Choisissez une photo.','ko');return}
  if(!$('rl').value.trim()){say('Écrivez une légende.','ko');return}
  if(!$('rc').value.trim()){say('Indiquez la signature du crédit photo.','ko');return}
  if(!$('ra').checked){say('Cochez la case d’autorisation pour envoyer la photo.','ko');return}
  $('rsend').disabled=true;say('Préparation de la photo…');
  try{
    const blob=await shrink(f);say('Envoi…');
    const up=await AS.upload(blob);
    const id='r'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
    await DB.doc('reports/'+id).set({id,asset:up.id,url:'/_blob/'+up.id,legende:$('rl').value.trim(),lieu:$('rq').value.trim(),quand:$('rw').value,sujet:$('rs').value,note:$('rt').value.trim(),personnes:$('rp').value,credit:$('rc').value.trim(),by:UID,at:Date.now()});
    ['rl','rq','rt'].forEach(i=>$(i).value='');$('rf').value='';$('rpv').hidden=true;$('ra').checked=false;
    say('Photo envoyée à la rédaction. Merci !');
  }catch(err){say(err&&err.code==='unsupported_type'?String(err.message||'Type de fichier refusé.'):'L’envoi a échoué. Vérifiez votre connexion et réessayez.','ko')}
  $('rsend').disabled=false;
}
// ---------- Espace rédaction (articles signés, validés par la rédaction en chef)
let RED=[],VAL={},PRED={},redEdit=null;
const RUBR=[['enquetes','Enquêtes et reportages'],['rdc','Actualités nationales'],['economie','Économie et finances'],['sports','Sports'],['culture','Culture et société'],['inter','Afrique et international'],['opinions','Éditorial / Opinion']];
function parseCorps(t){return String(t||'').replace(/\r/g,'').split(/\n\s*\n/).map(b=>b.trim()).filter(Boolean).map(b=>{
  if(b.startsWith('## '))return ['h2',b.slice(3).trim()];
  if(b.startsWith('> '))return ['pull',b.slice(2).replace(/\n>\s?/g,' ').trim()];
  if(b.startsWith('! '))return ['note',b.slice(2).trim()];
  return ['p',b.replace(/\n/g,' ')]})}
const corpsTxt=c=>(c||[]).map(([t,x])=>t==='h2'?'## '+x:t==='pull'?'> '+x:t==='note'?'! '+x:x).join('\n\n');
function parseSrc(t){return String(t||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const [n,u]=l.split('|').map(s=>s.trim());return {nom:n||u||'',url:/^https:\/\//.test(u||'')?u:''}}).filter(s=>s.nom)}
function redaction(){
  if(!repOn){$('view').innerHTML=`<a class="back" href="${frontPage}">← Retour à la une</a><p class="empty">L’Espace rédaction est réservé aux journalistes invités sur ce journal.</p>`;edito(false);return}
  $('view').innerHTML=`<a class="back" href="${frontPage}">← Retour à la une</a>
  <div class="rep"><div class="panel"><h2 id="rdt">Écrire un article</h2><p class="src" style="margin:0">Les articles validés par la rédaction en chef paraissent dans l’édition de 6 h, sans retouche.</p>
   <label for="rr">Rubrique</label><select id="rr">${RUBR.map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
   <label for="rk">Surtitre (facultatif)</label><input id="rk" maxlength="60" placeholder="ex. Sécurité · Kongo-Central">
   <label for="rt">Titre</label><input id="rt" maxlength="160">
   <label for="rc2">Chapeau (1 à 2 phrases)</label><textarea id="rc2" maxlength="400" style="min-height:70px"></textarea>
   <label for="rb">Texte</label><textarea id="rb" style="min-height:260px" placeholder="Laissez une ligne vide entre deux paragraphes.&#10;&#10;## Un intertitre&#10;&#10;> Une phrase forte mise en exergue&#10;&#10;! Une précision de la rédaction"></textarea>
   <p class="src" style="margin:4px 0 0">Ligne vide = nouveau paragraphe · <b>## </b>intertitre · <b>&gt; </b>citation en exergue · <b>! </b>précision de la rédaction</p>
   <label for="ra">Signature</label><input id="ra" maxlength="80" value="${esc(ME||'La rédaction du Marteau')}">
   <label for="rl2">Lieu (facultatif)</label><input id="rl2" maxlength="80">
   <label for="rs2">Sources (facultatif, une par ligne : Nom | https://…)</label><textarea id="rs2" style="min-height:70px"></textarea>
   <label for="rp2">Photo (facultatif)</label><input id="rp2" type="file" accept="image/*">
   <label for="rpl">Légende de la photo</label><input id="rpl" maxlength="300">
   <label for="rpc">Crédit photo</label><input id="rpc" maxlength="80" value="${esc(ME)}">
   <label class="chk"><input id="ru" type="checkbox"> <span>Proposer cet article pour la une</span></label>
   <div class="acts"><button class="btn" id="rsave">Envoyer à la rédaction en chef</button><button class="btn2" id="rnew" style="margin-top:16px">Nouvel article</button></div>
   <div class="msg" id="rm2"></div></div>
  <div class="panel"><h2>${OWNER?'Articles à valider':'Articles proposés'}</h2><p class="src" style="margin:0 0 8px">${OWNER?'Relisez puis validez : l’article paraît dans l’édition suivante, à 6 h.':'La rédaction en chef relit et valide chaque article.'}</p><div id="rlist2"></div></div></div>`;
  edito(false);
  $('rsave').onclick=saveRed;$('rnew').onclick=()=>{redEdit=null;redaction()};
  if(redEdit)fillRed(RED.find(x=>x.id===redEdit));
  redList();
}
function fillRed(a){if(!a)return;normRub(a);$('rdt').textContent='Modifier l’article';$('rr').value=a.rub;$('rk').value=a.kicker||'';$('rt').value=a.titre||'';$('rc2').value=a.chapo||'';$('rb').value=corpsTxt(a.corps);$('ra').value=a.auteur||'';$('rl2').value=a.lieu||'';$('rs2').value=(a.sources||[]).map(s=>s.nom+(s.url?' | '+s.url:'')).join('\n');$('rpl').value=a.legende||'';$('rpc').value=a.credit||'';$('ru').checked=!!a.une}
function redList(){
  const el=$('rlist2');if(!el)return;
  const l=RED.slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  el.innerHTML=l.length?l.map(a=>{const v=VAL[a.id],p=PRED[a.id];
   const changed=v&&v.status==='ok'&&v.at<(a.updatedAt||0);
   const st=p&&!changed?'<span class="st ok">Publié</span>':v?(v.status==='ok'?(changed?'<span class="st warn">Modifié après validation</span>':'<span class="st ok">Validé · paraîtra à 6 h</span>'):'<span class="st no">Refusé</span>'):'<span class="st w">En attente</span>';
   return `<div class="rrow" style="grid-template-columns:${blobOk(a.photoUrl)?'120px ':''}minmax(0,1fr)">${blobOk(a.photoUrl)?`<img src="${esc(a.photoUrl)}" alt="">`:''}<div>${st}${a.une?'<span class="st warn">Proposé pour la une</span>':''}<p><b>${esc(a.titre)}</b></p>
    <small>${esc((RUBR.find(r=>r[0]===a.rub)||[])[1]||a.rub)} · par ${esc(a.auteur)} · ${(a.corps||[]).length} blocs de texte</small>
    <div class="acts"><button class="btn2" data-re="${esc(a.id)}">Modifier</button>${OWNER?`<button class="btn2" data-rv="ok" data-id="${esc(a.id)}">Valider</button><button class="btn2" data-rv="non" data-id="${esc(a.id)}">Refuser</button>`:''}</div></div></div>`}).join('')
   :'<p class="empty">Aucun article pour le moment.</p>';
}
document.addEventListener('click',async e=>{
  const ed=e.target.closest('#rlist2 button[data-re]');if(ed){redEdit=ed.dataset.re;redaction();scrollTo(0,0);return}
  const b=e.target.closest('#rlist2 button[data-rv]');if(!b||!DB)return;
  b.disabled=true;try{await DB.doc('validations/'+b.dataset.id).set({id:b.dataset.id,status:b.dataset.rv,at:Date.now()})}catch(err){b.disabled=false}
});
async function saveRed(){
  const m=$('rm2'),say=(t,k)=>{m.textContent=t;m.className='msg'+(k?' '+k:'')};
  const titre=$('rt').value.trim(),chapo=$('rc2').value.trim(),corps=parseCorps($('rb').value);
  if(!titre||!chapo||!corps.length){say('Le titre, le chapeau et le texte sont obligatoires.','ko');return}
  const f=$('rp2').files[0];
  if(f&&!$('rpl').value.trim()){say('Écrivez la légende de la photo.','ko');return}
  $('rsave').disabled=true;say('Envoi…');
  try{
    const old=redEdit&&RED.find(x=>x.id===redEdit);
    const id=old?old.id:'red-'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    let photoAsset=old?old.photoAsset||'':'',photoUrl=old?old.photoUrl||'':'';
    if(f){const up=await AS.upload(await shrink(f));photoAsset=up.id;photoUrl='/_blob/'+up.id}
    await DB.doc('redaction/'+id).set({id,rub:$('rr').value,kicker:$('rk').value.trim(),titre,chapo,corps,auteur:$('ra').value.trim()||'La rédaction du Marteau',lieu:$('rl2').value.trim(),sources:parseSrc($('rs2').value),photoAsset,photoUrl,legende:$('rpl').value.trim(),credit:$('rpc').value.trim(),une:$('ru').checked,by:old?old.by:UID,editBy:UID,at:old?old.at:Date.now(),updatedAt:Date.now()});
    redEdit=id;say(old?'Modifications enregistrées.':'Article envoyé à la rédaction en chef.');$('rdt').textContent='Modifier l’article';
  }catch(err){say(err&&err.code==='unsupported_type'?String(err.message):'L’envoi a échoué. Vérifiez votre connexion et réessayez.','ko')}
  $('rsave').disabled=false;
}

async function initRep(){
  const c=window.claude;if(!c||!c.use)return;
  try{AS=await c.use('assets')}catch(e){}
  if(!AS)return;
  try{U=await c.use('user');if(U){UID=await U.id();OWNER=await U.isOwner();ME=(await U.me()).name||''}}catch(e){}
  DB=await c.use('db').catch(()=>null);if(!DB)return;
  repOn=true;
  const a=document.createElement('a');a.href='#reporters';a.dataset.r='reporters';a.textContent='Espace reporters';$('rubs').appendChild(a);
  const onS=(col,f)=>DB.collection(col).onSnapshot(s=>{f(s.docs.map(d=>d.data()));repList()},()=>{});
  onS('reports',l=>REP=l);
  onS('decisions',l=>{DEC={};l.forEach(d=>DEC[d.id]=d)});
  onS('published',l=>{PUB={};l.forEach(d=>PUB[d.id]=d)});
  const a2=document.createElement('a');a2.href='#redaction';a2.dataset.r='redaction';a2.textContent='Espace rédaction';$('rubs').appendChild(a2);
  const onR=(col,f)=>DB.collection(col).onSnapshot(s=>{f(s.docs.map(d=>d.data()));redList()},()=>{});
  onR('redaction',l=>RED=l);onR('validations',l=>{VAL={};l.forEach(d=>VAL[d.id]=d)});onR('pub_red',l=>{PRED={};l.forEach(d=>PRED[d.id]=d)});
  if(location.hash==='#reporters'||location.hash==='#redaction')route();
}

// ---------- Flash infos (notifications OneSignal)
window.OneSignalDeferred=window.OneSignalDeferred||[];
if(location.hostname.endsWith('lemarteaurdc.com')){
 OneSignalDeferred.push(async function(OneSignal){
  try{
   await OneSignal.init({appId:"35371817-cf87-4261-b8a0-a0ce228f38c8",serviceWorkerPath:"/sw.js",serviceWorkerParam:{scope:"/"}});
   const bell=$('bell');
   const upd=()=>{const on=OneSignal.Notifications.permission&&OneSignal.User.PushSubscription.optedIn;bell.hidden=false;bell.textContent=on?'Flash infos activés ✓':'Recevoir les flash infos';bell.disabled=!!on};
   if(OneSignal.Notifications.isPushSupported()){upd();OneSignal.Notifications.addEventListener('permissionChange',upd);OneSignal.User.PushSubscription.addEventListener('change',upd);
    bell.onclick=async()=>{try{await OneSignal.Notifications.requestPermission();await OneSignal.User.PushSubscription.optIn()}catch(e){}upd()}}
  }catch(e){console.warn('OneSignal',e)}
 });
 const sdk=document.createElement('script');
 sdk.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
 document.head.appendChild(sdk);
}
// ---------- Application installable
if('serviceWorker' in navigator&&location.protocol==='https:'){navigator.serviceWorker.register('/sw.js').catch(()=>{})}
{let dp=null;const ib=$('inst');const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
 const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();dp=e;if(!standalone)ib.hidden=false});
 if(ios&&!standalone&&location.protocol==='https:')ib.hidden=false;
 ib.onclick=async()=>{if(dp){dp.prompt();const r=await dp.userChoice;if(r.outcome==='accepted')ib.hidden=true;dp=null}else if(ios){$('ioshelp').hidden=false}};
 $('iosx').onclick=()=>{$('ioshelp').hidden=true};
 addEventListener('appinstalled',()=>{ib.hidden=true});}
if (location.hash && location.hash !== '#view') route();
initRep();
