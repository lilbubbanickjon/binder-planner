'use strict';
(async()=>{
const [D,SC]=await Promise.all([fetch('data/pokedex.json').then(r=>r.json()),fetch('data/spritecolors.json').then(r=>r.json()).catch(()=>[])]);
const $=s=>document.querySelector(s),esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const IC={chev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg>',
  up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  gear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  list:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  shuffle:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3M18 5l2 2-2 2M18 15l2 2-2 2"/></svg>',
  grid:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="8" height="16" rx="1.5"/><rect x="13" y="4" width="8" height="16" rx="1.5"/><path d="M5.5 8h3M5.5 12h3M15.5 8h3M15.5 12h3"/></svg>',
  file:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M12 18v-6M9 15l3 3 3-3"/></svg>'};
/* ---------- storage: the server is the source of truth; this browser keeps a cache ---------- */
// mode: 'server' (signed in), 'login' (server found, not signed in), 'local' (no server, e.g. a static preview)
const Backend=(()=>{
  const ls={get(k){try{return JSON.parse(localStorage.getItem('dexsync-'+k))}catch(e){return null}},set(k,v){try{v==null?localStorage.removeItem('dexsync-'+k):localStorage.setItem('dexsync-'+k,JSON.stringify(v))}catch(e){}}};
  let mode='local',version=ls.get('version')||0,pending=ls.get('pending')||[],busy=false,timer=0,last=0,offline=false,info={};
  let onRemote=()=>{},onStatus=()=>{};
  const H={'Content-Type':'application/json','X-Requested-With':'binder-planner'};
  const api=(p,o={})=>fetch(p,{credentials:'same-origin',cache:'no-store',...o,headers:{...H,...(o.headers||{})}});
  const lsKeys=()=>{const a=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('dexb-')&&k!=='dexb-coll')a.push(k.slice(5))}return a};
  function applyLocal(o){const k='dexb-'+o.key,cur=(()=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}})();let v;
    if(o.t==='set')v=o.v;else if(o.t==='del'){localStorage.removeItem(k);return}
    else if(o.t==='have'){v=(Array.isArray(cur)?cur:[]).filter(x=>x!==o.k);if(o.on)v.push(o.k)}
    else if(o.t==='map'){v=cur&&typeof cur==='object'&&!Array.isArray(cur)?cur:{};if(o.v==null)delete v[o.field];else v[o.field]=o.v}
    try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
  function applyRemote(data){const keep=new Set(Object.keys(data));
    for(const [k,v] of Object.entries(data))try{localStorage.setItem('dexb-'+k,JSON.stringify(v))}catch(e){}
    for(const k of lsKeys())if(!keep.has(k))localStorage.removeItem('dexb-'+k);
    for(const o of pending)applyLocal(o)}            // changes not yet on the server stay applied
  const ago=t=>{const s=(Date.now()-t)/1000;return s<60?'just now':s<3600?Math.round(s/60)+' min ago':new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
  function status(){onStatus({mode,offline,pending:pending.length,text:mode!=='server'?'':offline?`Offline — ${pending.length} change${pending.length===1?'':'s'} waiting`:pending.length?'Saving…':`Saved to server ${last?ago(last):''}`})}
  async function detect(){try{const r=await fetch('api/me',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw 0;info=await r.json();mode=info.authed?'server':'login'}catch(e){mode='local'}status();return mode}
  async function pull(){if(mode!=='server'||busy)return false;if(pending.length){await push();if(pending.length)return false}
    try{const r=await api('api/state');if(r.status===401){mode='login';status();onRemote('login');return false}if(!r.ok)throw 0;const j=await r.json();offline=false;last=Date.now();
      if(j.version!==version){applyRemote(j.data||{});version=j.version;ls.set('version',version);status();return true}}catch(e){offline=true}status();return false}
  async function push(){if(mode!=='server'||busy||!pending.length)return;busy=true;const n=pending.length;let gap=false;
    try{const r=await api('api/ops',{method:'POST',body:JSON.stringify({ops:pending.slice(0,n)})});
      if(r.status===401){mode='login';onRemote('login');return}if(!r.ok)throw 0;const j=await r.json();
      pending=pending.slice(n);ls.set('pending',pending);gap=j.version!==version+1;version=j.version;ls.set('version',version);offline=false;last=Date.now()}
    catch(e){offline=true}finally{busy=false;status()}
    if(gap&&await pull())onRemote('state');
    if(pending.length&&!offline)timer=setTimeout(push,400)}
  function op(o){if(mode!=='server')return;pending.push(o);ls.set('pending',pending);clearTimeout(timer);timer=setTimeout(push,500);status()}
  async function collection(){if(mode!=='server')return null;const tag=ls.get('ctag');
    const r=await api('api/collection',{headers:tag?{'If-None-Match':tag}:{}});
    if(r.status===304){try{return JSON.parse(localStorage.getItem('dexb-coll'))}catch(e){}}
    if(!r.ok)throw new Error('Couldn’t load your collection');const txt=await r.text();if(txt==='null')return null;
    try{localStorage.setItem('dexb-coll',txt);ls.set('ctag',r.headers.get('ETag'))}catch(e){ls.set('ctag',null)}
    return JSON.parse(txt)}
  async function upload(file){const r=await fetch('api/import',{method:'POST',credentials:'same-origin',body:file,headers:{'X-Requested-With':'binder-planner','Content-Type':'text/csv','X-File-Name':encodeURIComponent(file.name||'dex.csv')}});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Upload failed');return j}
  async function login(password){const r=await api('api/login',{method:'POST',body:JSON.stringify({password})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Sign-in failed');mode='server';return true}
  async function logout(){await api('api/logout',{method:'POST'}).catch(()=>{});mode='login';status()}
  async function setinfo(q){if(mode!=='server')return null;try{const r=await api('api/setinfo',{method:'POST',body:JSON.stringify(q)});return r.ok?r.json():{error:r.status}}catch(e){return {error:'offline'}}}
  async function imports(){if(mode!=='server')return[];const r=await api('api/imports');return r.ok?r.json():[]}
  async function serverEmpty(){const r=await api('api/state');if(!r.ok)return false;const j=await r.json();return !Object.keys(j.data||{}).length}
  async function sendAll(){const ops=lsKeys().map(k=>{try{return {t:'set',key:k,v:JSON.parse(localStorage.getItem('dexb-'+k))}}catch(e){return null}}).filter(Boolean);pending.push(...ops);ls.set('pending',pending);await push();return ops.length}
  setInterval(async()=>{if(document.visibilityState==='visible'&&mode==='server'&&await pull())onRemote('state')},45000);
  addEventListener('visibilitychange',async()=>{if(mode!=='server')return;if(document.visibilityState==='visible'){if(await pull())onRemote('state');onRemote('collection')}else push()});
  addEventListener('online',()=>push());
  return {detect,pull,push,op,collection,upload,login,logout,imports,setinfo,serverEmpty,sendAll,localKeys:lsKeys,status,get mode(){return mode},get info(){return info},set onRemote(f){onRemote=f},set onStatus(f){onStatus=f}};
})();
const store={get(k,d){try{const v=localStorage.getItem('dexb-'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v,op){try{localStorage.setItem('dexb-'+k,JSON.stringify(v))}catch(e){}Backend.op(op||{t:'set',key:k,v})}};
/* ---------- binders ---------- */
const GENS=[1,152,252,387,494,650,722,810,906],GN=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
const SETN={BS:'Base Set',JU:'Jungle',FO:'Fossil',TR:'Team Rocket',G1:'Gym Heroes',PR:'Wizards Promos'};
const EC={Fire:'#e8542c',Water:'#2f86d6',Grass:'#3f9a3a',Lightning:'#e2b310',Psychic:'#8b4fb8',Fighting:'#a85a2a','Double Colorless':'#8d8f94',Potion:'#5aa58e','Full Heal':'#5aa58e'};
const pad=n=>'#'+String(n).padStart(4,'0');
const dex=lang=>D.en.map((n,i)=>({k:i+1,num:i+1,lab:pad(i+1),name:lang==='jp'?D.jp[i]:n,en:n,sp:i+1,grp:GENS.indexOf(i+1)}));
const set=codes=>codes.flatMap(c=>D.sets[c].map(([s,no,tot,name,r,dx,kind],j)=>({k:s+no,num:no,lab:`${s} ${no}/${tot}`,name,en:name,sp:dx,kind,r,grp:j?-1:codes.indexOf(c),set:s,setName:SETN[s]})));
const B={
 'national-en':{sec:'National Dex',kind:'dex',dex:true,loc:'en',t:'National Dex',s:'English',items:dex('en'),groups:GN,gl:'Start each generation on a new page',def:{layout:'4x4',ppb:30,right:true,gennew:false}},
 'national-jp':{sec:'National Dex',kind:'dex',dex:true,loc:'jp',t:'National Dex',s:'Japanese',jp:true,items:dex('jp'),groups:GN,gl:'Start each generation on a new page',def:{layout:'4x4',ppb:30,right:true,gennew:false}},
 'base-jungle':{sec:'Vintage',kind:'vintage',t:'Base · Jungle · Fossil',s:'Top-loader folder 1',items:set(['BS','JU','FO']),groups:['Base Set','Jungle','Fossil'],gl:'Start each set on a new page',def:{layout:'3x3',ppb:36,right:true,gennew:true}},
 'fossil-rocket':{sec:'Vintage',kind:'vintage',t:'Rocket · Gym · Promos',s:'Top-loader folder 2',items:set(['TR','G1','PR']),groups:['Team Rocket','Gym Heroes','Wizards Promos'],gl:'Start each set on a new page',def:{layout:'3x3',ppb:36,right:true,gennew:true}}};
{const old=store.get('have',null),os=store.get('s',null);if(old&&!store.get('have-national-en',null)){store.set('have-national-en',old);if(os)store.set('s-national-en',os)}}
let cur,S,have,place={},items,picks={},pages=[],vols=[];
let FSI={},COLL=null,AN=null,COMPLETE=null,WEIGHTS=null,SETF='',PSTEP=1,INF=new Map(),SETVAR={},NH=null,SETINFO={},SIREQ=new Set();
function clearInf(){INF.clear();NH=null}
let NHQ='',NHSORT='set';
function nhRows(ids,{groups=true,judge=true}={}){const cs=ids.map(id=>AN&&AN.cards[id]).filter(Boolean);if(!cs.length)return '';
  const byNum=(a,c)=>a.set.localeCompare(c.set)||parseInt(a.num)-parseInt(c.num)||a.variant.localeCompare(c.variant);
  const order=NHSORT==='name'?(a,c)=>a.name.localeCompare(c.name)||byNum(a,c):NHSORT==='recent'?(a,c)=>ids.indexOf(c.id)-ids.indexOf(a.id):byNum;
  cs.sort(order);let h='',last='';
  const verdict=o=>{if(!judge||!o.sp)return '';const b=B['national-'+o.loc];if(!b)return '';const it=b.items.find(x=>x.sp===o.sp);if(!it)return '';
    const cur_=withBinder('national-'+o.loc,()=>{const i=info(it);return i&&i.pick}),score=o.score||0;
    if(!cur_)return '<em class="nv up">Would fill an empty pocket</em>';return score>(cur_.score||0)+.5?'<em class="nv up">Would beat your current card</em>':'<em class="nv">Current card is as good</em>'};
  for(const o of cs){const g=`${o.loc==='jp'?'JP':'EN'} · ${o.set}`;
    if(groups&&NHSORT!=='name'&&NHSORT!=='recent'&&g!==last){last=g;const n=cs.filter(x=>`${x.loc==='jp'?'JP':'EN'} · ${x.set}`===g).length;
      h+=`<li class="nhg"><b>${esc(g)}</b>${n>1?`<button class="btn sm ghost" data-unnhset="${esc(o.loc+'|'+o.set)}">Restore all ${n}</button>`:''}</li>`}
    h+=`<li data-nhrow="${esc(o.id)}"><span class="num">${esc(String(o.num).split('/')[0])}</span><span class="t"><b>${esc(o.name)}</b><small>${groups&&NHSORT==='set'?'':esc(o.set)+' · '}${esc(o.variant)}${o.label?' · '+esc(o.label):''}</small>${verdict(o)}</span><span class="acts"><button class="btn sm" data-unnh="${esc(o.id)}">Restore</button></span></li>`}
  return h}
function renderNh(){const el=$('#nhlist');if(!el)return;const q=NHQ.trim().toLowerCase();
  const ids=[...nh()].filter(id=>{const o=AN&&AN.cards[id];return o&&(!q||`${o.name} ${o.set} ${o.num} ${o.variant}`.toLowerCase().includes(q))});
  el.innerHTML=ids.length?nhRows(ids):`<li class="nhg"><span>${nh().size?'No matches':'Nothing marked “not here”'}</span></li>`;
  const sm=$('#nhsum');if(sm)sm.textContent=`${nh().size} card${nh().size===1?'':'s'} skipped in pull lists`}
const unNh=ids=>{const s=new Set(store.get('nothere',[]));ids.forEach(i=>s.delete(i));store.set('nothere',[...s]);clearInf();keep(build)};
// cards you've said aren't in your bulk: skipped, so the next best card takes over
const nh=()=>NH||(NH=new Set(store.get('nothere',[])));
const STATIC=Object.keys(B);
const VAB=v=>[...new Set(v.map(x=>x.replace('1st Edition','1st Ed').replace('Unlimited (1999–2000)','Unlimited').replace(/^Normal$/,'Unlimited').replace('Shadowless','Shadowless')))].join(' · ');
const art=it=>it.kind==='x'?'<span class="ic t">?</span>':it.kind==='e'?`<span class="ic" style="--e:${EC[it.name.replace(' Energy','')]||'#777'}">${it.name.startsWith('Double')?'DCE':esc(it.name[0])}</span>`:it.kind==='t'?'<span class="ic t">T</span>':`<span class="sp" style="background-position:${((it.sp-1)%32)*100/31}% ${Math.floor((it.sp-1)/32)*100/32}%"></span>`;
const VINT=/^en\|(Base Set|Jungle|Fossil|Team Rocket)$/;
// every version of a card in a master-set folder belongs in the showcase, not just the version the folder lists
function masterReserved(){const r=Picker.reservedFrom(COLL.folders),cards={};
  for(const [name,rows] of Object.entries(COLL.folders||{})){if(name==='Wishlist'||new Set(rows.map(x=>x[4])).size>12)continue;for(const x of rows)cards[[x[0],x[1],x[3]].join('|')]=name}
  for(const c of COLL.C){const n=cards[[c[0],c[1],c[3]].join('|')],k=[c[0],c[1],c[3],c[5]].join('|');if(n&&!r[k])r[k]=n}return r}
function defaultComplete(sets){return Object.entries(sets).filter(([k,s])=>s.total>=20&&s.pct>=50&&!VINT.test(k)).map(([k])=>k)}
function analyse(){clearInf();try{if(!COLL){AN=null;dynamic();return}const o={weights:WEIGHTS||{},wishlist:(COLL.folders||{}).Wishlist||[],reserved:masterReserved()};
  const keys=COMPLETE||defaultComplete(Picker.analyse(COLL.C,D.en,{...o,complete:[]}).sets);AN=Picker.analyse(COLL.C,D.en,{...o,complete:keys});AN.complete=new Set(keys);
  if(!COMPLETE){COMPLETE=keys;store.set('complete',COMPLETE)}}catch(e){console.error(e);AN=null;toast('Couldn’t read the saved collection — import it again')}dynamic()}
/* binders built from your collection: complete-set binders and the hits binder */
function dynamic(){for(const k of Object.keys(B))if(!STATIC.includes(k))delete B[k];SETVAR={};if(!AN)return;
  for(const c of Object.values(AN.cards)){const m=c.num.match(/^(\d+)\/(\d+)$/);if(m&&+m[1]<=+m[2]&&AN.complete.has(c.key))(SETVAR[c.key+'#'+(+m[1])]||(SETVAR[c.key+'#'+(+m[1])]=[])).push(c.variant)}
  const pickOf=(loc,sp)=>{const ch=store.get('pick-national-'+loc,{})[sp],L=AN[loc][sp]||[];return (L.find(o=>o.id===ch)||L[0]||{}).id};
  const hits=Object.values(AN.cards).filter(c=>c.spec&&c.sp&&!c.folder&&!(c.sp&&pickOf(c.loc,c.sp)===c.id)).sort((a,c)=>a.loc.localeCompare(c.loc)||a.set.localeCompare(c.set)||parseInt(a.num)-parseInt(c.num));
  const own=new Set(COLL.C.map(r=>[r[0],r[1],r[3],r[5]].join('|'))),LN={en:'English',jp:'Japanese'};
  // the showcase binder: each Pokémon's master set (a Dex folder), then the hits that didn't make another binder
  const fneed={},sc=[],sg=[],grpOf=g=>sg[sg.length-1]===g?-1:sg.push(g)-1;
  for(const [fname,rows] of Object.entries(COLL.folders||{})){if(fname==='Wishlist'||!rows.length)continue;
    // a master set wants every version of each card, so expand each folder card to all the versions Dex lists (and any you own)
    if(new Set(rows.map(r=>r[4])).size>12)continue; // a whole-set folder (e.g. Base Set variants) lives in its set's binder
    const seen=new Set(),its=[];
    for(const r of rows){const m=r[3].match(/^(\d+)\s*\/\s*\d+$/),vs=new Set([r[5]]);
      if(m){const lv=(COLL.V||{})[r[0]+'|'+r[1]+'|'+(+m[1])]||[];for(const v of lv)vs.add(v);for(const c of COLL.C)if(c[0]===r[0]&&c[1]===r[1]&&c[3]===r[3])vs.add(c[5]);
        // Dex didn't list this card's versions: ask TCGdex (numbered cards inside the set only; secret rares have one version)
        const mt=r[3].match(/\/\s*(\d+)$/),fk=r[0]+'|'+r[1];if(lv.length<2&&mt&&+m[1]<=+mt[1]){const fi=FSI[fk];if(fi&&fi.cards&&fi.cards[+m[1]])for(const v of SIV(fi.cards[+m[1]].variants))vs.add(v);else if(!fi)(fneed[fk]||(fneed[fk]={loc:r[0],set:r[1],code:r[2]||'',total:+mt[1],nums:new Set()})).nums.add(+m[1])}}
      for(const v of vs){if(/jumbo/i.test(v))continue;const key=[r[0],r[1],r[3],v].join('|');if(seen.has(key))continue;seen.add(key);const sp=AN.speciesOf(r[4]);
        its.push({k:'f:'+key,f:fname,num:parseInt(r[3])||0,lab:`${r[1]} ${r[3]}`,name:r[4],en:r[4],sp,kind:sp?undefined:'t',setName:r[1],loc:r[0],variant:v,owned:own.has(key),spName:sp?D.en[sp-1]:''})}}
    if(new Set(its.map(x=>x.spName)).size>6)continue; // a whole-set folder (e.g. Base Set variants) lives in its set's binder
    const gkey=x=>`${x.spName||'Other'} · ${LN[x.loc]}`;
    its.sort((a,c)=>gkey(a).localeCompare(gkey(c))||a.setName.localeCompare(c.setName)||a.num-c.num||BVO(a.variant)-BVO(c.variant)||a.variant.localeCompare(c.variant));
    for(const x of its){x.grp=grpOf(gkey(x));sc.push(x)}}
  for(const c of hits)sc.push({k:c.id,num:parseInt(c.num)||0,lab:`${c.set} ${c.num}`,name:c.name,en:c.name,sp:c.sp,kind:c.sp?undefined:'t',grp:grpOf('Hits · '+LN[c.loc]),setName:c.set,lbl:[c.label,c.set,c.num.split('/')[0]].filter(Boolean).join(' · ')});
  loadFolderInfo(fneed);
  if(sc.length)B.showcase={sec:'Showcase',kind:'showcase',t:'Showcase',s:'Master sets and hits',items:sc,groups:sg,gl:'Start each Pokémon and the hits on a new page',def:{layout:'2x2',ppb:35,right:true,gennew:true}};
  // the complete-set boxes: one per language, set by set in number order
  for(const loc of ['en','jp']){const keys=[...AN.complete].filter(k=>AN.sets[k]&&AN.sets[k].loc===loc).sort((a,c)=>AN.sets[a].set.localeCompare(AN.sets[c].set));if(!keys.length)continue;
    const its=[],groups=[],tr={};
    // trainers and energy among the special cards (numbered past the set) sit behind their set in the box
    for(const c of Object.values(AN.cards)){if(c.loc!==loc||c.sp||!c.spec||c.folder)continue;const t=tr[c.key+'|'+c.num]||(tr[c.key+'|'+c.num]={c,vars:[]});t.vars.push(c.variant)}
    const trOf=key=>Object.values(tr).filter(t=>t.c.key===key).sort((a,c)=>parseInt(a.c.num)-parseInt(c.c.num)).map(t=>({k:'tr:'+t.c.key+'|'+t.c.num,num:parseInt(t.c.num)||0,lab:`${t.c.set} ${t.c.num}`,name:t.c.name,en:t.c.name,sp:0,kind:'t',grp:-1,setName:t.c.set,tr:t.vars,trLabel:t.c.label}));
    for(const key of keys){const s=AN.sets[key],g=groups.push(s.set)-1;
      for(let n=1;n<=s.total;n++){const name=(COLL.names||{})[key+'|'+n]||'',sp=name?AN.speciesOf(name):0;
        its.push({k:key+'#'+n,num:n,lab:`${s.set} ${n}/${s.total}`,name:name||'Unnamed card',en:name||`${s.set} ${n}`,sp,kind:sp?undefined:name?'t':'x',grp:n===1?g:-1,setName:s.set,cs:key})}
      its.push(...trOf(key))}
    const rest=Object.keys(tr).map(k=>tr[k].c.key).filter((k,i,a)=>!keys.includes(k)&&a.indexOf(k)===i).sort((a,c)=>a.localeCompare(c)).flatMap(trOf);
    if(rest.length){rest[0].grp=groups.push('Other trainers & energy')-1;its.push(...rest)}
    B['box-'+loc]={sec:'Boxes',kind:'box',loc,t:'Complete sets',s:loc==='jp'?'Japanese box':'English box',jp:loc==='jp',items:its,groups,gl:'',def:{layout:'4x4',ppb:0,right:true,gennew:true}}}}
const varShort=o=>o.variant==='Normal'?'':o.variant==='Reverse Holo'?' · RH':/Ball/.test(o.variant)?' · Ball':o.variant==='Holo'&&!o.spec?' · Holo':'';
const fmt=o=>`${o.label?o.label+' · ':''}${o.set} ${o.num.split('/')[0]}${varShort(o)}`;
const strip=o=>`${o.label?o.label+' · ':''}${o.num.split('/')[0]}${varShort(o).replace(' · ',' ')} · ${o.set}`;
const better=(a,b)=>a.id!==b.id&&a.score>=b.score+8;
function info(it){
  if(!AN||!it)return null;if(INF.has(it.k))return INF.get(it.k);const r=info_(it);INF.set(it.k,r);return r}
function info_(it){const b=B[cur];
  if(b.dex){const ch=picks[it.k],all=AN[b.loc][it.sp]||[],placed=have.has(it.k);let opts=all.filter(o=>o.id===ch||!nh().has(o.id));
    // a complete-set or folder card that's already in the binder proves you had a spare: drop its ×spare penalty
    const pc=placed&&ch&&opts.find(o=>o.id===ch);
    if(pc&&pc.tier===2){const sc=Math.round((pc.base+(pc.lift||0)+(pc.bonus||0))*10)/10;
      opts=opts.map(o=>o.id===ch?{...o,score:sc,parts:[...(o.parts||[]).filter(s=>!/^×/.test(s)),'in your binder, so you had a spare']}:o).sort((a,c)=>c.score-a.score);
      const top=opts[0].score||1;opts=opts.map(o=>({...o,fit:Math.round(o.score*100/top)}))}
    const pick=opts.find(o=>o.id===ch)||opts[0]||null,best=opts[0],skipped=all.filter(o=>o.id!==ch&&nh().has(o.id));let st='';
    if(placed&&!opts.length)st='nocard';
    else if(placed&&ch&&!opts.some(o=>o.id===ch))st='gone';
    else if(placed&&pick&&best&&best.id!==pick.id&&better(best,pick))st='up';
    const wish=!pick&&!placed?(AN.wish[b.loc]||{})[it.sp]:null;
    return {opts,skipped,pick,best,st,wish,cls:(pick?'t'+pick.tier:'none')+(st?' '+st:'')+(wish?' wish':''),line:pick?(pick.tier===2?'If spare · ':'')+strip(pick):st==='nocard'?'Ticked, no card':wish?'On your wishlist':''}}
  if(it.lbl)return {vars:[it.lbl],pick:1,st:'',cls:'t0',line:it.lbl};
  if(it.f){const v=it.variant==='Normal'?'':' · '+it.variant.replace('Reverse Holo','RH');return it.owned?{vars:[it.variant],pick:1,st:'',cls:'t1',line:`${it.setName}${v}`}:{vars:[],pick:null,st:'',cls:'none',line:`Missing · ${it.setName}${v}`}}
  if(b.kind==='box')return boxInfo(it);
  const v=AN.vintage[it.k];return {vars:v||[],pick:v?1:null,st:'',cls:v?'t1':'none',line:v?VAB(v):''};
}
const SIV=v=>v?[v.normal&&'Normal',v.holo&&'Holo',v.reverse&&'Reverse Holo'].filter(Boolean):[];
function boxInfo(it){if(it.tr)return {vars:it.tr,own:it.tr,miss:[],tot:0,got:0,pick:1,full:true,st:'',cls:'t1',line:''};
  {const own=(SETVAR[it.k]||[]).filter(BOXV),listed=((COLL.V||{})[it.cs+'|'+it.num]||[]).filter(BOXV),all=[...new Set([...listed,...own])].sort((a,c)=>BVO(a)-BVO(c));
    const miss=all.filter(x=>!own.includes(x)),tot=all.length||1,have_=all.length?all.length-miss.length:0;
    if(!all.length){const si=SETINFO[it.cs],c=si&&si.cards&&si.cards[it.num];
      if(c){const v=SIV(c.variants);return {vars:v,own:[],miss:v.length?v:['?'],tot:v.length||1,got:0,pick:null,full:false,st:'',cls:'none',nm:c.name,img:c.image,rar:c.rarity,line:v.length?'':'Versions unknown',ext:1}}
      return {vars:[],own:[],miss:['?'],tot:1,got:0,pick:null,full:false,st:'',cls:'none',line:si?(si.found===false||si.error?'Not listed in Dex · lookup found nothing':'Not listed in Dex'):'Not listed in Dex · looking up…'}}
    return {vars:all,own,miss,tot,got:have_,pick:have_?1:null,full:!miss.length&&all.length>0,st:'',cls:have_?'t1':'none',line:''}}}
// look up names for cards Dex has never listed (server only), one request per set
// versions for master-set folder cards Dex never listed, one request per set; rebuild the showcase when they arrive
function loadFolderInfo(need){if(Backend.mode!=='server')return;for(const [fk,q] of Object.entries(need)){if(FSI[fk])continue;FSI[fk]={pending:true};
  Backend.setinfo({loc:q.loc,set:q.set,code:q.code,total:q.total,nums:[...q.nums]}).then(r=>{FSI[fk]=r&&r.found?r:{found:false};dynamic();if(cur==='showcase')keep(build)})}}
function loadSetInfo(keys){for(const key of keys){if(SIREQ.has(key))continue;const s=AN.sets[key];if(!s)continue;
  const nums=[];for(let n=1;n<=s.total;n++)if(!((COLL.V||{})[key+'|'+n]||[]).length&&!(SETVAR[key+'#'+n]||[]).length)nums.push(n);
  SIREQ.add(key);if(!nums.length)continue;if(Backend.mode!=='server'){SETINFO[key]={found:false};continue}
  Backend.setinfo({loc:s.loc,set:s.set,code:s.code||'',total:s.total,nums}).then(r=>{SETINFO[key]=r||{found:false};if(B[cur]&&B[cur].kind==='box')keep(build)})}}
const buyQ=(it,inf)=>{const s=AN.sets[it.cs]||{},jp=s.loc==='jp',nm=inf.nm||it.name,v=inf.miss.length===1&&inf.miss[0]!=='Normal'&&inf.miss[0]!=='?'?' '+inf.miss[0].toLowerCase():'';
  return `${/^[\x20-\x7e]+$/.test(nm)&&nm!=='Unnamed card'?nm+' ':''}${s.set} ${it.num}/${s.total}${v}${jp?' japanese':''}`};
const buyLinks=(it,inf)=>{const q=encodeURIComponent(buyQ(it,inf)),jp=(AN.sets[it.cs]||{}).loc==='jp';
  return `<span class="buy"><a href="https://www.ebay.com.au/sch/i.html?_nkw=${q}" target="_blank" rel="noopener">eBay</a><a href="https://www.tcgplayer.com/search/${jp?'pokemon-japan':'pokemon'}/product?q=${q}" target="_blank" rel="noopener">TCGplayer</a></span>`};
/* what a pocket needs from a given set (or from anywhere, SETF='*') */
function rel(it,inf,key=SETF){if(!key||!inf)return null;const b=B[cur];
  if(!b.dex){if(have.has(it.k)||!inf.pick)return null;return {k:'fill',o:{num:String(it.num),name:it.name,set:it.setName,variant:'Normal',label:'',vars:inf.vars,tier:1}}}
  const p=inf.pick;
  if(key==='*'){if(have.has(it.k))return inf.st==='up'?{k:'up',o:inf.best}:null;return p?{k:p.tier===2?'box':'fill',o:p}:null}
  const x=inf.opts.find(o=>o.key===key);if(!x)return null;
  if(have.has(it.k))return !p||better(x,p)?{k:'up',o:x}:null;
  if(p&&p.id===x.id)return {k:x.tier===2?'box':'fill',o:x};
  return {k:'alt',o:x,p}}
/* ---------- the look: each binder's real colour, and a drawing of it filled to match ---------- */
const LOOK={'national-en':{col:'#24212A',cover:'#151318'},'national-jp':{col:'#3CCB5A',cover:'#22A843',greenBg:1},'base-jungle':{col:'#EEECE7',cover:'#FFFFFF'},'fossil-rocket':{col:'#EEECE7',cover:'#FFFFFF'},showcase:{col:'#24212A',cover:'#151318',border:'rainbow'},box:{col:'#D8BD9A'}};
const look=id=>LOOK[id]||(B[id]&&B[id].kind==='box'?LOOK.box:LOOK['national-en']);
const inkOn=c=>Art.lum(c)>.42?'#17141b':'#ffffff';
const KINDOF={'4x4':'dex16','3x4':'dex12','3x3':'folder9','2x2':'show4'};
const setAbbr=n=>{const w=String(n).replace(/\bex\b/i,'').trim().split(/\s+/);if(/^\d/.test(w[0]))return (w[0].replace(/\D/g,'')+(w[1]||'')[0]).toUpperCase();return (w.length>1?w[0][0]+w[1].slice(0,2):w[0].slice(0,3)).toUpperCase()};
function binderArt(id,o={}){const b=B[id];if(!b)return '';const L=look(id);
  if(b.kind==='box'){const sets=[];for(const it of b.items){if(it.grp>=0)sets.push({label:setAbbr(b.groups[it.grp]),got:0,tot:0});const x=boxInfo(it),s=sets[sets.length-1];s.got+=x.got;s.tot+=x.tot}
    return Art.box({color:L.col,label:b.loc==='jp'?'JP SETS':'EN SETS',sets:sets.map(s=>({label:s.label,size:s.tot||1,fill:s.tot?s.got/s.tot:0}))})}
  const st=Object.assign({},b.def,store.get('s-'+id,{})),kind=KINDOF[st.layout]||'dex16',N=Art.slotsOf(kind);
  const hv=id===cur?have:new Set(store.get('have-'+id,[])),pk=id===cur?picks:store.get('pick-'+id,{});
  const placed=b.items.filter(it=>hv.has(it.k)),n=placed.length?Math.max(1,Math.round(N*placed.length/b.items.length)):0;
  const slots=placed.slice(0,n).map(it=>({sp:it.sp,tint:SC[it.sp-1],special:!!(it.lbl||(pk[it.k]&&AN&&AN.cards[pk[it.k]]&&AN.cards[pk[it.k]].spec))}));
  return Art.binder(kind,{color:L.col,cover:L.cover,border:L.border,slots,...o})}
const isIn=(it,inf)=>B[cur].kind==='box'?!!(inf&&inf.full):have.has(it.k);
// a master-set box holds one of each set version: normal, holo, reverse holo, ball and energy reverse holos. Promo stamps don't count
const BOXV=v=>/^(Normal|Holo|Reverse Holo|Cosmos Holo|.+ Ball Holo|Team Rocket Holo)$/.test(v),BVO=v=>['Normal','Holo','Reverse Holo','Cosmos Holo'].indexOf(v)+1||9,BVS=v=>v.replace('Reverse Holo','RH').replace(' Ball Holo',' Ball').replace('Team Rocket Holo','Rocket RH');
function matches(it,inf){if(!inf)return S.show==='placed'?have.has(it.k):S.show==='all';const s=S.show,pl=isIn(it,inf);
  const ok=s==='placed'?pl:s==='pull'?inf.pick&&!pl:s==='none'?(B[cur].kind==='box'?!pl:!inf.pick&&!pl):s==='up'?!!inf.st:true;
  return ok&&(!SETF||!!rel(it,inf))}
/* ---------- summary ---------- */
function counts(){if(B[cur].kind==='box'){let got=0,tot=0,rows=0;for(const it of items){const inf=info(it);if(!inf)continue;got+=inf.got;tot+=inf.tot;if(!inf.full)rows++}return{placed:got,pull:0,none:tot-got,up:0,tot,rows}}
  let placed=0,pull=0,none=0,up=0;for(const it of items){const inf=info(it),pl=isIn(it,inf);if(pl)placed++;else if(inf&&inf.pick)pull++;else none++;if(inf&&inf.st)up++}return{placed,pull,none,up}}
function hero(){const b=B[cur],c=counts(),T=b.kind==='box'&&c.tot?c.tot:items.length,pct=Math.round(c.placed*1000/T)/10,bx=b.kind==='box';
  const vol=bx?` · ${b.groups.length} sets${COLL&&!COLL.V?' · re-import to see missing versions':''}`:vols.length>1?` · ${vols.length} binders of ${S.ppb} pages`:` · ${pages.length} pages`;
  const chip=(id,label,n,col)=>`<button class="stat" data-show="${id}" aria-pressed="${S.show===id}"><i style="--c:${col}"></i><b>${n.toLocaleString()}</b>${label}</button>`;
  const L=look(cur),hh=$('#hero');hh.style.setProperty('--hc',L.col);hh.style.setProperty('--hi',inkOn(L.col));hh.classList.toggle('gbg',!!L.greenBg);hh.classList.toggle('rbw',L.border==='rainbow');hh.classList.toggle('lt',Art.lum(L.col)>.7);
  let h=`<div class="hart" style="view-transition-name:art-${cur}">${binderArt(cur)}</div><div class="htx"><h1>${esc(b.t)}${b.jp?'<span class="jp">日本語</span>':''}</h1><p class="lede">${esc(b.s)} · ${T.toLocaleString()} ${b.dex?'Pokémon':'cards'}${vol}</p></div>
    <div class="ring"><b>${pct}%</b>${c.placed.toLocaleString()} of ${T.toLocaleString()} ${bx?'in the box':'in the binder'}</div>
    <div class="meter" aria-hidden="true"><i class="m1" style="width:${c.placed*100/T}%"></i>${AN?`<i class="m2" style="width:${c.pull*100/T}%"></i>`:''}</div>`;
  if(AN&&bx)h+=`<div class="stats">${chip('placed','in the box',c.placed,'var(--green)')}${chip('none',`missing · ${c.rows} card${c.rows===1?'':'s'}`,c.none,'var(--line)')}${c.up?chip('up','to swap',c.up,'var(--red)'):''}</div>`;
  else if(AN)h+=`<div class="stats">${chip('placed','in binder',c.placed,'var(--green)')}${chip('pull','ready to pull',c.pull,'color-mix(in srgb,var(--ink) 55%,var(--line))')}${chip('none',b.dex?'still to find':'not owned',c.none,'var(--line)')}${c.up?chip('up','to check',c.up,'var(--red)'):''}</div>`;
  else h+=`<div class="onboard" id="drop"><span class="oi">${IC.file}</span><div><b>Load your Dex collection</b><p>In the Dex app, export your collection as CSV, then drop it here. The planner picks the best card you own for every pocket.</p></div><label class="btn pri file">Choose CSV<input type="file" accept=".csv,text/csv" data-import></label></div>`;
  $('#hero').innerHTML=h}
/* ---------- binder ---------- */
function open(id){
  if(id==='hits'||/^folder-/.test(id))id='showcase';else{const o=/^sets?-(en|jp)/.exec(id||'');if(o)id='box-'+o[1]}
  if(id==='showcase'){dynamic();if(B.showcase&&store.get('have-showcase',null)==null){const old=['hits',...Object.keys((COLL&&COLL.folders)||{}).map(f=>'folder-'+f.toLowerCase().replace(/[^a-z0-9]+/g,'-'))].flatMap(k=>store.get('have-'+k,[]));if(old.length)store.set('have-showcase',[...new Set(old)])}}
  if(!B[id])id='national-en';cur=id;const b=B[id];items=b.items;clearInf();$('#pullbtn').hidden=$('#fab').hidden=b.kind==='box';if(b.kind==='box'&&$('#pp').open){$('#pp').close();document.body.classList.remove('side')}
  S=Object.assign({view:false,dim:false,show:'all'},b.def,store.get('s-'+id,{}));if(!['all','placed','pull','none','up'].includes(S.show))S.show='all';
  have=new Set(store.get('have-'+id,[]));picks=store.get('pick-'+id,{});SETF='';
  $('#bname').textContent=b.t;$('#bsub').textContent=b.s;document.title=b.t+' · Binder Planner';
  document.documentElement.lang=b.jp?'ja':'en';$('#q').value='';$('#qres').hidden=true;
  build();if($('#pp').open&&b.kind!=='box')pullPanel();if($('#sp').open)settings();
}
function build(){
  if(B[cur].kind==='box')return buildBox();
  const b=B[cur],[c,r]=S.layout.split('x').map(Number),per=c*r,slots=[];
  items.forEach((it,i)=>{if(S.gennew&&i>0&&it.grp>0)while(slots.length%per)slots.push(null);slots.push(it)});
  while(slots.length%per)slots.push(null);
  pages=[];for(let i=0;i<slots.length;i+=per)pages.push(slots.slice(i,i+per));
  place={};pages.forEach((p,pi)=>p.forEach((it,si)=>{if(it)place[it.k]={page:pi+1,row:Math.floor(si/c)+1,col:si%c+1}}));
  const ppb=S.ppb>0?S.ppb:1e9;vols=[];
  for(let i=0;i<pages.length;i+=ppb)vols.push(pages.slice(i,i+ppb).map((p,k)=>({p,num:i+k+1,local:k+1})));
  const b_=b,pop=$('#pp').open;clearInf();
  const slot=slotHTML;
  const _unused=it=>{if(!it)return '<div class="slot empty"></div>';const h=have.has(it.k),inf=info(it),r=pop&&SETF?rel(it,inf):null;
    const line=r?({up:'↑ ',box:'If spare · ',fill:'',alt:'Alt · '}[r.k]+(b.dex?strip(r.o):r.o.vars.join(' · '))):inf?inf.line:'';
    const flag=inf&&inf.st?`<span class="flag">${inf.st==='up'?'↑ better':'check'}</span>`:'';
    return `<div class="slot${h?' have':''}${inf?' '+inf.cls:''}${matches(it,inf)?' match':''}" data-k="${it.k}" role="button" tabindex="0" aria-label="${esc(it.lab+' '+it.en+(h?', in binder':''))}"><span class="no">${esc(it.set?it.num:it.num)}</span>${flag}<button class="tk" data-t="${it.k}" aria-label="${h?'Remove from':'Mark in'} binder: ${esc(it.en)}" aria-pressed="${h}"></button>${art(it)}<span class="nm">${esc(it.name)}${it.r?`<span class="rr ${it.r}">${RS[it.r]}</span>`:''}</span>${b.jp?`<span class="en2">${esc(it.en)}</span>`:''}${inf?`<span class="pk">${esc(line)}</span>`:''}</div>`};
  const pageHTML=pg=>{const ns=pg.p.filter(Boolean);
    const where=S.right?`sheet ${Math.ceil(pg.local/2)} · ${pg.local%2?'front':'back'}`:`${pg.local%2?'left':'right'} page`;
    const rng=ns.length?(b.kind!=='dex'?(ns[0].setName===ns[ns.length-1].setName?`${ns[0].setName} ${ns[0].num}–${ns[ns.length-1].num}`:`${ns[0].setName} ${ns[0].num} – ${ns[ns.length-1].setName} ${ns[ns.length-1].num}`):pad(ns[0].num)+'–'+pad(ns[ns.length-1].num)):'';
    return `<section class="page" id="p${pg.num}"><div class="ph"><b>Page ${pg.num}</b><span>${esc(rng)}</span><span>${where}</span></div><div class="grid" style="--cols:${c}">${pg.p.map(slot).join('')}</div></section>`};
  const cover=(v,vi)=>{const ns=v.flatMap(x=>x.p).filter(Boolean),n=ns.filter(x=>have.has(x.k)).length;
    return `<div class="cover"><div class="label"><small>${esc(b.t)} · ${esc(b.s)}</small><b>${vols.length>1?'Binder '+(vi+1):esc(b.t)}</b><span>${esc(ns[0].lab)} – ${esc(ns[ns.length-1].lab)}</span><span>${v.length} pages · ${ns.length} pockets</span><div class="lb"><i style="width:${n*100/ns.length}%"></i></div><em>${n} placed</em></div></div>`};
  let h='';
  vols.forEach((v,vi)=>{
    if(S.view||!S.right){if(vols.length>1){const ns=v.flatMap(x=>x.p).filter(Boolean);h+=`<div class="vol">Binder ${vi+1} · ${esc(ns[0].lab)}–${esc(ns[ns.length-1].lab)}</div>`}}
    if(S.view){v.forEach(pg=>h+=`<div class="spread">${pageHTML(pg)}</div>`);return}
    const seq=S.right?['cover',...v]:[...v];if(seq.length%2)seq.push(null);
    for(let i=0;i<seq.length;i+=2)h+=`<div class="spread">${[seq[i],seq[i+1]].map(x=>x==='cover'?cover(v,vi):x?pageHTML(x):'<div></div>').join('')}</div>`;
  });
  const m=$('#m');m.innerHTML=h;m.className=[S.view?'single':'',S.dim?'dim':'',c<=3?'c3':'c4',c===2?'c2':'',b.jp?'jp':'',AN?'coll':'',(S.show!=='all'||(pop&&SETF))?'filt':''].join(' ');
  const firsts=items.filter(it=>it.grp>=0);
  $('#gens').innerHTML=firsts.map(it=>`<button data-k="${it.k}">${b.dex?`Gen ${it.grp+1} · `:''}${esc(b.groups[it.grp]||'')}<span>p${place[it.k].page}</span></button>`).join('');
  hero();
}
function buildBox(){const b=B[cur];pages=[];vols=[];place={};clearInf();
  const sets=[];items.forEach(it=>{if(it.grp>=0)sets.push({name:b.groups[it.grp],its:[]});sets[sets.length-1].its.push(it)});
  const row=(it,i,a)=>{const inf=info(it);if(!inf)return '';const sub=it.tr&&(!i||!a[i-1].tr)?`<div class="bsub">${it.cs===undefined&&a.every(x=>x.tr)?'':'Behind the set · '}Trainers &amp; energy</div>`:'';
    const nmx=inf.nm||it.name,artx=inf.img?`<img src="${esc(inf.img)}/low.webp" alt="" loading="lazy">`:inf.nm?art({...it,name:inf.nm,sp:AN.speciesOf(inf.nm),kind:AN.speciesOf(inf.nm)?undefined:'t'}):art(it);
    return sub+`<div class="brow ${inf.full?'own':inf.pick?'part':'miss'}${it.tr?' trn':''}" data-k="${esc(it.k)}"><span class="bno">${it.num}</span><span class="bart">${artx}</span><span class="bnm">${esc(nmx)}${inf.rar?`<small>${esc(inf.rar)}</small>`:''}${!it.tr&&inf.miss&&inf.miss.length?buyLinks(it,inf):''}</span><span class="bvv">${it.tr&&a.every(x=>x.tr)?`<span class="vc">${esc(it.setName)}</span>`:''}${it.tr&&it.trLabel?`<span class="vc">${esc(it.trLabel)}</span>`:''}${inf.vars.length?inf.vars.map(v=>`<span class="vc${inf.own.includes(v)?'':' vx'}">${esc(BVS(v))}</span>`).join(''):`<span class="bln">${esc(inf.line)}</span>`}</span></div>`};
  const f=S.show!=='all';let h='',shown=0;
  sets.forEach((s,i)=>{if(!AN)return;let own=0,tot=0;for(const it of s.its){const x=info(it);own+=x.got;tot+=x.tot}const miss=tot-own,rows=s.its.filter(it=>matches(it,info(it)));
    if(f&&!rows.length)return;shown++;
    h+=`<details class="bx" id="bx${i}"${f?' open':''}><summary><span class="t"><b>${esc(s.name)}</b><small>${tot?`${own} of ${tot} cards${miss?` · ${miss} missing`:' · complete'}`:`${s.its.length} card${s.its.length===1?'':'s'} from sets outside the box`}${tot&&s.its.some(x=>x.tr)?` · ${s.its.filter(x=>x.tr).length} trainer${s.its.filter(x=>x.tr).length===1?'':'s'} behind`:''}</small></span><span class="bxm"><i style="width:${tot?own*100/tot:100}%"></i></span>${IC.chev}</summary><div class="bl">${rows.map(row).join('')}</div></details>`});
  if(!shown)h=`<p class="empty-note">${AN?'Nothing to show for this filter.':'Load your Dex collection to see your complete sets.'}</p>`;
  if(AN)loadSetInfo(sets.map(s=>s.its[0]&&s.its[0].cs).filter(Boolean));
  const m=$('#m');m.innerHTML=`<div class="boxv">${h}</div>`;m.className=['boxmode',b.jp?'jp':'',AN?'coll':''].join(' ');
  $('#gens').innerHTML=sets.map((s,i)=>`<button data-bx="bx${i}">${esc(s.name)}</button>`).join('');
  hero()}
const RS={c:'●',u:'◆',r:'★',h:'★H',s:'★S',p:'PROMO'};
function slotHTML(it){if(!it)return '<div class="slot empty"></div>';const b=B[cur],pop=$('#pp').open,h=have.has(it.k),inf=info(it),r=pop&&SETF?rel(it,inf):null;
  const line=r?({up:'↑ ',box:'If spare · ',fill:'',alt:'Alt · '}[r.k]+(b.dex?strip(r.o):(r.o.vars||[]).join(' · '))):inf?inf.line:'';
  const flag=inf&&inf.st?`<span class="flag">${inf.st==='up'?'↑ better':'check'}</span>`:'';
  return `<div class="slot${h?' have':''}${inf?' '+inf.cls:''}${matches(it,inf)?' match':''}" data-k="${esc(it.k)}" role="button" tabindex="0" aria-label="${esc(it.lab+' '+it.en+(h?', in binder':''))}"><span class="no">${esc(it.num)}</span>${flag}<button class="tk" data-t="${esc(it.k)}" aria-label="${h?'Remove from':'Mark in'} binder: ${esc(it.en)}" aria-pressed="${h}"></button>${art(it)}<span class="nm">${esc(it.name)}${it.r?`<span class="rr ${it.r}">${RS[it.r]}</span>`:''}</span>${b.jp?`<span class="en2">${esc(it.en)}</span>`:''}${inf?`<span class="pk">${esc(line)}</span>`:''}</div>`}
function redraw(k){const it=itemOf(k),el=document.querySelector(`.slot[data-k="${CSS.escape(String(k))}"]`);INF.delete(it.k);if(el)el.outerHTML=slotHTML(it);hero()}
function jump(k){const q=CSS.escape(String(k)),el=document.querySelector(`.slot[data-k="${q}"],.brow[data-k="${q}"]`);if(!el)return;const dt=el.closest('details');if(dt)dt.open=true;document.querySelectorAll('.hit').forEach(e=>e.classList.remove('hit'));el.classList.add('hit');el.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'center'});setTimeout(()=>el.classList.remove('hit'),2600)}
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(e.t);e.t=setTimeout(()=>e.classList.remove('on'),2200)}
const itemOf=k=>items.find(x=>String(x.k)===String(k));
const keep=f=>{const y=scrollY;f();scrollTo(0,y)};
function toggle(k){const it=itemOf(k);if(!it)return;
  if(have.has(it.k))have.delete(it.k);else{have.add(it.k);const inf=info(it);if(B[cur].dex&&inf&&inf.pick&&!picks[it.k])setPick(it.k,inf.pick.id)}
  store.set('have-'+cur,[...have],{t:'have',key:'have-'+cur,k:it.k,on:have.has(it.k)});if(S.show==='all'&&!SETF&&B[cur].kind!=='box')redraw(it.k);else keep(build);if($('#det').open)detail(it.k);if($('#pp').open)pullPanel()}
const save=f=>store.set('s-'+cur,S,{t:'map',key:'s-'+cur,field:f,v:S[f]});
const setPick=(k,id)=>{picks[k]=id;store.set('pick-'+cur,picks,{t:'map',key:'pick-'+cur,field:String(k),v:id})};
/* ---------- pocket detail ---------- */
function detail(k){const it=itemOf(k),b=B[cur],inf=info(it),p=place[it.k],dd=$('#det');dd.dataset.k=it.k;
  {const L=look(cur),o=b.dex&&inf&&inf.pick;dd.style.setProperty('--dc',L.col);dd.style.setProperty('--di',inkOn(L.col));
   $('#dsp').innerHTML=it.sp?Art.sleeved({sp:it.sp,tint:SC[it.sp-1],special:!!(o&&o.spec)||!!it.lbl,rh:!!(o&&/Reverse/.test(o.variant)),name:'',num:''},96,134):art(it);$('#dsp').classList.toggle('big',!!it.sp)}$('#dt').textContent=it.name+(b.jp?' · '+it.en:'');$('#dw').textContent=`${it.lab} · page ${p.page}, row ${p.row}, pocket ${p.col}`;
  $('#dplace').textContent=have.has(it.k)?'Remove from binder':'Mark as in binder';$('#dplace').className=have.has(it.k)?'btn':'btn pri';
  let h='';
  if(!inf)h='<p>Load your Dex collection to see which of your cards fit this pocket.</p>';
  else if(b.dex){
    if(inf.st==='up')h+='<div class="note">Another card you own now ranks clearly above the one in the binder. Tap <b>Use</b> on it to swap, or ignore this.</div>';
    if(inf.st==='nocard')h+=inf.skipped.length?`<div class="note">Ticked as in the binder, but you marked your ${b.loc==='jp'?'Japanese':'English'} ${esc(it.en)} as “not here”. Tap <b>Restore</b> below if it is.</div>`:`<div class="note">Ticked as in the binder, but your export has no ${b.loc==='jp'?'Japanese':'English'} ${esc(it.en)}. Untick it, or add the card in Dex and re-import.</div>`;
    if(inf.st==='gone')h+='<div class="note">The card you placed is no longer in your latest export.</div>';
    const O=inf.opts,band=f=>f>=100?1:f>=85?2:f>=60?3:4,close=O.slice(1).filter(o=>o.fit>=90);
    if(O.length>1)h+=close.length?`<div class="toss"><b>Toss-up.</b> ${close.length===1?'The top two are':'The top '+(close.length+1)+' are'} within 10% of each other, so pick whichever you like the look of.</div>`
      :`<p>${O.length} cards you own. <b>${esc(O[0].name)}</b> is the clear best fit${O[1]?`, the next is ${O[1].fit}%`:''}.</p>`;
    else if(O.length)h+='<p>Your only card for this pocket, so it’s 100% by default.</p>';
    h+=O.length?`<ul class="ops">${O.map(o=>{const cur_=inf.pick&&o.id===inf.pick.id,f=O.length>1?o.fit:100;return `<li class="${cur_?'cur':''}"><span class="bd b${o.tier}">${esc(o.label||'—')}</span><span class="t"><b>${esc(o.name)}</b><small>${esc(o.set)} ${esc(o.num)}${o.variant!=='Normal'?' · '+esc(o.variant):''}${o.qty>1?' · ×'+o.qty:''}</small></span><span class="acts"><span class="fit f${band(f)}" title="Fit score"><b>${f}%</b><i style="--w:${f}%"></i></span>${cur_?'<span class="pick">Pick</span>':`<button class="btn sm" data-use="${esc(o.id)}">Use</button>`}</span><span class="parts">${esc((o.parts||[]).join(' · '))}</span></li>`}).join('')}</ul>`
      :inf.skipped.length?'':`<p>You don’t own ${b.loc==='jp'?'a Japanese':'an English'} ${esc(it.en)} card yet. It’ll appear here after your next import.</p>`;
    if(inf.skipped.length)h+=`<h4 class="nhh">Marked “not here”</h4><ul class="ops nho">${inf.skipped.map(o=>`<li><span class="bd b${o.tier}">${esc(o.label||'—')}</span><span class="t"><b>${esc(o.name)}</b><small>${esc(o.set)} ${esc(o.num)}${o.variant!=='Normal'?' · '+esc(o.variant):''}</small></span><span class="acts"><button class="btn sm" data-unnh="${esc(o.id)}">Restore</button></span></li>`).join('')}</ul>`;
  }else h=inf.vars.length?`<p>You own: <b>${esc(inf.vars.join(', '))}</b></p>`:'<p>Not in your collection yet.</p>';
  $('#dbody').innerHTML=h;if(!dd.open)dd.showModal()}
/* ---------- pull panel ---------- */
const LOCN={en:'EN',jp:'JP'};
// duplicates always live in bulk; the complete-set boxes and the showcase hold one of each
const whereSet=k=>{const [loc,set]=k.split('|');return `Bulk ${LOCN[loc]} › ${set}`};
const whereOpt=o=>o.key?whereSet(o.key):o.set;
const pulledOf=()=>{const all=store.get('pulled-'+cur,{});return new Set(all[SETF]||[])};
const savePulled=s=>{const all=store.get('pulled-'+cur,{});if(s.size)all[SETF]=[...s];else delete all[SETF];store.set('pulled-'+cur,all,{t:'map',key:'pulled-'+cur,field:SETF,v:s.size?[...s]:null})};
function sessionRows(){const R=[];for(const it of items){const r=rel(it,info(it));if(r&&r.k!=='alt')R.push({it,r,n:parseInt(r.o.num)||0,set:r.o.set})}return R}
function setList(){const b=B[cur],n={};
  for(const it of items){const inf=info(it);if(!inf)continue;
    if(b.dex){for(const k of new Set(inf.opts.map(o=>o.key))){const r=rel(it,inf,k);if(r&&r.k!=='alt'){const e=n[k]||(n[k]={fill:0,box:0,up:0});e[r.k]++}}}}
  return Object.entries(n).map(([k,v])=>({k,name:k.split('|')[1],...v,tot:v.fill+v.box+v.up})).filter(x=>x.tot).sort((a,c)=>c.fill-a.fill||c.tot-a.tot||a.name.localeCompare(c.name))}
function pullPanel(){const b=B[cur],body=$('#ppb'),foot=$('#ppf');
  if(!AN){$('#ppt').textContent='Pull cards';$('#ppback').hidden=true;
    body.innerHTML=`<div class="empty-note"><p>Load your Dex collection first, so the planner knows which cards you own.</p><label class="btn pri file">Choose CSV<input type="file" accept=".csv,text/csv" data-import></label></div>`;foot.innerHTML='';return}
  if(!SETF){$('#ppback').hidden=true;$('#ppt').innerHTML=`Pull cards<small>for ${esc(b.t)} · ${esc(b.s)}</small>`;
    SETF='*';const tot=sessionRows();SETF='';
    if(!b.dex){body.innerHTML=`<p>Cards you own that aren’t in the binder yet, in set order.</p><div class="list"><button class="row" data-set="*"><span class="t"><b>All owned cards</b><small>${esc(b.groups.join(' + '))}</small></span><span class="n">${tot.length}</span>${IC.chev}</button></div>`;foot.innerHTML='';return}
    const L=setList();
    body.innerHTML=`<p>Choose a set and work through your box in number order. Then file what you pulled in binder order.</p>
      <div class="list"><button class="row" data-set="*"><span class="t"><b>Everything</b><small>Best card for every open pocket, grouped by set</small></span><span class="n">${tot.length}</span>${IC.chev}</button></div>
      <h3>By set</h3><div class="list">${L.map(s=>`<button class="row" data-set="${esc(s.k)}"><span class="t"><b>${esc(s.name)}</b><small>${esc(whereSet(s.k).split(' › ')[0])}${AN.complete.has(s.k)?' · duplicates only':''} · ${[s.fill?s.fill+' to pull':'',s.box?s.box+' if spare':'',s.up?s.up+' upgrade'+(s.up>1?'s':''):''].filter(Boolean).join(' · ')}</small></span>${AN.complete.has(s.k)?'<span class="tag cs">Complete set</span>':''}<span class="n">${s.tot}</span>${IC.chev}</button>`).join('')||'<p class="empty-note">Nothing to pull — every pocket already has its best card.</p>'}</div>`;
    foot.innerHTML=`<button class="btn sm" id="cpull">Copy full pull list</button><button class="btn sm ghost" id="cmiss">Copy still-to-find list</button>`;return}
  const R=sessionRows(),pulled=pulledOf();for(const k of [...pulled])if(!R.some(x=>String(x.it.k)===k))pulled.delete(k);
  const name=SETF==='*'?(b.dex?'Everything':'All owned cards'):SETF.split('|')[1],cs=AN.complete.has(SETF);
  $('#ppback').hidden=false;$('#ppt').innerHTML=`${esc(name)}<small>into ${esc(b.t)} · ${esc(b.s)}</small>`;
  const tag={box:'<span class="tag box">If spare</span>',up:'<span class="tag up">Upgrade</span>',fill:''};
  const sub=r=>esc(r.o.vars?VAB(r.o.vars):[r.o.variant!=='Normal'?r.o.variant:'',r.o.label].filter(Boolean).join(' · '));
  let h=`<div class="seg" role="tablist"><button role="tab" data-step="1" aria-selected="${PSTEP===1}">1 · Pull<small>${R.length} in set order</small></button><button role="tab" data-step="2" aria-selected="${PSTEP===2}">2 · File<small>${pulled.size} in binder order</small></button></div>`;
  if(PSTEP===1){
    if(b.dex&&SETF!=='*')h+=`<p class="where">From <b>${esc(whereSet(SETF))}</b></p>`;
    if(R.length)h+=`<button class="pill ink cookgo" data-cookset>${IC.play} One card at a time</button>`;
    h+=R.length&&b.dex?`<p class="hint">Card not where it should be? Tap <b>Not here</b> and the pocket switches to your next best card, even if it's in another set.</p>`:'';
    h+=R.length?`<p>${cs?'Your complete set box keeps one of each version, so pull cards marked “If spare” only if there’s a duplicate in bulk. ':''}Tick each card as you take it out.</p>`:'<p class="empty-note">Nothing here improves this binder right now.</p>';
    // free cards first; cards whose only copy is in a complete-set box come last, as a check for duplicates
    const sp_=x=>x.r.k==='box'?1:0,rows=R.sort((a,c)=>sp_(a)-sp_(c)||(SETF==='*'?whereOpt(a.r.o).localeCompare(whereOpt(c.r.o)):0)||a.n-c.n);let last='',lastS=0;
    h+=rows.map(({it,r})=>{const s=r.k==='box'?1:0,sh=s&&!lastS?`<div class="sph"><b>Only if there’s a duplicate in bulk</b><span>Your one copy of each is in the complete sets box. Skip any you don’t have a second of, or tap Not here.</span></div>`:'';if(s!==lastS){lastS=s;last=''}
      const g=SETF==='*'&&whereOpt(r.o)!==last?`<div class="grp"><span>${esc(last=whereOpt(r.o))}</span></div>`:'';
      return sh+g+`<label class="chk"><input type="checkbox" data-pk="${it.k}"${pulled.has(String(it.k))?' checked':''}><span class="num">${esc(r.o.num.split('/')[0])}</span><span class="t">${esc(r.o.name)}<small>${sub(r)}</small></span>${tag[r.k]}${b.dex&&r.o.id?`<button class="nhb" data-nh="${esc(r.o.id)}" data-k="${esc(String(it.k))}" title="Not in your bulk? Skip it and use the next best card">Not here</button>`:''}</label>`}).join('');

    // cards from this set you've marked "not here": restore them right here, e.g. after opening packs
    if(b.dex){const ids=[...nh()].filter(id=>{const o=AN.cards[id];return o&&o.loc===b.loc&&(SETF==='*'||o.key===SETF)});
      if(ids.length){const sv=NHSORT;NHSORT='set';h+=`<details class="acc nhpp"${ids.length<=6?' open':''}><summary><span class="t">Marked “not here”<small>${ids.length} card${ids.length===1?'':'s'}${SETF==='*'?'':' from this set'} · restore any you now have</small></span>${IC.chev}</summary><div class="in"><ul class="ops nho">${nhRows(ids,{groups:SETF==='*'})}</ul></div></details>`;NHSORT=sv}}
    foot.innerHTML=`<button class="btn pri" data-step="2"${pulled.size?'':' disabled'}>File ${pulled.size} card${pulled.size===1?'':'s'}</button><button class="btn sm ghost" id="setcopy">Copy checklist</button>`;
  }else{
    const P=R.filter(x=>pulled.has(String(x.it.k))).sort((a,c)=>{const p=place[a.it.k],q=place[c.it.k];return p.page-q.page||p.row-q.row||p.col-q.col});
    h+=P.length?`<p>Slot each card in, page by page. ${matchMedia('(hover:hover)').matches?'Hover a card, or tap':'Tap'} <span class="pvi">${IC.grid}</span> to see the open binder with its pocket marked.${P.some(x=>x.r.k==='up')?' Upgrades replace a card — that one goes back in the box.':''}</p>`+P.map(({it,r})=>{const p=place[it.k],inf=info(it),old=r.k==='up'&&inf.pick?inf.pick:null;
      return `<div class="file-row" data-hov="${it.k}"><button class="pv" data-pv="${it.k}" aria-label="Show the page" aria-expanded="false" title="Show the page">${IC.grid}</button><button class="pos" data-jump="${it.k}">p${p.page} · ${p.row}·${p.col}</button><span class="t"><b>${esc(it.en)}</b><small>${esc(r.o.num.split('/')[0])} ${esc(r.o.name)}${old?' · replaces '+esc(fmt(old)):''}</small></span><button class="btn sm pri" data-place="${it.k}">Place</button></div>`}).join('')
      :'<p class="empty-note">Nothing pulled yet. Tick cards in step 1 as you take them out.</p>';
    foot.innerHTML=P.length?`<button class="btn pri" id="placeall">Place all ${P.length}</button>`:'';
  }
  body.innerHTML=h}
// the two pages you see with the binder open at a card's page, pocket marked
function spreadOf(k){const p=place[k];if(!p)return null;const vol=vols.find(v=>v.some(x=>x.num===p.page));if(!vol)return null;const pg=vol.find(x=>x.num===p.page),L=pg.local;
  if(S.view)return [pg];const pair=S.right?(L%2?[L-1,L]:[L,L+1]):(L%2?[L,L+1]:[L-1,L]);
  return pair.map(l=>l<1?(S.right?'cover':null):vol.find(x=>x.local===l)||null)}
function miniSpread(k){const sp=spreadOf(k),p=place[k],it=itemOf(k);if(!sp)return '';const c=+S.layout.split('x')[0];
  const mp=pg=>pg==='cover'?'<div class="mp mcover"><span>Inside cover</span></div>':!pg?'<div class="mp mblank"></div>':
    `<div class="mp${pg.num===p.page?' on':''}"><div class="mph">Page ${pg.num}</div><div class="mpg" style="--cols:${c}">${pg.p.map(x=>!x?'<i class="e"></i>':`<i class="${x.k===it.k?'tg':have.has(x.k)?'hv':'op'}" title="${esc(x.en)}">${art(x)}</i>`).join('')}</div></div>`;
  return `<div class="mspread">${sp.map(mp).join('')}</div><p class="mcap"><b>${esc(it.en)}</b> → page ${p.page}, row ${p.row}, pocket ${p.col}<span>Solid = already in the binder</span></p>`}
function placeCards(ks){const pulled=pulledOf();for(const k of ks){const it=itemOf(k),r=rel(it,info(it));if(!r)continue;if(B[cur].dex){picks[it.k]=r.o.id;store.set('pick-'+cur,picks,{t:'map',key:'pick-'+cur,field:String(it.k),v:r.o.id})}have.add(it.k);pulled.delete(String(it.k));
    store.set('have-'+cur,[...have],{t:'have',key:'have-'+cur,k:it.k,on:true})}
  savePulled(pulled);keep(build);pullPanel()}
function openPanel(id){for(const d of document.querySelectorAll('.panel[open]'))if(d.id!==id)d.close();const d=$('#'+id);if(!d.open){id==='sp'?d.showModal():d.show()}document.body.classList.toggle('side',id==='pp');}
/* ---------- settings ---------- */
function settings(){setTimeout(renderNh,0);const b=B[cur],srv=Backend.mode==='server',d=COLL?new Date(COLL.date).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'';
  const sw=(id,t,s,on)=>`<label class="sw"><span class="t">${t}${s?`<small>${s}</small>`:''}</span><input type="checkbox" data-s="${id}"${on?' checked':''}></label>`;
  let csets='';if(AN){const rows=Object.entries(AN.sets).filter(([k,s])=>s.total>=20&&!VINT.test(k)).sort((a,c)=>c[1].pct-a[1].pct||a[0].localeCompare(c[0]));
    const grp=loc=>rows.filter(([,s])=>s.loc===loc).map(([k,s])=>`<label><input type="checkbox" value="${esc(k)}"${AN.complete.has(k)?' checked':''}> ${esc(s.set)}<small>${s.owned}/${s.total} · ${s.pct}%</small></label>`).join('');
    const cand=rows.filter(([k,s])=>s.pct>=50&&!AN.complete.has(k)).map(([,s])=>s.set);
    csets=`<details class="acc"${cand.length?' open':''}><summary><span class="t">Complete sets<small>${AN.complete.size} sets — their main-set cards live in the complete sets boxes${cand.length?` · ${cand.length} new candidate${cand.length>1?'s':''}: ${esc(cand.join(', '))}`:''}</small></span>${IC.chev}</summary><div class="in cset"><p>Tick the sets you’re collecting complete. The dex then only suggests their main-set cards as “if spare”. Secret rares are always free.</p><div class="grp">English</div>${grp('en')}<div class="grp">Japanese</div>${grp('jp')}<p style="margin-top:12px"><button class="btn sm pri" id="csave">Save complete sets</button></p></div></details>`}
  $('#spb').innerHTML=`${b.kind==='box'?`<h3>This box · ${esc(b.s)}</h3><p>Your master sets, set by set in number order, one of each version: normal, holo, reverse holo, ball and energy reverse holos. Promo stamps don't count. Choose which sets are in the box under Collection.</p>`:`<h3>This binder · ${esc(b.t)} ${esc(b.s)}</h3>
    <div class="sw"><span class="t">Pockets per page</span><div class="seg" role="radiogroup">${['2x2','3x3','3x4','4x4'].map(v=>`<button role="radio" data-layout="${v}" aria-selected="${S.layout===v}">${{'2x2':'4','3x3':'9','3x4':'12','4x4':'16'}[v]}</button>`).join('')}</div></div>
    <label class="sw"><span class="t">Pages per binder<small>Splits into several binders. 0 = one binder.</small></span><input type="number" data-n="ppb" min="0" max="200" step="2" value="${S.ppb}"></label>
    ${sw('right','First page on the right','The inside cover has no pockets',S.right)}${sw('gennew',b.gl,'Leaves a few empty pockets, easier to add later',S.gennew)}
    ${sw('view','One page at a time','Instead of two-page spreads',S.view)}${sw('dim','Silhouettes for cards you don’t own','Otherwise they’re shown faded',S.dim)}`}
    <h3>Collection</h3>
    <div class="sw"><span class="t">${COLL?`Dex export from ${esc(d)}<small>${COLL.C.length.toLocaleString()} cards${COLL.source?' · '+esc(COLL.source):''}</small>`:'No collection loaded<small>Export CSV from the Dex app</small>'}</span><label class="btn sm pri file">${COLL?'Upload new export':'Choose CSV'}<input type="file" accept=".csv,text/csv" data-import></label></div>
    ${csets}
    ${srv?`<p style="margin:10px 0 0">Or drop the CSV into the <b>inbox</b> folder on your server and it imports within a minute.</p>
      ${nh().size?`<details class="acc" id="nhacc"><summary><span class="t">Marked “not here”<small id="nhsum">${nh().size} card${nh().size===1?'':'s'} skipped in pull lists</small></span>${IC.chev}</summary><div class="in"><div class="nhbar"><input type="search" id="nhq" placeholder="Filter by name, set or number" value="${esc(NHQ)}"><select id="nhsort" aria-label="Sort"><option value="set"${NHSORT==='set'?' selected':''}>By set</option><option value="name"${NHSORT==='name'?' selected':''}>By name</option><option value="recent"${NHSORT==='recent'?' selected':''}>Newest first</option></select></div><ul class="ops nho" id="nhlist"></ul><p style="margin-top:10px"><button class="btn sm ghost" id="nhclear">Restore all</button></p></div></details>`:''}<details class="acc" id="hist"><summary><span class="t">Import history<small>What changed each time you imported</small></span>${IC.chev}</summary><div class="in" id="histb"><p>Loading…</p></div></details>`:''}
    <h3>Scoring</h3>
    <details class="acc"><summary><span class="t">Card scores<small>How much each kind of card is worth when ranking options</small></span>${IC.chev}</summary><div class="in">
      <p>Higher wins. The best option for a pocket shows as 100%, the rest relative to it.</p>
      ${[['SIR','Special illustration rare'],['IR','Illustration / art rare'],['UR','Ultra, hyper, MAR, shiny'],['SR','Other secret rare'],['master','Master Ball pattern'],['ex','ex / GX / V / double rare'],['stamp','30th Anniversary stamp'],['holo','Holo'],['ball','Ball pattern holo'],['rh','Reverse holo'],['normal','Normal'],['bonus','Bonus for kinds you own few of'],['spare','Multiplier for complete-set / folder cards']].map(([k,l])=>`<label class="sw"><span class="t">${l}</span><input type="number" data-w="${k}" step="${k==='spare'?0.05:1}" min="0" max="${k==='spare'?1:150}" value="${(WEIGHTS&&WEIGHTS[k]!=null?WEIGHTS[k]:Picker.WEIGHTS[k])}"></label>`).join('')}
      <h4>Set bonuses</h4><p>Extra points for a set's regular cards (not its special rares), for sets rarer or nicer than their rarity says, like the 30th Celebration Classic Collection. A holo is 58, so +15 puts it above an ex (72). A bonus never lifts a card above an ultra rare.</p>
      ${(()=>{const SB=(WEIGHTS&&WEIGHTS.sets)||Picker.WEIGHTS.sets,lab=k=>{const [l,s]=k.split('|');return `${s} <small>${l==='jp'?'Japanese':'English'}</small>`};
        return Object.keys(SB).sort().map(k=>`<label class="sw"><span class="t">${lab(k)}</span><input type="number" data-sb="${esc(k)}" step="1" min="0" max="100" value="${SB[k]}"><button class="btn sm ghost" data-sbx="${esc(k)}" aria-label="Remove">×</button></label>`).join('')+
        (AN?`<label class="sw"><span class="t">Add a set</span><select id="sbadd"><option value="">Choose…</option>${Object.keys(AN.sets).filter(k=>!(k in SB)).sort((a,c)=>AN.sets[a].set.localeCompare(AN.sets[c].set)).map(k=>`<option value="${esc(k)}">${esc(AN.sets[k].set)} · ${AN.sets[k].loc==='jp'?'JP':'EN'}</option>`).join('')}</select></label>`:'')})()}
      <p style="margin-top:12px"><button class="btn sm" id="wreset">Reset to defaults</button></p></div></details>
    ${srv?`<h3>Account</h3><div class="sw"><span class="t">Signed in<small>Everything is saved on your server</small></span><button class="btn sm" id="logout">Sign out</button></div>`:''}
        <h3>Backup</h3>
    <details class="acc"><summary><span class="t">Backup code<small>Copy your ticks and picks to keep or move between devices</small></span>${IC.chev}</summary><div class="in"><textarea id="code" aria-label="Backup code"></textarea><p style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm pri" id="cpy">Copy code</button><button class="btn sm" id="rst">Restore from pasted code</button></p></div></details>`;
  const o={v:3};for(const k in B){o[k]=store.get('have-'+k,[]);o['pick-'+k]=store.get('pick-'+k,{})}$('#code').value=btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  if(srv)Backend.imports().then(h=>{const el=$('#histb');if(!el)return;el.innerHTML=h.length?`<div class="list">${h.map(x=>`<div class="row"><span class="t"><b>${new Date(x.date).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</b><small>${esc(x.source||'')} · ${x.cards.toLocaleString()} cards</small></span><span class="n">${x.first?'first import':`+${x.added} −${x.removed}`}</span></div>`).join('')}</div>`:'<p>No imports yet.</p>'}).catch(()=>{});
}
/* ---------- binder menu & search ---------- */
function menu(open_){const m=$('#bmenu');m.hidden=!open_;$('#bsw').setAttribute('aria-expanded',open_);if(!open_)return;
  let sec='';m.innerHTML=Object.entries(B).map(([k,v])=>{let n,T;if(v.kind==='box'){n=0;T=0;for(const it of v.items){const x=boxInfo(it);n+=x.got;T+=x.tot}T=T||1}else{n=k===cur?have.size:store.get('have-'+k,[]).length;T=v.items.length}const head=v.sec!==sec?`<div class="msec">${esc(sec=v.sec)}</div>`:'';return head+`<a href="#${k}" role="menuitem"${k===cur?' aria-current="page"':''}><b>${esc(v.t)}</b><em>${n.toLocaleString()} / ${T.toLocaleString()}</em><small>${esc(v.s)}</small><span class="mbar"><i style="width:${n*100/T}%"></i></span></a>`}).join('')}
let qsel=0,qhits=[];
function search(v){v=v.trim().toLowerCase().replace(/^#0*/,'');const box=$('#qres');if(!v){box.hidden=true;qhits=[];return}
  const isN=/^\d+$/.test(v);
  qhits=isN?items.filter(x=>String(x.num).startsWith(v)).sort((a,c)=>(a.num===+v?-1:0)-(c.num===+v?-1:0)||a.num-c.num):[...items.filter(x=>x.name.toLowerCase().startsWith(v)||x.en.toLowerCase().startsWith(v)),...items.filter(x=>!(x.name.toLowerCase().startsWith(v)||x.en.toLowerCase().startsWith(v))&&(x.name.toLowerCase().includes(v)||x.en.toLowerCase().includes(v)))];
  qhits=qhits.slice(0,6);qsel=0;
  box.innerHTML=qhits.length?qhits.map((it,i)=>{const p=place[it.k],inf=info(it),bx=B[cur].kind==='box',s=bx?(inf&&inf.pick?'In the box':AN?'Missing':''):have.has(it.k)?'In binder':inf&&inf.pick?'Ready to pull':AN?'No card yet':'';
    return `<button role="option" data-q="${it.k}" aria-selected="${i===qsel}"><span class="mini">${art(it)}</span><span>${esc(it.name)}${B[cur].jp?` <small style="display:inline">${esc(it.en)}</small>`:''}<small>${esc(it.lab)}${s?' · '+s:''}</small></span><em>${p?`Page ${p.page} · ${p.row}·${p.col}`:esc(it.setName||'')}</em></button>`}).join(''):'<p>No match in this binder</p>';
  box.hidden=false}
function pickQ(k){$('#qres').hidden=true;$('#q').blur();if(innerWidth<=760)$('#srch').classList.add('closed');jump(k)}
/* ---------- import ---------- */
async function importFile(f){if(!f)return;const before=AN;
  try{let summary=null;
    if(Backend.mode==='server'){toast('Uploading…');summary=await Backend.upload(f);COLL=await Backend.collection()}
    else{const x=Picker.readExport(await f.arrayBuffer());COLL={date:Date.now(),source:'this browser',C:x.C,folders:x.folders,names:x.names,V:x.V};try{localStorage.setItem('dexb-coll',JSON.stringify(COLL))}catch(e){toast('Imported, but this browser couldn’t save it — re-import next visit')}
      summary={cards:x.C.length,added:null,removed:null,bySet:{},first:!before}}
    analyse();keep(()=>open(cur));whatsNew(summary,before)}catch(x){toast(x.message||'Couldn’t read that file')}}
function whatsNew(s,before){const L=[],LN={en:'English',jp:'Japanese'};
  for(const loc of ['en','jp']){if(!AN)break;const placed=new Set(store.get('have-national-'+loc,[])),pk=store.get('pick-national-'+loc,{});let fill=0,up=0;
    for(const sp in AN[loc]){const now=AN[loc][sp],was=before&&before[loc][sp];if(!placed.has(+sp)){if(!was||!was.length)fill++}else{const cur_=now.find(o=>o.id===pk[sp])||null;if(cur_&&now[0]&&better(now[0],cur_))up++}}
    L.push(`<div class="row"><span class="t"><b>National Dex · ${LN[loc]}</b><small>${before?`${fill} new pocket${fill===1?'':'s'} you can fill`:`${Object.keys(AN[loc]).length} pockets you can fill`}${up?` · ${up} better card${up>1?'s':''} for pockets you’ve filled`:''}</small></span></div>`)}
  const sets=Object.entries(s.bySet||{}).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const cand=AN?Object.entries(AN.sets).filter(([k,x])=>x.total>=20&&x.pct>=50&&!VINT.test(k)&&!AN.complete.has(k)).map(([,x])=>x.set):[];
  $('#wnb').innerHTML=`<p>${s.cards.toLocaleString()} cards in your collection${s.added!=null&&!s.first?` · <b>+${s.added}</b> added, ${s.removed} removed since last time`:''}.</p>
    <div class="list">${L.join('')}</div>
    ${sets.length&&!s.first?`<h3>Added by set</h3><div class="list">${sets.map(([k,n])=>`<div class="row"><span class="t">${esc(k.split('|')[1])}<small>${k.startsWith('jp|')?'Japanese':'English'}</small></span><span class="n">+${n}</span></div>`).join('')}</div>`:''}
    ${s.removedCards&&s.removedCards.length?`<h3>No longer in your export</h3><p>${s.removedCards.slice(0,8).map(r=>esc(`${r.name} (${r.set} ${r.num}${r.variant!=='Normal'?', '+r.variant:''})`)).join(' · ')}. If one of these was in a binder, its pocket now shows “check”.</p>`:''}
    ${cand.length?`<h3>Now over 50% complete</h3><p>${esc(cand.join(', '))} — add in Settings › Complete sets if you’re collecting ${cand.length>1?'them':'it'} complete.</p>`:''}`;
  $('#wn').showModal()}
/* ---------- events ---------- */
document.addEventListener('change',e=>{const t=e.target;
  if(t.matches('#lpw'))return;
  if(t.matches('[data-import]')){const f=t.files[0];t.value='';importFile(f);return}
  if(t.matches('[data-s]')){S[t.dataset.s]=t.checked;save(t.dataset.s);keep(build);return}
  if(t.matches('[data-n="ppb"]')){S.ppb=Math.max(0,+t.value||0);save('ppb');keep(build);return}
  if(t.matches('[data-sb]')||t.id==='sbadd'){const SB={...((WEIGHTS&&WEIGHTS.sets)||Picker.WEIGHTS.sets)};if(t.id==='sbadd'){if(!t.value)return;SB[t.value]=15}else SB[t.dataset.sb]=Math.max(0,+t.value||0);
    WEIGHTS=Object.assign({},WEIGHTS||{},{sets:SB});store.set('weights',WEIGHTS);analyse();keep(build);if(t.id==='sbadd')settings();return}
  if(t.matches('[data-w]')){WEIGHTS=Object.assign({},WEIGHTS||{},{[t.dataset.w]:+t.value});store.set('weights',WEIGHTS);analyse();keep(build);return}
  if(t.matches('[data-pk]')){const p=pulledOf();t.checked?p.add(t.dataset.pk):p.delete(t.dataset.pk);savePulled(p);const f=$('#ppf [data-step="2"]');if(f){f.textContent=`File ${p.size} card${p.size===1?'':'s'}`;f.disabled=!p.size}const s2=$('#ppb [data-step="2"] small');if(s2)s2.textContent=`${p.size} in binder order`}});
{const pop=document.createElement('div');pop.id='pvpop';pop.className='pvpop';pop.hidden=true;document.body.append(pop);let cur_='';
  const hide=()=>{pop.hidden=true;cur_=''};
  document.addEventListener('mouseover',e=>{if(!matchMedia('(hover:hover)').matches)return;const r=e.target.closest&&e.target.closest('#ppb .file-row[data-hov]');if(!r){if(!e.target.closest||!e.target.closest('#pvpop'))hide();return}
    const k=r.dataset.hov;if(k===cur_)return;cur_=k;pop.innerHTML=miniSpread(k);pop.hidden=false;
    const rr=r.getBoundingClientRect(),pr=$('#pp').getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
    pop.style.left=Math.max(8,(pr.left>w+24?pr.left-w-16:8))+'px';pop.style.top=Math.min(innerHeight-h-8,Math.max(8,rr.top+rr.height/2-h/2))+'px'});
  document.addEventListener('scroll',hide,true);}
document.addEventListener('click',async e=>{const t=e.target;
  const close=t.closest('[data-close]');if(close){close.closest('dialog').close();return}
  if(!t.closest('#bmenu,#bsw'))menu(false);
  if(!t.closest('#srch'))$('#qres').hidden=true;
  const sbx=t.closest('[data-sbx]');if(sbx){e.preventDefault();const SB={...((WEIGHTS&&WEIGHTS.sets)||Picker.WEIGHTS.sets)};delete SB[sbx.dataset.sbx];WEIGHTS=Object.assign({},WEIGHTS||{},{sets:SB});store.set('weights',WEIGHTS);analyse();keep(build);settings();return}
  const tg=t.closest('[data-go]');if(tg&&!e.metaKey&&!e.ctrlKey){e.preventDefault();nav('#'+tg.dataset.go);return}
  const ck=t.closest('[data-cook]');if(ck){const [id,...s]=ck.dataset.cook.split('|');startCook(id,s.join('|'));return}
  if(t.closest('#hshuf')){HI++;const hr=homeHero(),L=look(hr.id),sec=$('.hhero');sec.style.setProperty('--tc',L.col);sec.style.color=inkOn(L.col);sec.className='hhero'+(L.border==='rainbow'?' rbw':'')+(Art.lum(L.col)>.7?' lt':'');$('.hhart').innerHTML=binderArt(hr.id);$('.hhtx').innerHTML=hr.h;return}
  if(t.closest('#hset')){settings();openPanel('sp');return}
  if(t.closest('#hsearch')){nav('#national-en');setTimeout(()=>{$('#srch').classList.remove('closed');$('#q').focus()},60);return}
  if(t.closest('#homebtn')){nav('#home');return}
  if(t.closest('[data-cookset]')){startCook(cur,SETF);return}
  if($('#cook').open&&CK){
    if(t.closest('[data-kx]')){$('#cook').close();return}
    if(t.closest('[data-khome]')){$('#cook').close();nav('#home');return}
    if(t.closest('[data-klist]')){$('#cook').close();SETF=CK.set;PSTEP=1;pullPanel();openPanel('pp');return}
    if(t.closest('[data-kprev]')){CK.i=Math.max(0,CK.i-1);cook();return}
    if(t.closest('[data-kgot]')){cookGot();return}
    if(t.closest('[data-kundo]')){const it=itemOf(CK.keys[CK.i]);if(it&&have.has(it.k))toggle(it.k);clearInf();cook();return}
    const kn=t.closest('[data-knh]');if(kn){const s=new Set(store.get('nothere',[]));s.add(kn.dataset.knh);store.set('nothere',[...s]);clearInf();
      const it=itemOf(CK.keys[CK.i]),n=it&&(info(it)||{}).pick,stay=n&&(CK.set==='*'||!B[cur].dex||n.key===CK.set);
      if(!stay){CK.keys.splice(CK.i,1);if(CK.i>=CK.keys.length)CK.i=Math.max(0,CK.keys.length-1);if(!CK.keys.length)CK.done=true}
      toast(n?`Next best: ${fmt(n)}${stay?'':' · now in '+whereOpt(n)}`:'No other card for this pocket');cook();return}
  }
  const nhb=t.closest('[data-nh]');if(nhb){e.preventDefault();const s=new Set(store.get('nothere',[]));s.add(nhb.dataset.nh);store.set('nothere',[...s]);clearInf();
    const it=itemOf(nhb.dataset.k),n=it&&(info(it)||{}).pick,same=n&&SETF!=='*'&&n.key===SETF;
    toast(n?`Next best: ${fmt(n)}${same?'':' · now in '+whereOpt(n)}`:'No other card for this pocket — it goes on the still-to-find list');pullPanel();keep(build);return}
  const pvb=t.closest('[data-pv]');if(pvb){const row=pvb.closest('.file-row'),nx=row.nextElementSibling;if(nx&&nx.classList.contains('pvbox')){nx.remove();pvb.setAttribute('aria-expanded','false')}else{row.insertAdjacentHTML('afterend',`<div class="pvbox">${miniSpread(pvb.dataset.pv)}</div>`);pvb.setAttribute('aria-expanded','true')}return}
  const stb=t.closest('[data-show]');if(stb){S.show=S.show===stb.dataset.show?'all':stb.dataset.show;save('show');keep(build);return}
  const gb=t.closest('#gens [data-bx]');if(gb){const d=document.getElementById(gb.dataset.bx);d.open=true;d.scrollIntoView({behavior:'smooth',block:'start'});return}
  const gj=t.closest('#gens [data-k]');if(gj){const k=itemOf(gj.dataset.k).k;document.getElementById('p'+place[k].page).scrollIntoView({behavior:'smooth',block:'start'});return}
  const tk=t.closest('[data-t]');if(tk){toggle(tk.dataset.t);return}
  const sl=t.closest('.slot[data-k]');if(sl){detail(sl.dataset.k);return}
  const q=t.closest('[data-q]');if(q){pickQ(q.dataset.q);return}
  const ss=t.closest('[data-set]');if(ss){SETF=ss.dataset.set;PSTEP=1;pullPanel();keep(build);$('#ppb').scrollTop=0;return}
  const step=t.closest('[data-step]');if(step&&!step.disabled){PSTEP=+step.dataset.step;pullPanel();$('#ppb').scrollTop=0;return}
  const pl=t.closest('[data-place]');if(pl){placeCards([pl.dataset.place]);toast('Placed');return}
  const jp=t.closest('[data-jump]');if(jp){jump(jp.dataset.jump);if(innerWidth<=1100)$('#pp').close();return}
  const lay=t.closest('[data-layout]');if(lay){S.layout=lay.dataset.layout;save('layout');keep(build);settings();return}
  const un=t.closest('[data-unnh],[data-unnhset]');if(un){e.preventDefault();
    const ids=un.dataset.unnh?[un.dataset.unnh]:[...nh()].filter(id=>{const o=AN.cards[id];return o&&o.loc+'|'+o.set===un.dataset.unnhset});unNh(ids);
    if(un.closest('#sp')){renderNh()}else if(un.closest('#ppb')){const y=$('#ppb').scrollTop;pullPanel();$('#ppb').scrollTop=y}else if($('#det').open)detail($('#det').dataset.k);
    toast(ids.length>1?`${ids.length} cards back in the running`:'Back in the running');return}
  const use=t.closest('[data-use]');if(use){const it=itemOf($('#det').dataset.k);setPick(it.k,use.dataset.use);INF.delete(it.k);redraw(it.k);detail(it.k);return}
  switch(t.closest('button')?.id){
    case 'bsw':menu($('#bmenu').hidden);break;
    case 'pullbtn':case 'fab':SETF='';PSTEP=1;pullPanel();openPanel('pp');break;
    case 'setbtn':settings();openPanel('sp');break;
    case 'qopen':$('#srch').classList.remove('closed');$('#q').focus();break;
    case 'ppback':SETF='';pullPanel();keep(build);break;
    case 'dplace':toggle($('#det').dataset.k);break;
    case 'placeall':{const ks=[...document.querySelectorAll('#ppb [data-place]')].map(b=>b.dataset.place);placeCards(ks);toast(`Placed ${ks.length} cards`);break}
    case 'setcopy':{const R=sessionRows(),name=SETF==='*'?'Everything':SETF.split('|')[1],tg={fill:'',box:' — if spare',up:' — upgrade'};
      const txt=`${name} → ${B[cur].t} ${B[cur].s}\n\n`+R.sort((a,c)=>(SETF==='*'?whereOpt(a.r.o).localeCompare(whereOpt(c.r.o)):0)||a.n-c.n).map(({it,r})=>{const p=place[it.k];return `[ ] ${SETF==='*'?whereOpt(r.o)+' ':''}${r.o.num} ${r.o.name}${r.o.variant&&r.o.variant!=='Normal'?' ('+r.o.variant+')':''}${r.o.label?' ['+r.o.label+']':''} → p${p.page} r${p.row} c${p.col}${tg[r.k]}`}).join('\n');
      try{await navigator.clipboard.writeText(txt);toast('Checklist copied')}catch(x){toast('Copy was blocked by the browser')}break}
    case 'cpull':{const g={},gb={};for(const it of items){if(have.has(it.k))continue;const inf=info(it);if(!inf||!inf.pick)continue;const p=place[it.k],to=`→ p${p.page} r${p.row} c${p.col}`;
        const o=inf.pick,G=o.tier===2?gb:g,w=B[cur].dex?whereOpt(o):o.set;(G[w]||(G[w]=[])).push([parseInt(o.num)||0,`  ${o.num} ${o.name}${o.variant!=='Normal'?' ('+o.variant+')':''}${o.label?' ['+o.label+']':''} ${to}`])}
      const fg=g=>Object.entries(g).sort((a,b)=>a[0].localeCompare(b[0])).map(([s,l])=>s+'\n'+l.sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join('\n')).join('\n\n');
      try{await navigator.clipboard.writeText(`Pull list — ${B[cur].t} ${B[cur].s}\n\nPULL NOW\n\n${fg(g)}${Object.keys(gb).length?'\n\n\nONLY IF YOU HAVE A SPARE\n\n'+fg(gb):''}`);toast('Pull list copied')}catch(x){toast('Copy was blocked by the browser')}break}
    case 'nhclear':store.set('nothere',[]);clearInf();keep(build);renderNh();toast('Every card is back in the running');break;
    case 'cmiss':{const miss=items.filter(it=>!have.has(it.k)&&!(info(it)||{}).pick).map(it=>`${it.lab} ${it.name}${B[cur].jp?' ('+it.en+')':''} — p${place[it.k].page}`);
      try{await navigator.clipboard.writeText(miss.join('\n'));toast(`Copied ${miss.length} still to find`)}catch(x){toast('Copy was blocked by the browser')}break}
    case 'csave':COMPLETE=[...document.querySelectorAll('.cset input:checked')].map(i=>i.value);store.set('complete',COMPLETE);analyse();keep(build);settings();toast(`${COMPLETE.length} complete sets saved`);break;
    case 'cpy':try{await navigator.clipboard.writeText($('#code').value);toast('Backup code copied')}catch(x){$('#code').select();toast('Select the code and copy it')}break;
    case 'rst':try{const o=JSON.parse(decodeURIComponent(escape(atob($('#code').value.trim()))));let n=0;for(const k in B){if(Array.isArray(o[k])){store.set('have-'+k,o[k]);n+=o[k].length}if(o['pick-'+k])store.set('pick-'+k,o['pick-'+k])}open(cur);toast(`Restored ${n} ticks`)}catch(x){toast('That code didn’t read — check it copied in full')}break;
    case 'logout':await Backend.logout();location.reload();break;
    case 'wreset':WEIGHTS=null;store.set('weights',null,{t:'del',key:'weights'});analyse();keep(build);settings();toast('Scores reset');break;
    case 'wnpull':$('#wn').close();SETF='';PSTEP=1;pullPanel();openPanel('pp');break;
  }});
document.addEventListener('keydown',e=>{
  if($('#cook').open&&CK&&!e.target.closest('input,textarea')){if(e.key==='Enter'||e.key===' '){e.preventDefault();const g=$('#cook [data-kgot]');if(g)cookGot();return}if(e.key==='ArrowLeft'){CK.i=Math.max(0,CK.i-1);cook();return}if(e.key==='ArrowRight'){CK.i=Math.min(CK.keys.length-1,CK.i+1);cook();return}}
  if(e.key==='/'&&!e.target.closest('input,textarea')){e.preventDefault();$('#srch').classList.remove('closed');$('#q').focus();return}
  if(e.key==='Escape'){if(!$('#qres').hidden){$('#qres').hidden=true;$('#q').blur();return}if(!$('#bmenu').hidden){menu(false);return}if($('#pp').open){$('#pp').close();return}}
  if(e.target.id==='q'&&qhits.length){if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();qsel=(qsel+(e.key==='ArrowDown'?1:qhits.length-1))%qhits.length;[...$('#qres').children].forEach((c,i)=>c.setAttribute('aria-selected',i===qsel))}
    if(e.key==='Enter'){e.preventDefault();pickQ(qhits[qsel].k)}}
  if((e.key==='Enter'||e.key===' ')&&e.target.matches('.slot[data-k]')){e.preventDefault();detail(e.target.dataset.k)}});
$('#q').addEventListener('input',e=>search(e.target.value));
document.addEventListener('input',e=>{if(e.target.id==='nhq'){NHQ=e.target.value;renderNh()}});
document.addEventListener('change',e=>{if(e.target.id==='nhsort'){NHSORT=e.target.value;renderNh()}});
$('#q').addEventListener('focus',e=>{if(e.target.value)search(e.target.value)});
$('#q').addEventListener('blur',()=>{if(innerWidth<=760&&!$('#q').value)setTimeout(()=>$('#srch').classList.add('closed'),150)});
$('#pp').addEventListener('close',()=>{document.body.classList.remove('side');if(SETF){SETF='';keep(build)}});
addEventListener('scroll',()=>$('#bar').classList.toggle('scrolled',scrollY>8),{passive:true});
['dragover','dragenter'].forEach(ev=>addEventListener(ev,e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();$('#drop')?.classList.add('drag')}}));
addEventListener('dragleave',e=>{if(!e.relatedTarget)$('#drop')?.classList.remove('drag')});
addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();$('#drop')?.classList.remove('drag');importFile(e.dataTransfer.files[0])}});
Backend.onStatus=s=>{const d=$('#sdot');d.hidden=s.mode!=='server';d.className='sdot '+(s.offline?'warn':'ok');d.title=s.text};
Backend.onRemote=async what=>{if(what==='login'){showLogin();return}
  if(what==='collection'){try{const c=await Backend.collection();if(c&&(!COLL||c.date!==COLL.date)){COLL=c;analyse();keep(()=>open(cur));toast('Collection updated')}}catch(e){}return}
  COMPLETE=store.get('complete',null);WEIGHTS=store.get('weights',null);analyse();keep(()=>open(cur))};
function showLogin(){const l=$('#login');l.hidden=false;document.body.classList.add('locked');setTimeout(()=>$('#lpw').focus(),50)}
$('#lform').addEventListener('submit',async e=>{e.preventDefault();$('#lerr').textContent='';try{await Backend.login($('#lpw').value);location.reload()}catch(x){$('#lerr').textContent=x.message}});

/* ---------- home: a tile per binder and box, and the best next thing to do ---------- */
// run fn as if binder id were open, without touching the page
function withBinder(id,fn){if(id===cur)return fn();const sv={cur,items,have,picks,S,SETF};
  cur=id;items=B[id].items;have=new Set(store.get('have-'+id,[]));picks=store.get('pick-'+id,{});S=Object.assign({view:false,dim:false,show:'all'},B[id].def,store.get('s-'+id,{}));clearInf();
  try{return fn()}finally{({cur,items,have,picks,S,SETF}=sv);clearInf()}}
function nextActions(){const out=[];if(!AN)return out;
  for(const id of Object.keys(B)){const b=B[id];if(b.kind==='box')continue;
    withBinder(id,()=>{SETF='*';const g={};for(const x of sessionRows()){if(x.r.k==='box')continue;const k=b.dex?x.r.o.key:'*';(g[k]=g[k]||[]).push(x)}
      for(const [k,v] of Object.entries(g))out.push({kind:'pull',id,set:k,n:v.length,where:b.dex?whereSet(k):'your cards'})})}
  out.sort((a,c)=>c.n-a.n);
  if(COLL&&Date.now()-COLL.date>7*864e5)out.unshift({kind:'import',days:Math.floor((Date.now()-COLL.date)/864e5)});
  return out}
let HI=0,ACTS=null;
const tileOf=id=>{const b=B[id],L=look(id),bx=b.kind==='box';let n,T;
  if(bx){n=0;T=0;for(const it of b.items){const x=boxInfo(it);n+=x.got;T+=x.tot}}else{n=(id===cur?have:new Set(store.get('have-'+id,[]))).size;T=b.items.length}
  return `<a class="tile${L.border==='rainbow'?' rbw':''}${Art.lum(L.col)>.7?' lt':''}" href="#${id}" data-go="${id}" style="--tc:${L.col};color:${inkOn(L.col)}">
    <div class="tart" style="view-transition-name:art-${id}">${binderArt(id)}</div><h4>${esc(bx?b.t:b.t)}</h4>
    <div class="tm"><span class="dot${L.greenBg?' w':''}"></span>${n.toLocaleString()} of ${(T||0).toLocaleString()} · ${esc(bx?(b.loc==='jp'?'JP':'EN'):b.s)}</div></a>`};
function homeHero(){const a=(ACTS||[])[HI%Math.max(1,(ACTS||[]).length)];
  const shuffle=(ACTS||[]).length>1?`<button class="sq" id="hshuf" aria-label="Show another suggestion">${IC.shuffle}</button>`:'';
  if(!AN)return {id:'national-en',h:`<small>Get started</small><h2>Load your Dex collection</h2><p>Export your collection from the Dex app as CSV. The planner picks the best card you own for every pocket.</p><div class="row"><label class="pill ink file">${IC.file} Choose CSV<input type="file" accept=".csv,text/csv" data-import></label></div>`};
  if(!a)return {id:'national-en',h:`<small>All caught up</small><h2>Everything’s filed</h2><p>Every card you own that has a pocket is in its binder. Upload this week’s export when you’ve logged more.</p><div class="row"><label class="pill ink file">${IC.file} Upload export<input type="file" accept=".csv,text/csv" data-import></label></div>`};
  if(a.kind==='import')return {id:'national-en',h:`<small>Weekly import</small><h2>Time for a new export</h2><p>Your last Dex export was ${a.days} days ago. Upload this week’s so the picks stay current.</p><div class="row"><label class="pill ink file">${IC.file} Upload export<input type="file" accept=".csv,text/csv" data-import></label>${shuffle}</div>`};
  const b=B[a.id];
  return {id:a.id,h:`<small>Up next · ${esc(b.t)}${b.dex?' '+esc(b.s):''}</small><h2>${a.n} card${a.n===1?'':'s'} to pull</h2><p>${b.dex?`From ${esc(a.where)}, in set order.`:`For your ${esc(b.t)} binder.`} They’re the best you own for their pockets.</p>
    <div class="row"><button class="pill ink" data-cook="${a.id}|${esc(a.set)}">${IC.play} Start pulling</button>${shuffle}</div>`}}
function showHome(){document.body.classList.add('athome');document.title='Binder Planner';document.documentElement.lang='en';
  if($('#pp').open){$('#pp').close();document.body.classList.remove('side')}
  if(!B.showcase&&AN)dynamic();ACTS=nextActions();const hr=homeHero(),L=look(hr.id);
  const ids=Object.keys(B),bs=ids.filter(id=>B[id].kind!=='box'),xs=ids.filter(id=>B[id].kind==='box');
  $('#homev').innerHTML=`<div class="hwrap"><div class="htop"><h1>Binders</h1><button class="ib" id="hset" aria-label="Settings">${IC.gear}</button></div>
    <section class="hhero${L.border==='rainbow'?' rbw':''}${Art.lum(L.col)>.7?' lt':''}" style="--tc:${L.col};color:${inkOn(L.col)}"><div class="hhart">${binderArt(hr.id)}</div><div class="hhtx">${hr.h}</div></section>
    <button class="hsearch" id="hsearch">${IC.search} Find a Pokémon or number</button>
    <h2 class="hsec">Binders</h2><div class="tiles">${bs.map(tileOf).join('')}</div>
    ${xs.length?`<h2 class="hsec">Boxes</h2><div class="tiles">${xs.map(tileOf).join('')}</div>`:''}</div>`;
  $('#homev').hidden=false}
function leaveHome(){document.body.classList.remove('athome');$('#homev').hidden=true;$('#homev').innerHTML=''}
// navigate with a shared-element transition where the browser supports it
function nav(h){const run=()=>{history.pushState(null,'',h);route()};if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(run);else run()}

/* ---------- pulling, one card at a time ---------- */
let CK=null;
function startCook(id,set){const go=()=>{SETF=set;const R=sessionRows().sort((a,c)=>(a.r.k==='box')-(c.r.k==='box')||(SETF==='*'&&B[cur].dex?whereOpt(a.r.o).localeCompare(whereOpt(c.r.o)):0)||a.n-c.n);
    if(!R.length){toast('Nothing to pull from here right now');return}
    CK={id,set,keys:R.map(x=>String(x.it.k)),i:0,done:false};cook();const d=$('#cook');if(!d.open)d.showModal()};
  if(cur!==id||document.body.classList.contains('athome')){history.pushState(null,'','#'+id);route()}go()}
const ckNext=from=>{for(let j=from;j<CK.keys.length;j++)if(!have.has(itemOf(CK.keys[j])?.k))return j;return -1};
function miniSpread(k){const sp=spreadOf(k);if(!sp)return '';const kind=KINDOF[S.layout]||'dex16',per=Art.slotsOf(kind)/2,slots=[];let target=-1;
  sp.forEach((pg,side)=>{for(let j=0;j<per;j++){const x=pg&&pg!=='cover'?pg.p[j]:null;if(x&&String(x.k)===String(k))target=side*per+j;slots.push(x&&have.has(x.k)?{sp:x.sp,tint:SC[x.sp-1]}:null)}});
  const L=look(cur);return Art.binder(kind,{color:L.col,cover:L.cover,border:L.border,slots,target})}
function cook(){const d=$('#cook'),b=B[cur],L=look(cur);if(!CK)return;
  d.style.setProperty('--kc',L.col);d.style.color=inkOn(L.col);d.classList.toggle('gbg',!!L.greenBg);d.classList.toggle('lt',Art.lum(L.col)>.7);
  const keys=CK.keys.filter(k=>itemOf(k)),filed=keys.filter(k=>have.has(itemOf(k).k)).length,T=keys.length;
  const title=CK.set==='*'?(b.dex?'Everything':'All owned cards'):CK.set.split('|')[1];
  const head=`<div class="kh"><button class="ib" data-kx aria-label="Close">${IC.x}</button><div class="kt"><b>${esc(title)}</b><span>${b.dex&&CK.set!=='*'?esc(whereSet(CK.set).split(' › ')[0])+' → ':''}${esc(b.t)}${b.dex?' '+esc(b.s):''}</span></div><button class="ib" data-klist aria-label="Show as a list">${IC.list}</button></div>
    <div class="kp"><i style="width:${T?filed*100/T:0}%"></i></div><div class="kc"><span>${filed} filed</span><span>${T-filed} to go</span></div>`;
  if(CK.done||!T){d.innerHTML=`${head}<div class="kdone"><div class="kdart">${binderArt(cur)}</div><h1>All ${T} filed</h1><p>Nice work. The binder drawing on your home screen has filled in too.</p><div class="row"><button class="pill ink" data-kx>Back to the binder</button><button class="pill soft" data-khome>Home</button></div></div>`;return}
  const k=CK.keys[CK.i],it=itemOf(k);if(!it){CK.keys.splice(CK.i,1);return cook()}
  const inf=info(it),r=rel(it,inf,'*')||rel(it,inf),o=(r&&r.o)||(inf&&inf.pick)||{},isF=have.has(it.k),p=place[it.k]||{};
  const nx=ckNext(CK.i+1),ni=nx>=0?itemOf(CK.keys[nx]):null,no=ni?((rel(ni,info(ni),'*')||{}).o||{}):null;
  const num=String(o.num||it.num||'').split('/')[0],nm=b.dex?(o.name||it.en):it.name;
  const chips=[b.dex?'#'+String(it.sp).padStart(4,'0'):'',o.variant&&o.variant!=='Normal'?o.variant:'',o.label||'',r&&r.k==='box'?'If spare':'',r&&r.k==='up'?'Upgrade':''].filter(Boolean);
  const findTxt=b.dex?`${esc(whereOpt(o))}, number ${esc(num)}`:`${esc(it.setName||'')} ${esc(num)}`;
  d.innerHTML=`${head}<div class="kstage">${ni&&ni.sp?`<div class="kghost">${Art.sleeved({sp:ni.sp,tint:SC[ni.sp-1],name:no&&no.name||ni.en,num:no&&no.num||''},132,184)}</div>`:''}
      <div class="kbig${isF?' filed':''}">${it.sp?Art.sleeved({sp:it.sp,tint:SC[it.sp-1],special:!!o.spec||!!it.lbl,rh:/Reverse/.test(o.variant||''),name:nm,num:o.num||''},172,240):`<div class="knos">${art(it)}</div>`}${isF?'<span class="kok">Filed</span>':''}</div></div>
    <div class="ksheet"><small>Card ${CK.i+1} of ${CK.keys.length}</small><h1 class="${b.jp?'jp':''}">${esc(b.jp?it.name:nm)}</h1>${b.jp&&it.en!==it.name?`<p class="ken">${esc(it.en)}</p>`:''}
      <div class="kchips">${chips.map(c=>`<span${c==='If spare'?' class="spare"':''}>${esc(c)}</span>`).join('')}</div>
      <div class="ksteps"><div class="kst"><div class="kn">${esc(num||'—')}</div><div><b>FIND IT</b><span>${findTxt}</span>${r&&r.k==='box'?'<em>Only if there’s a duplicate in bulk</em>':''}</div></div>
        <div class="kst kf"><div><b>FILE IT</b><span>Page ${p.page||'—'}</span><em>Row ${p.row||'—'} · pocket ${p.col||'—'}</em></div><div class="kmini">${miniSpread(it.k)}</div></div></div>
      ${b.dex&&o.id&&!isF?`<button class="knh" data-knh="${esc(o.id)}">Not here? Use my next best card</button>`:'<span class="knh"></span>'}
      <div class="kfoot"><button class="ib" data-kprev aria-label="Previous card"${CK.i?'':' disabled'}>${IC.back}</button>
        ${isF?`<button class="got undo" data-kundo><b>Undo</b><span class="nx"><span><em>Filed</em>tap to take it out</span></span></button>`
          :`<button class="got" data-kgot><b>Got it</b>${ni?`<span class="nx"><span><em>Next</em>${esc(no&&no.name||ni.en)}${no&&no.num?' · '+esc(String(no.num).split('/')[0]):''}</span>${ni.sp?`<span class="th" style="--nc:${Art.mix(Art.safeTint(SC[ni.sp-1]||'#999999'),'#ffffff',.4)}"><svg viewBox="0 0 96 96" width="38" height="38">${Art.sprite(ni.sp,0,0,96)}</svg></span>`:''}</span>`:'<span class="nx"><span><em>Last one</em>then you’re done</span></span>'}</button>`}</div></div>`}
function cookGot(){const k=CK.keys[CK.i],it=itemOf(k);if(!it)return;
  if(B[cur].dex){const inf=info(it),r=rel(it,inf,'*')||rel(it,inf);if(r&&r.o&&r.o.id){picks[it.k]=r.o.id;store.set('pick-'+cur,picks,{t:'map',key:'pick-'+cur,field:String(it.k),v:r.o.id})}}
  have.add(it.k);store.set('have-'+cur,[...have],{t:'have',key:'have-'+cur,k:it.k,on:true});const pl=pulledOf();pl.delete(String(it.k));savePulled(pl);clearInf();
  const nx=ckNext(CK.i+1);if(nx<0){const back=ckNext(0);if(back<0)CK.done=true;else CK.i=back}else CK.i=nx;cook()}

$('#cook').addEventListener('close',()=>{if(!document.body.classList.contains('athome')){keep(build)}});
const route=()=>{menu(false);const h=location.hash.slice(1);if(!h||h==='home'){showHome();return}leaveHome();open(h)};
addEventListener('hashchange',route);
const mode=await Backend.detect();
if(mode==='login'){showLogin();return}
if(mode==='server'){
  if(Backend.localKeys().some(k=>k.startsWith('have-'))&&await Backend.serverEmpty().catch(()=>false)){
    const d=$('#mig');d.showModal();await new Promise(r=>d.addEventListener('close',r,{once:true}));
    if(d.returnValue==='yes'){const n=await Backend.sendAll();toast(`Moved ${n} saved items to your server`)}}
  await Backend.pull();try{COLL=await Backend.collection()}catch(e){try{COLL=JSON.parse(localStorage.getItem('dexb-coll'))}catch(x){}}
}else{try{COLL=JSON.parse(localStorage.getItem('dexb-coll'))}catch(e){}}
COMPLETE=store.get('complete',null);WEIGHTS=store.get('weights',null);
// 2.5: Fossil moved from folder 2 to folder 1; carry its ticks across once
if(!store.get('mig-vintage-2026-12',false)){const a=new Set(store.get('have-base-jungle',[])),bk=store.get('have-fossil-rocket',[]),fo=bk.filter(k=>/^FO\d/.test(k));
  if(fo.length){fo.forEach(k=>a.add(k));store.set('have-base-jungle',[...a]);store.set('have-fossil-rocket',bk.filter(k=>!/^FO\d/.test(k)))}
  const s1=store.get('s-base-jungle',null),s2=store.get('s-fossil-rocket',null);if(s1)store.set('s-base-jungle',{...s1,ppb:36});if(s2)store.set('s-fossil-rocket',{...s2,ppb:36});store.set('mig-vintage-2026-12',true)}
analyse();route();
try{if('serviceWorker' in navigator&&window.top===window&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{})}catch(e){}

})();
