{
/* the page as it was loaded: used to build the published copy */
const SRC0='<!DOCTYPE html>\n'+document.documentElement.outerHTML;
const PUBEL=document.getElementById('pub-data'),PUB=!!PUBEL||!!window.LS_PUB;let PUBAT=0;
if(PUB)document.documentElement.classList.add('pub');
/* ===== LadsaStats online: accounts, favourites, claims, admin, saving to Supabase ===== */
const CLOUD=window.LS_CLOUD||null;
let SB=null,ME=null,PROF=new Map(),MYCLAIMS=[],ALLCLAIMS=[],CLOUDOK=false,CLOUDWAIT=!!window.LS_CLOUD;
/* shown while the stats are still coming in, so a link never says “doesn’t exist” too early */
const waitBox=(what,back,label)=>CLOUDWAIT?`<div class="box ldbox"><span class="ldsp" aria-hidden="true"></span><p>Loading ${what}…</p></div>`:!CLOUDOK&&window.LS_CLOUD?`<div class="box"><p class="empty">Couldn’t load this ${what} right now. <a href="javascript:location.reload()">Try again</a> or go <a href="${back}">back to ${label}</a>.</p></div>`:'';
const isAdmin=()=>!!(ME&&ME.role==='admin');
/* read-only: a published copy, or the online site when not logged in as admin */
const CLOUDACTS=new Set(['admimg','admimgx','login','signup','dlgx','acmenu','logout','fav','myimg','myimgx','claim','claimx','clok','clno','admpw','admdel','admbk','admup']);
const RO=()=>PUB&&!(CLOUD&&isAdmin());
const emailFor=u=>`${u}@users.ladsastats.app`;
function applyRole(){
  document.documentElement.classList.toggle('pub',RO());
  document.documentElement.classList.toggle('cloud',!!CLOUD);
  document.documentElement.classList.toggle('is-admin',isAdmin());
  tmNav();
}
/* ---- saving (admins only; the database refuses everyone else anyway) ---- */
let SNAP={s:new Map(),p:new Map(),set:''},SAVEQ=null,SAVEST='ok';
function snapAll(){SNAP.s=new Map(D.series.map(s=>[s.id,JSON.stringify(s)]));SNAP.p=new Map(Object.entries(PL.players).map(([k,v])=>[k,JSON.stringify(v)]));SNAP.set=JSON.stringify(D.settings||{})}
function cloudStat(st){SAVEST=st;const b=$('#fst');if(!b||!CLOUD)return;b.className='cst '+st;b.title=st==='saving'?'Saving your changes to the database…':st==='err'?'Your last change didn’t save. Click to try again.':'Every change you make as admin is saved online for everyone straight away.';b.querySelector('span').textContent=st==='saving'?'Saving…':st==='err'?'Not saved, retry':'All changes saved'}
function cloudSave(){if(!CLOUD||!isAdmin())return;cloudStat('saving');clearTimeout(SAVEQ);SAVEQ=setTimeout(cloudFlush,350)}
async function cloudFlush(){
  const now=new Date().toISOString();
  const curS=new Map(D.series.map(s=>[s.id,JSON.stringify(s)])),curP=new Map(Object.entries(PL.players).map(([k,v])=>[k,JSON.stringify(v)]));
  const upS=[...curS].filter(([k,v])=>SNAP.s.get(k)!==v).map(([k,v])=>({id:k,data:JSON.parse(v),updated_at:now}));
  const delS=[...SNAP.s.keys()].filter(k=>!curS.has(k));
  const upP=[...curP].filter(([k,v])=>SNAP.p.get(k)!==v).map(([k,v])=>({sid:k,data:JSON.parse(v),updated_at:now}));
  const delP=[...SNAP.p.keys()].filter(k=>!curP.has(k));
  const set=JSON.stringify(D.settings||{});
  try{
    const chk=r=>{if(r.error)throw r.error};
    if(upS.length)chk(await SB.from('series').upsert(upS));
    if(delS.length)chk(await SB.from('series').delete().in('id',delS));
    if(upP.length)chk(await SB.from('players').upsert(upP));
    if(delP.length)chk(await SB.from('players').delete().in('sid',delP));
    if(set!==SNAP.set)chk(await SB.from('settings').upsert({key:'settings',value:JSON.parse(set),updated_at:now}));
    SNAP={s:curS,p:curP,set};cloudStat('ok');
  }catch(e){cloudStat('err');toast('Couldn’t save online: '+(e.message||'error'))}
}
/* ---- loading ---- */
async function cloudLoad(){
  const [s,p,st,pr]=await Promise.all([SB.from('series').select('data'),SB.from('players').select('sid,data'),SB.from('settings').select('key,value'),SB.from('profiles').select('id,username,display_name,avatar,role,favorites,claimed_sid,created_at')]);
  if(s.error||p.error)throw (s.error||p.error);
  const set=(st.data||[]).find(x=>x.key==='settings')?.value;
  D=normD({app:'h2h-tracker',version:3,settings:set||D.settings,series:s.data.map(r=>r.data)});
  PL=normP({app:'h2h-players',players:Object.fromEntries(p.data.map(r=>[r.sid,r.data]))});
  PROF=new Map((pr.data||[]).map(x=>[x.id,x]));
  snapAll();CLOUDOK=true;
}
async function loadMe(){
  const {data:{session}}=await SB.auth.getSession();
  ME=null;MYCLAIMS=[];ALLCLAIMS=[];
  if(session?.user){
    const {data}=await SB.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
    ME=data||null;if(ME)PROF.set(ME.id,ME);
    if(ME){const {data:cl}=await SB.from('claims').select('*').order('created_at',{ascending:false});(cl||[]).forEach(c=>c.user_id===ME.id&&MYCLAIMS.push(c));if(isAdmin())ALLCLAIMS=cl||[]}
  }
  try{await loadAccess()}catch(e){ACC=new Set()}
  applyRole();
}
async function cloudInit(){
  if(!CLOUD||!window.supabase){if(CLOUDWAIT){CLOUDWAIT=false;route()}return}
  setTimeout(()=>{if(CLOUDWAIT){CLOUDWAIT=false;route()}},25000);
  SB=supabase.createClient(CLOUD.url,CLOUD.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'ladsastats-auth'}});
  try{await loadMe();await cloudLoad();}catch(e){toast('Couldn’t reach the stats server, showing the last saved copy')}
  CLOUDWAIT=false;
  if(isAdmin())cloudStat('ok');
  route();cloudLive();
}
/* ---- account helpers ---- */
const nameOf=p=>p?(p.display_name||p.username):'';
function uav(p,size){const n=nameOf(p)||'?';return p&&p.avatar?`<img class="uav" src="${esc(p.avatar)}" width="${size}" height="${size}" alt="">`:`<span class="uav ui" style="width:${size}px;height:${size}px;font-size:${Math.round(size*.45)}px;--h:${hue(n)}">${esc(n.trim()[0]?.toUpperCase()||'?')}</span>`}
function renderAcct(){
  const el=$('#acct');if(!el)return;
  if(!CLOUD){el.hidden=true;return}
  el.hidden=false;
  el.innerHTML=ME?`<button type="button" class="acb" data-act="acmenu">${uav(ME,24)}<span>${esc(nameOf(ME))}</span>${isAdmin()?'<em>Admin</em>':''}</button>${U.acm?`<div class="acm"><a href="#me">My profile</a>${isAdmin()?'<a href="#admin">Admin</a>':''}<button type="button" data-act="logout">Log out</button></div>`:''}`
    :`<button type="button" class="acl" data-act="login">Log in</button><button type="button" class="acs" data-act="signup">Sign up</button>`;
}
function openDlg(mode,msg){
  const d=$('#dlg');d.hidden=false;
  d.innerHTML=`<form class="dlgb" id="authf" data-mode="${mode}"><button type="button" class="dlx" data-act="dlgx" aria-label="Close">×</button>
    <h3>${mode==='signup'?'Create an account':'Log in'}</h3>${msg?`<p class="mu">${esc(msg)}</p>`:''}
    <label>Username<input name="u" autocomplete="username" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" placeholder="3–20 letters, numbers or _"></label>
    ${mode==='signup'?'<label>Display name <small class="mu">(optional)</small><input name="n" maxlength="32" autocomplete="nickname"></label>':''}
    <label>Password<input name="p" type="password" autocomplete="${mode==='signup'?'new-password':'current-password'}" required minlength="6" maxlength="72"></label>
    <p class="aerr" hidden></p><button type="submit" class="primary">${mode==='signup'?'Create account':'Log in'}</button>
    <p class="mu sw">${mode==='signup'?'Already have an account? <a href="#" data-act="login">Log in</a>':'New here? <a href="#" data-act="signup">Create an account</a>'}</p>
    <p class="mu fine">You don’t need an account to use LadsaStats.</p></form>`;
  setTimeout(()=>d.querySelector('input')?.focus(),30);
}
const closeDlg=()=>{$('#dlg').hidden=true;$('#dlg').innerHTML=''};
async function authSubmit(f){
  const mode=f.dataset.mode,u=f.u.value.trim().toLowerCase(),p=f.p.value,err=f.querySelector('.aerr'),btn=f.querySelector('button[type=submit]');
  const fail=m=>{err.hidden=false;err.textContent=m;btn.disabled=false};
  if(!/^[a-z0-9_]{3,20}$/.test(u))return fail('Usernames are 3 to 20 letters, numbers or _');
  btn.disabled=true;
  try{
    if(mode==='signup'){
      const r=await fetch(CLOUD.url+'/functions/v1/account',{method:'POST',headers:{'Content-Type':'application/json',apikey:CLOUD.key},body:JSON.stringify({action:'signup',username:u,password:p,display_name:f.n?.value.trim()||u})});
      const j=await r.json().catch(()=>({}));if(!r.ok)return fail(j.error||'Couldn’t create the account');
    }
    const {error}=await SB.auth.signInWithPassword({email:emailFor(u),password:p});
    if(error)return fail(/invalid/i.test(error.message)?'Wrong username or password':error.message);
    closeDlg();await loadMe();await cloudLoad().catch(()=>{});toast(mode==='signup'?`Welcome, ${nameOf(ME)}!`+(isAdmin()?' You’re the admin.':''):`Logged in as ${nameOf(ME)}`);route();
  }catch(e){fail('Couldn’t reach the stats server')}
}
/* ---- favourites ---- */
const favs=()=>ME?.favorites||{players:[],teams:[]};
const isFav=(k,v)=>(favs()[k]||[]).some(x=>k==='teams'?same(x,v):x===v);
const favBtn=(k,v)=>CLOUD?`<button type="button" class="fav${isFav(k,v)?' on':''}" data-act="fav" data-k="${k}" data-v="${esc(v)}" title="${isFav(k,v)?'Remove from favourites':'Add to favourites'}" aria-label="Favourite">★</button>`:'';
async function toggleFav(k,v){
  if(!ME){openDlg('login','Log in to save favourites.');return}
  const f=favs(),l=f[k]||[];f[k]=isFav(k,v)?l.filter(x=>k==='teams'?!same(x,v):x!==v):[...l,v];ME.favorites=f;render();
  const {error}=await SB.from('profiles').update({favorites:f}).eq('id',ME.id);if(error)toast('Couldn’t save favourite');
}
/* ---- who claimed which player ---- */
const claimedBy=sid=>[...PROF.values()].find(p=>p.claimed_sid===sid);
/* ---- my profile ---- */
function renderMe(){
  const el=$('#v-me');
  if(!CLOUD){el.innerHTML='<div class="box"><p class="empty">Accounts are only on the online site.</p></div>';return}
  if(!ME){el.innerHTML=`<div class="box"><p class="empty">You’re not logged in. <a href="#" data-act="login">Log in</a> or <a href="#" data-act="signup">create an account</a>.</p></div>`;return}
  const all=[];const seen=new Set();for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])if(!seen.has(p.sid)){seen.add(p.sid);all.push([p.sid,pName(p.sid,p.name)])}
  all.sort((a,b)=>a[1].localeCompare(b[1]));
  const pend=MYCLAIMS.filter(c=>c.status==='pending'),last=MYCLAIMS[0];
  const myP=ME.claimed_sid;
  const f=favs();
  const nPend=pend.length;
  el.innerHTML=`<div class="meh"><div class="mepic">${uav(ME,88)}<div class="mepb"><button type="button" class="sm" data-act="myimg">${ME.avatar?'Change picture':'Add picture'}</button>${ME.avatar?'<button type="button" class="sm" data-act="myimgx">Remove</button>':''}</div></div>
      <div class="mei"><h2>${esc(nameOf(ME))}${isAdmin()?' <em class="adb">Admin</em>':''}</h2><p class="mu">@${esc(ME.username)}</p><p class="mu">Member since ${esc(fmtD(String(ME.created_at||'').slice(0,10)))}</p>
      ${myP?`<p class="meplay">Plays as ${plink(myP,pName(myP,''))}</p>`:''}</div></div>
    <div class="mgr2">
    <div class="box"><h2>Profile</h2><form class="mef" id="mef"><label>Display name<input name="n" maxlength="32" value="${esc(ME.display_name||'')}" placeholder="${esc(ME.username)}"></label><div class="btns"><button type="submit">Save</button></div></form></div>
    <div class="box"><h2>Your player</h2><div class="mef">${myP?`<div class="mepl">${av(myP,40,pName(myP,''))}<div><a href="#player/${esc(myP)}"><b>${esc(pName(myP,''))}</b></a><small class="mu">Linked to your account</small></div></div><p class="mu fine">Ask an admin if this is wrong.</p>`
      :nPend?`<p>Waiting for an admin to approve <b>${esc(pName(pend[0].sid,''))}</b>.</p><div class="btns"><button type="button" data-act="claimx" data-id="${pend[0].id}">Cancel request</button></div>`
      :`<p class="mu">Are you one of the players? Pick yourself and an admin will approve it.</p><label>Player<select id="clm"><option value="">Choose a player</option>${all.filter(([sid])=>!claimedBy(sid)).map(([sid,n])=>`<option value="${esc(sid)}">${esc(n)}</option>`).join('')}</select></label><div class="btns"><button type="button" data-act="claim">Claim player</button></div>${last&&last.status==='rejected'?`<p class="mu fine">Your last request (${esc(pName(last.sid,''))}) was turned down.</p>`:''}`}</div></div>
    <div class="box"><h2>Favourites</h2><div class="mef">${(f.players||[]).length||(f.teams||[]).length?`<div class="fvl">${(f.players||[]).map(sid=>`<div class="fvi">${av(sid,26,pName(sid,''))}<a href="#player/${esc(sid)}">${esc(pName(sid,''))}</a><small class="mu">Player</small>${favBtn('players',sid)}</div>`).join('')}${(f.teams||[]).map(t=>`<div class="fvi">${tLogo(t,'tl')}<a href="${tlink(t)}">${esc(t)}</a><small class="mu">Team</small>${favBtn('teams',t)}</div>`).join('')}</div>`:'<p class="mu">Tap ★ on a player or team page to add favourites.</p>'}</div></div>
    <div class="box"><h2>Password</h2><form class="mef" id="mepw"><label>New password<input name="p" type="password" minlength="6" maxlength="72" autocomplete="new-password" required></label><div class="btns"><button type="submit">Change password</button></div></form></div>
    </div>
    <div class="meout"><button type="button" data-act="logout">Log out</button></div>`;
}
/* ---- admin ---- */
function renderAdmin(){
  const el=$('#v-admin');
  if(!isAdmin()){el.innerHTML='<div class="box"><p class="empty">Admins only.</p></div>';return}
  const [,au]=view();const APG={'':'Accounts',players:'Players',access:'Access',activity:'Activity',site:'Site settings'};if(au&&!(au in APG))return renderAdminUser(au);const pg=au||'';
  const P=[...PROF.values()].sort((a,b)=>(b.role==='admin')-(a.role==='admin')||a.username.localeCompare(b.username));
  const players=[];const seen=new Set();for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])if(!seen.has(p.sid)){seen.add(p.sid);players.push([p.sid,pName(p.sid,p.name)])}
  players.sort((a,b)=>a[1].localeCompare(b[1]));
  const pend=ALLCLAIMS.filter(c=>c.status==='pending');
  const claimsBox=`<div class="box"><h2>Player claims <small>${pend.length} waiting</small></h2>${pend.length?`<div class="scroll"><table><tbody>${pend.map(c=>{const u=PROF.get(c.user_id);return `<tr><td>${uav(u,22)} ${esc(nameOf(u))} <span class="mu">@${esc(u?.username||'?')}</span></td><td>wants to be ${plink(c.sid,pName(c.sid,''))}${claimedBy(c.sid)?` <span class="mu">(already claimed by ${esc(nameOf(claimedBy(c.sid)))})</span>`:''}</td><td class="n"><button type="button" class="sm" data-act="clok" data-id="${c.id}">Approve</button> <button type="button" class="sm" data-act="clno" data-id="${c.id}">Reject</button></td></tr>`}).join('')}</tbody></table></div>`:'<p class="empty">No requests.</p>'}</div>`;
  const users=`<div class="box"><h2>Accounts <small>${P.length}</small></h2><div class="scroll"><table class="adu"><thead><tr><th>User</th><th>Picture</th><th>Role</th><th>Player</th><th>Password</th><th></th></tr></thead><tbody>${P.map(u=>{const me=u.id===ME.id;return `<tr><td><a class="aul" href="#admin/${u.id}">${uav(u,26)} <b>${esc(nameOf(u))}</b> <span class="mu">@${esc(u.username)}</span></a></td>
    <td class="nw"><button type="button" class="sm" data-act="admimg" data-id="${u.id}">Change</button>${u.avatar?` <button type="button" class="sm" data-act="admimgx" data-id="${u.id}" title="Remove picture">Remove</button>`:''}</td>
    <td><select data-adm="role" data-id="${u.id}"${me?' disabled title="You can’t change your own role"':''}>${['user','admin'].map(r=>`<option value="${r}"${u.role===r?' selected':''}>${r==='admin'?'Admin':'User'}</option>`).join('')}</select></td>
    <td><select data-adm="sid" data-id="${u.id}"><option value="">Not linked</option>${players.map(([sid,n])=>`<option value="${esc(sid)}"${u.claimed_sid===sid?' selected':''}>${esc(n)}</option>`).join('')}</select></td>
    <td><span class="pwr"><input type="password" placeholder="New password" minlength="6" id="pw-${u.id}" autocomplete="new-password"><button type="button" class="sm" data-act="admpw" data-id="${u.id}">Set</button></span></td>
    <td class="n">${me?'<span class="mu">You</span>':`<button type="button" class="sm danger" data-act="admdel" data-id="${u.id}">Delete</button>`}</td></tr>`}).join('')}</tbody></table></div></div>`;
  const data=`<div class="box"><h2>Stats data</h2><div class="mef">
    <div class="btns"><button type="button" data-act="admbk">Download backup</button><button type="button" data-act="admup">Upload save files</button></div>
    </div></div>`;
  if(pg==='activity'&&!ACT.data&&!ACT.busy&&!ACT.err)setTimeout(loadActivity,0);
  const tabs=`<div class="atabs">${Object.entries(APG).map(([k,l])=>`<a href="#admin${k?'/'+k:''}"${k===pg?' aria-current="page"':''}>${l}</a>`).join('')}</div>`;
  el.innerHTML=`<h2 class="pgh">Admin</h2>${tabs}${pg==='players'?playersAdminBox():pg==='access'?accessBox(P):pg==='activity'?activityBox():pg==='site'?typesBox()+data:claimsBox+users}`;
}
async function adminCall(action,body){
  const {data:{session}}=await SB.auth.getSession();
  const r=await fetch(CLOUD.url+'/functions/v1/account',{method:'POST',headers:{'Content-Type':'application/json',apikey:CLOUD.key,Authorization:'Bearer '+session?.access_token},body:JSON.stringify({action,...body})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Failed');return j;
}
async function smallImage(f,S){const bmp=await createImageBitmap(f),c=document.createElement('canvas');c.width=c.height=S;const k=Math.max(S/bmp.width,S/bmp.height),w=bmp.width*k,h=bmp.height*k;c.getContext('2d').drawImage(bmp,(S-w)/2,(S-h)/2,w,h);let u=c.toDataURL('image/webp',.82);if(!u.startsWith('data:image/webp'))u=c.toDataURL('image/jpeg',.82);return u}
function pickFile(accept,multi){return new Promise(ok=>{const i=document.createElement('input');i.type='file';i.accept=accept;i.multiple=!!multi;i.onchange=()=>ok([...i.files]);i.click()})}
async function cloudAction(a,b,e){
  const id=b.dataset.id;
  if(a==='login'||a==='signup'){e?.preventDefault();U.acm=false;openDlg(a);return true}
  if(a==='dlgx'){closeDlg();return true}
  if(a==='acmenu'){U.acm=!U.acm;renderAcct();return true}
  if(a==='logout'){U.acm=false;await SB.auth.signOut();ME=null;applyRole();toast('Logged out');if(['me','admin','import','files','add','settings'].includes(view()[0]))location.hash='#results';else route();return true}
  if(a==='fav'){toggleFav(b.dataset.k,b.dataset.v);return true}
  if(a==='myimg'){const [f]=await pickFile('image/*');if(!f)return true;try{const url=await smallImage(f,128);const {error}=await SB.from('profiles').update({avatar:url}).eq('id',ME.id);if(error)throw error;ME.avatar=url;PROF.set(ME.id,ME);toast('Picture saved');route()}catch(x){toast('Couldn’t save that picture')}return true}
  if(a==='myimgx'){await SB.from('profiles').update({avatar:''}).eq('id',ME.id);ME.avatar='';route();return true}
  if(a==='claim'){const sid=$('#clm')?.value;if(!sid){toast('Pick a player first');return true}const {error}=await SB.from('claims').insert({user_id:ME.id,sid});if(error){toast('Couldn’t send the request');return true}await loadMe();toast('Request sent to the admin');route();return true}
  if(a==='claimx'){await SB.from('claims').delete().eq('id',id);await loadMe();route();return true}
  if(a==='clok'||a==='clno'){const c=ALLCLAIMS.find(x=>String(x.id)===id);if(!c)return true;
    if(a==='clok'){const {error}=await SB.from('profiles').update({claimed_sid:c.sid}).eq('id',c.user_id);if(error){toast('Couldn’t approve');return true}const p=PROF.get(c.user_id);if(p)p.claimed_sid=c.sid}
    await SB.from('claims').update({status:a==='clok'?'approved':'rejected'}).eq('id',c.id);await loadMe();toast(a==='clok'?'Claim approved':'Claim rejected');route();return true}
  if(a==='admimg'){const [f]=await pickFile('image/*');if(!f)return true;try{const url=await smallImage(f,128);const {error}=await SB.from('profiles').update({avatar:url}).eq('id',id);if(error)throw error;const u=PROF.get(id);if(u)u.avatar=url;if(ME&&ME.id===id)ME.avatar=url;toast('Picture changed');render()}catch(x){toast('Could not change the picture')}return true}
  if(a==='admimgx'){try{const {error}=await SB.from('profiles').update({avatar:null}).eq('id',id);if(error)throw error;const u=PROF.get(id);if(u)u.avatar=null;if(ME&&ME.id===id)ME.avatar=null;toast('Picture removed');render()}catch(x){toast('Could not remove the picture')}return true}
  if(a==='admpw'){const v=$('#pw-'+id)?.value||'';if(v.length<6){toast('At least 6 characters');return true}try{await adminCall('set_password',{id,password:v});toast('Password changed');$('#pw-'+id).value=''}catch(x){toast(x.message)}return true}
  if(a==='admdel'){if(!arm(b))return true;try{await adminCall('delete_user',{id});PROF.delete(id);toast('User deleted');route()}catch(x){toast(x.message)}return true}
  if(a==='admbk'){dl(JSON.stringify(D,null,1),'ladsastats-matches.json');dl(JSON.stringify(PL,null,1),'ladsastats-players.json');return true}
  if(a==='admup'){const fs=await pickFile('.json,application/json',true);let ns=0,np=0;for(const f of fs){try{const o=JSON.parse(await f.text());
      if(o.series){const d=normD(o);for(const s of d.series){const i=D.series.findIndex(x=>x.id===s.id);if(i>=0)D.series[i]=s;else D.series.push(s);ns++}}
      if(o.players&&!o.series){const p=normP(o);for(const [k,v] of Object.entries(p.players)){PL.players[k]={...(PL.players[k]||{}),...v};np++}}}catch(x){toast('Couldn’t read '+f.name)}}
    if(ns||np){D=normD(D);commit();commitP();toast(`Uploaded ${ns} series and ${np} players`);route()}return true}
  return false;
}
function dl(text,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
document.addEventListener('submit',async e=>{
  const f=e.target;
  if(f.id==='trnf'){e.preventDefault();if(RO())return;const old=U.trn,nw=f.t.value.trim();if(!nw||!old){U.trn='';render();return}
    let n=0;for(const x of D.series){if(same(x.A,old)){x.A=nw;x.An=true;n++}if(same(x.B,old)){x.B=nw;x.Bn=true;n++}}
    {const ti=D.settings.timg||{},ko=old.trim().toLowerCase(),kn=nw.trim().toLowerCase();if(ti[ko]&&ko!==kn){ti[kn]=ti[ko];delete ti[ko]}}
    U.sel=U.sel.map(x=>same(x,old)?nw:x);U.trn='';commit();toast(`Renamed in ${n} match${n===1?'':'es'}`);location.hash=tlink(nw);render();return}
  if(f.id==='authf'){e.preventDefault();authSubmit(f)}
  if(f.id==='mef'){e.preventDefault();const n=f.n.value.trim().slice(0,32);const {error}=await SB.from('profiles').update({display_name:n}).eq('id',ME.id);if(error){toast('Couldn’t save');return}ME.display_name=n;PROF.set(ME.id,ME);toast('Profile saved');route()}
  if(f.id==='mepw'){e.preventDefault();const {error}=await SB.auth.updateUser({password:f.p.value});toast(error?'Couldn’t change the password':'Password changed');f.reset()}
});
document.addEventListener('change',async e=>{
  const t=e.target;if(!t.dataset||!t.dataset.adm)return;
  if(['pln','plr','plb'].includes(t.dataset.adm)){const sid=t.dataset.sid,o=PL.players[sid]||(PL.players[sid]={name:'',dn:'',img:'',note:'',seen:''}),v=t.value.trim();
    if(t.dataset.adm==='pln')o.name=v;if(t.dataset.adm==='plr')o.real=v.slice(0,60);if(t.dataset.adm==='plb')o.born=/^\d{4}-\d\d-\d\d$/.test(v)?v:'';
    MENTIX=null;commitP();toast('Saved');const a=t.closest('tr')?.querySelector('a.pl span');if(a)a.textContent=fullName(sid,t.closest('tr').children[1].textContent);return}
  if(t.dataset.adm==='acc'){const ok=await setAccess(t.dataset.id,t.dataset.f,t.checked);if(!ok)t.checked=!t.checked;return}
  if(t.dataset.adm==='acct'){
    const sid=t.dataset.sid,uid=t.value;
    const others=[...PROF.values()].filter(u=>u.claimed_sid===sid&&u.id!==uid);
    for(const u of others){const {error}=await SB.from('profiles').update({claimed_sid:null}).eq('id',u.id);if(error){toast('Couldn’t save');return}u.claimed_sid=null}
    if(uid){const {error}=await SB.from('profiles').update({claimed_sid:sid}).eq('id',uid);if(error){toast('Couldn’t save');return}const u=PROF.get(uid);if(u)u.claimed_sid=sid}
    toast(uid?`Linked to @${PROF.get(uid)?.username||''}`:'Account unlinked');render();return;
  }
  const id=t.dataset.id,patch=t.dataset.adm==='role'?{role:t.value}:{claimed_sid:t.value||null};
  if(patch.claimed_sid)for(const u of [...PROF.values()].filter(u=>u.claimed_sid===patch.claimed_sid&&u.id!==id)){const {error}=await SB.from('profiles').update({claimed_sid:null}).eq('id',u.id);if(!error)u.claimed_sid=null}
  const {error}=await SB.from('profiles').update(patch).eq('id',id);
  if(error){toast('Couldn’t save');return}const p=PROF.get(id);if(p)Object.assign(p,patch);toast('Saved');if(patch.claimed_sid!==undefined)render();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#dlg').hidden)closeDlg()});
document.addEventListener('click',e=>{if(!e.target.closest('#nav .dd'))$$('#nav .dd.open').forEach(x=>x.classList.remove('open'));if(U.acm&&!e.target.closest('#acct')){U.acm=false;renderAcct()}if(e.target.id==='dlg')closeDlg()});
/* ---- Team maker: only admins and people an admin gives access to ---- */
let ACC=new Set(),ALLACC=new Set();
/* hidden menus: add a line here for each new one; admins pick who sees it under Admin › Access */
const FEATURES=[{k:'team_maker',name:'Team maker',href:'#teammaker'}];
const hasF=k=>!!CLOUD&&(isAdmin()||ACC.has(k));
const canTM=()=>hasF('team_maker');
async function loadAccess(){
  ACC=new Set();ALLACC=new Set();if(!ME||!SB)return;
  const {data}=await SB.from('feature_access').select('user_id,feature');
  for(const r of data||[]){if(r.user_id===ME.id)ACC.add(r.feature);ALLACC.add(r.user_id+'|'+r.feature)}
}
function tmNav(){
  const Q=x=>document.querySelector(x);document.querySelectorAll('.tmk').forEach(e=>e.remove());
  const F=FEATURES.filter(f=>hasF(f.k));if(!F.length)return;
  const h=Q('#nav a[href="#h2h"]');
  if(h)h.insertAdjacentHTML('afterend',F.length===1?`<a class="tmk" href="${F[0].href}">${esc(F[0].name)}</a>`:`<div class="dd tmk" data-dd="tools"><button type="button" class="ddb" data-act="ddt" aria-haspopup="true">Tools<svg viewBox="0 0 10 6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button><div class="ddm">${F.map(f=>`<a href="${f.href}">${esc(f.name)}</a>`).join('')}</div></div>`);
  const l=Q('.lnav a[href="#h2h"]')||Q('.lnav a:last-child');if(l)l.insertAdjacentHTML('afterend',F.map(f=>`<a class="tmk" href="${f.href}">${esc(f.name)}</a>`).join(''));
}
async function setAccess(uid,k,on){
  const {error}=on?await SB.from('feature_access').insert({user_id:uid,feature:k}):await SB.from('feature_access').delete().eq('user_id',uid).eq('feature',k);
  if(error){toast('Couldn’t save');return false}
  const f=FEATURES.find(x=>x.k===k);ALLACC[on?'add':'delete'](uid+'|'+k);toast(`${f?f.name:k}: access ${on?'given':'removed'}`);
  for(const e of document.querySelectorAll('.acc th[data-f="'+k+'"] .mu'))e.textContent=[...ALLACC].filter(x=>x.endsWith('|'+k)).length;return true;
}
/* admin: every player's name, real name and birthday in one list */
function playersAdminBox(){
  const seen=new Map();for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[]){const z=seen.get(p.sid)||{sid:p.sid,name:p.name,maps:0,last:''};z.maps++;z.name=p.name;if((s.date||'')>z.last)z.last=s.date||'';seen.set(p.sid,z)}
  const L=[...seen.values()].sort((a,b)=>pName(a.sid,a.name).localeCompare(pName(b.sid,b.name),'en',{sensitivity:'base'}));
  return `<div class="box"><h2>Players <small>${L.length}</small><span class="apq"><input type="search" id="apq" placeholder="Search players" autocomplete="off"></span></h2><div class="scroll"><table class="apl"><thead><tr><th>Player</th><th>In-game name</th><th>Name</th><th>Real name</th><th>Birthday</th><th class="n">Maps</th></tr></thead><tbody>${L.map(z=>{const o=PL.players[z.sid]||{};return `<tr data-q="${esc((pName(z.sid,z.name)+' '+z.name+' '+(o.real||'')).toLowerCase())}"><td><a class="pl" href="#player/${esc(z.sid)}">${av(z.sid,24,z.name)}<span>${esc(fullName(z.sid,z.name))}</span></a></td><td class="mu">${esc(z.name)}</td><td><input data-adm="pln" data-sid="${esc(z.sid)}" value="${esc(o.name||'')}" placeholder="${esc(z.name)}" aria-label="Name"></td><td><input data-adm="plr" data-sid="${esc(z.sid)}" value="${esc(o.real||'')}" maxlength="60" aria-label="Real name"></td><td><input type="date" data-adm="plb" data-sid="${esc(z.sid)}" value="${esc(o.born||'')}" aria-label="Birthday"></td><td class="n" data-v="${z.maps}">${z.maps}</td></tr>`}).join('')||'<tr><td colspan="6" class="empty">No players yet.</td></tr>'}</tbody></table></div></div>`;
}
function accessBox(P){
  const users=P.filter(u=>u.role!=='admin').sort((a,b)=>nameOf(a).localeCompare(nameOf(b)));
  const cnt=f=>users.filter(u=>ALLACC.has(u.id+'|'+f.k)).length;
  return `<div class="box"><h2>Access</h2><div class="scroll"><table class="acc"><thead><tr><th>User</th>${FEATURES.map(f=>`<th class="c" data-f="${f.k}">${esc(f.name)} <span class="mu">${cnt(f)}</span></th>`).join('')}</tr></thead><tbody>${users.map(u=>`<tr><td><a class="aul" href="#admin/${u.id}">${uav(u,22)} <b>${esc(nameOf(u))}</b> <span class="mu">@${esc(u.username)}</span></a></td>${FEATURES.map(f=>`<td class="c"><input type="checkbox" class="accb" data-adm="acc" data-f="${f.k}" data-id="${u.id}" aria-label="${esc(f.name)} for ${esc(nameOf(u))}"${ALLACC.has(u.id+'|'+f.k)?' checked':''}></td>`).join('')}</tr>`).join('')||`<tr><td colspan="${FEATURES.length+1}" class="empty">No other accounts yet.</td></tr>`}</tbody></table></div></div>`;
}
const TM=()=>{U.tm=U.tm||{};const t=U.tm;t.sel=t.sel||[];t.guests=t.guests||[];return t};
function tmPool(){
  const list=gl();
  const A=new Map(pAgg(list,'all').map(x=>[x.sid,x]));
  const every=new Map(pAgg(D.series,'all').map(x=>[x.sid,x]));
  return {A,every,maps:list.reduce((a,s)=>a+s.maps.length,0)};
}
const TMBY={rating:{l:'Rating',f:o=>rating(o),d:2},adr:{l:'ADR',f:o=>o.r?o.dmg/o.r:null,d:1},kd:{l:'K/D',f:o=>o.d?o.k/o.d:o.k,d:2},kast:{l:'KAST',f:o=>o.r?o.kast/o.r*100:null,d:1}};
function tmPlayers(){
  const {A,every,maps}=tmPool(),t=TM(),M=TMBY[t.by]||TMBY.rating;
  const out=[];
  for(const [sid,x] of every){const a=A.get(sid),r=a?rating(a.o):null,n=a?a.maps:0,v=a?M.f(a.o):null;
    out.push({id:sid,sid,name:pName(sid,x.lastName),r,maps:n,v,last:x.last})}
  const known=out.filter(p=>p.v!=null&&p.maps),avg=known.length?known.reduce((a,p)=>a+p.v*p.maps,0)/known.reduce((a,p)=>a+p.maps,0):1;
  const avgR=known.length?known.reduce((a,p)=>a+(p.r??1)*p.maps,0)/known.reduce((a,p)=>a+p.maps,0):1;
  for(const p of out)p.use=((p.v??avg)*p.maps+avg*2)/(p.maps+2);
  for(const g of t.guests)out.push({id:g.id,guest:true,name:g.name,r:g.r,maps:0,v:null,use:t.by==='rating'||!t.by?g.r:avg*g.r/(avgR||1),last:''});
  out.maps=maps;out.avg=avg;return out;
}
/* how often each pair has been on the same side lately (for “New teammates”) */
function tmMates(){
  const from=ymd(new Date(Date.now()-864e5*60)),c=new Map();
  for(const s of D.series){if((s.date||'')<from)continue;for(const m of s.maps){const ps=m.demo?.players||[];
    for(let i=0;i<ps.length;i++)for(let j=i+1;j<ps.length;j++)if(ps[i].g===ps[j].g){const k=[ps[i].sid,ps[j].sid].sort().join('|');c.set(k,(c.get(k)||0)+1)}}}
  return c;
}
const tmPairs=(T,C)=>{let n=0;for(const X of T)for(let i=0;i<X.length;i++)for(let j=i+1;j<X.length;j++)n+=C.get([X[i].id,X[j].id].sort().join('|'))||0;return n};
function tmMake(ps,t){
  const mode=t.mode||'fair',alt=t.alt||0;
  if(mode==='random'){const sh=[...ps].sort(()=>Math.random()-.5),h=Math.ceil(sh.length/2);return [sh.slice(0,h),sh.slice(h)]}
  if(mode==='snake'){const o=[...ps].sort((a,b)=>b.use-a.use),T=[[],[]];o.forEach((p,i)=>T[[0,1,1,0][i%4]].push(p));if(alt%2)T.reverse();return T}
  const R=tmSplit(ps,2,alt,true);
  if(mode==='fresh'){const C=tmMates(),near=R.all.filter(x=>x.d<=R.all[0].d+Math.max(0.06,R.all[0].d*0.5));
    const sc=near.map(x=>({x,n:tmPairs(x.teams,C)})).sort((a,b)=>a.n-b.n||a.x.d-b.x.d);const lo=sc.filter(y=>y.n===sc[0].n);return lo[alt%lo.length].x.teams}
  return R.pick.teams;
}
function tmSplit(ps,k,want,full){
  const n=ps.length,sz=Array.from({length:k},(_,i)=>Math.floor(n/k)+(i<n%k?1:0));
  const score=teams=>{const s=teams.map(T=>T.reduce((a,p)=>a+p.use,0));return Math.max(...s)-Math.min(...s)};
  const found=new Map();const keep=teams=>{const key=teams.map(T=>T.map(p=>p.id).sort().join(',')).sort().join('|');if(!found.has(key))found.set(key,{teams:teams.map(T=>[...T]),d:score(teams)})};
  if(k===2&&n<=20){
    const a=sz[0],idx=[...Array(n).keys()];const pick=[];
    const rec=(st)=>{if(pick.length===a){const s=new Set(pick);if(sz[0]===sz[1]&&!s.has(0))return;keep([pick.map(i=>ps[i]),idx.filter(i=>!s.has(i)).map(i=>ps[i])]);return}
      for(let i=st;i<=n-(a-pick.length);i++){pick.push(i);rec(i+1);pick.pop()}};
    rec(0);
  }else{
    for(let it=0;it<400;it++){
      const sh=[...ps].sort(()=>Math.random()-.5);let T=[],o=0;for(const z of sz){T.push(sh.slice(o,o+z));o+=z}
      let best=score(T),imp=true;
      while(imp){imp=false;
        for(let i=0;i<k;i++)for(let j=i+1;j<k;j++)for(let x=0;x<T[i].length;x++)for(let y=0;y<T[j].length;y++){
          [T[i][x],T[j][y]]=[T[j][y],T[i][x]];const sc=score(T);if(sc<best-1e-9){best=sc;imp=true}else [T[i][x],T[j][y]]=[T[j][y],T[i][x]]}}
      keep(T);
    }
  }
  const all=[...found.values()].sort((x,y)=>x.d-y.d);
  const top=all.filter(x=>x.d<=all[0].d+0.05).slice(0,40);
  const pick=top[want%top.length]||all[0];return full?{pick,all}:pick;
}
function renderTeamMaker(){
  const el=$('#v-teammaker');if(!el)return;
  if(!canTM()){el.innerHTML=CLOUDWAIT?'<div class="box ldbox"><span class="ldsp" aria-hidden="true"></span><p>Loading…</p></div>':'';return}
  const t=TM(),P=tmPlayers(),byId=new Map(P.map(p=>[p.id,p]));
  t.sel=t.sel.filter(id=>byId.has(id));
  const q=(t.q||'').trim().toLowerCase(),sel=new Set(t.sel);
  const rt=p=>p.r==null?'<span class="mu">–</span>':`<span class="${p.r>=1.1?'W':p.r<=0.9?'L':''}">${p.r.toFixed(2)}</span>`;
  const pic=(p,z)=>p.guest?`<span class="uav ui" style="width:${z}px;height:${z}px;font-size:${Math.round(z/2)}px">${esc(p.name[0]||'?')}</span>`:av(p.sid,z,p.name);
  const list=P.filter(p=>!q||p.name.toLowerCase().includes(q)).sort((a,b)=>String(b.last).localeCompare(String(a.last))||a.name.localeCompare(b.name));
  const n=t.sel.length;
  const pick=`<div class="box tmpick"><h2>Who’s playing <span class="mu">${n} picked</span>${n?'<button type="button" class="lnk" data-act="tmclr">Clear</button>':''}</h2>
    <div class="tmq"><input type="search" id="tmq" placeholder="Search players" value="${esc(t.q||'')}" autocomplete="off"><span class="tmnote">Ratings follow your filters${P.maps?` (${P.maps} map${P.maps===1?'':'s'})`:''}. Change them to use other games.</span></div>
    <div class="tml"><table class="tmtab"><thead><tr><th class="tmc"></th><th>Player</th><th class="n">Maps</th><th class="n">Rating</th></tr></thead><tbody>${list.map(p=>`<tr class="tmrw${sel.has(p.id)?' on':''}" data-act="tmp" data-id="${esc(p.id)}" aria-selected="${sel.has(p.id)}"><td class="tmc"><span class="tck"><svg viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span></td><td><span class="tmpl">${pic(p,20)}<span class="tmn">${esc(p.name)}${p.guest?' <small class="mu">guest</small>':''}</span></span></td><td class="n" data-v="${p.guest?'':p.maps}">${p.guest?'<span class="mu">–</span>':p.maps}</td><td class="n" data-v="${p.r??''}">${rt(p)}</td></tr>`).join('')||`<tr><td colspan="4" class="empty">No players found.</td></tr>`}</tbody></table></div>
    <form class="tmg" id="tmg"><input name="n" placeholder="Guest name" maxlength="24" required><input name="r" type="number" step="0.01" min="0.3" max="2.5" value="1.00" title="Rating" required><button type="submit" class="btn">Add guest</button></form></div>`;
  let res='';
  if(n<2)res=`<p class="empty tmemp">Pick at least 2 players.</p>`;
  else{
    const ps=t.sel.map(id=>byId.get(id));
    let sp=t.res&&t.res.ids&&t.res.ids.length===2&&t.res.ids.flat().length===n&&t.res.ids.flat().every(id=>sel.has(id))?t.res.ids.map(T=>T.map(id=>byId.get(id))):null;
    if(!sp){sp=tmMake(ps,t);t.res={ids:sp.map(T=>T.map(p=>p.id))};saveUI()}
    const M=TMBY[t.by]||TMBY.rating,sums=sp.map(T=>T.reduce((a,p)=>a+p.use,0)),avs=sp.map((T,i)=>sums[i]/T.length),dd=Math.abs(avs[0]-avs[1]),rel=dd/(P.avg||1);
    const mv=p=>t.by&&t.by!=='rating'?(p.guest?'<span class="mu">–</span>':p.v==null?'<span class="mu">–</span>':p.v.toFixed(M.d)):rt(p);
    const mates=t.mode==='fresh'?tmPairs(sp,tmMates()):0;
    res=`<div class="tmres">${sp.map((T,i)=>`<table class="tmtt t${i+1}"><thead><tr><th>Team ${i+1} <span class="mu">${T.length}</span></th><th class="n" data-tip="Average ${M.l}">${avs[i].toFixed(M.d)}</th></tr></thead><tbody>${T.map(p=>`<tr class="tmrw${t.pk===p.id?' pk':''}" data-act="tmsw" data-id="${esc(p.id)}"><td><span class="tmpl">${pic(p,20)}<span class="tmn">${esc(p.name)}</span></span></td><td class="n">${mv(p)}</td></tr>`).join('')}</tbody></table>`).join('')}</div>
      <div class="tmfoot">${sp[0].length===sp[1].length?`<span class="${rel<=0.03?'W':rel>=0.12?'L':''}">${M.l} difference ${dd.toFixed(M.d)}</span>`:`<span>${sp[0].length} v ${sp[1].length}</span><span class="mu">The bigger team gets the lower ratings</span>`}${t.mode==='fresh'?`<span>${mates?`${mates} map${mates===1?'':'s'} together lately`:'Nobody has been teammates lately'}</span>`:''}<span class="mu">${t.pk?'Click a player on the other team to swap them':'Click two players to swap them'}</span></div>`;
  }
  el.innerHTML=`<h2 class="pgh">Team maker</h2>${pick}<div class="box tmbox"><h2>Teams<span class="tmbtn"><button type="button" class="btn pri" data-act="tmgo"${n<2?' disabled':''}>New teams</button><button type="button" class="btn" data-act="tmcopy"${n<2?' disabled':''}>Copy</button></span></h2><div class="tmo"><div class="tmog"><small>How</small><div class="tg">${[['fair','Fairest','Closest average'],['snake','Snake draft','Best two as captains, picking 1-2-2-1'],['fresh','New teammates','Fair, with as few repeat teammates from the last 60 days as possible'],['random','Random','']].map(([k,l,h])=>`<button type="button" class="${(t.mode||'fair')===k?'on':''}" data-act="tmmode" data-v="${k}"${h?` data-tip="${h}"`:''}>${l}</button>`).join('')}</div></div><div class="tmog"><small>Balance by</small><div class="tg">${Object.entries(TMBY).map(([k,v])=>`<button type="button" class="${(t.by||'rating')===k?'on':''}" data-act="tmby" data-v="${k}">${v.l}</button>`).join('')}</div></div></div>${res}</div>`;
  const qi=$('#tmq');qi.oninput=()=>{t.q=qi.value;const c=qi.selectionStart;renderTeamMaker();const n2=$('#tmq');n2.focus();n2.setSelectionRange(c,c)};
  $('#tmg').onsubmit=e=>{e.preventDefault();const f=e.target,nm=f.n.value.trim(),r=Math.min(2.5,Math.max(0.3,+f.r.value||1));if(!nm)return;const id='g'+Date.now().toString(36);t.guests.push({id,name:nm,r});t.sel.push(id);t.res=null;saveUI();renderTeamMaker()};
}
function tmAct(act,b){
  const t=TM();
  if(act==='tmp'){const id=b.dataset.id,i=t.sel.indexOf(id);if(i<0)t.sel.push(id);else{t.sel.splice(i,1);if(id[0]==='g'&&t.guests.some(g=>g.id===id))t.guests=t.guests.filter(g=>g.id!==id)}t.res=null;t.pk=null}
  else if(act==='tmclr'){t.sel=[];t.guests=[];t.res=null;t.pk=null}
  else if(act==='tmgo'){t.alt=(t.alt||0)+1;t.res=null;t.pk=null}
  else if(act==='tmmode'){t.mode=b.dataset.v;t.alt=0;t.res=null;t.pk=null}
  else if(act==='tmby'){t.by=b.dataset.v;t.alt=0;t.res=null;t.pk=null}
  else if(act==='tmsw'){const id=b.dataset.id;
    if(!t.pk||t.pk===id)t.pk=t.pk===id?null:id;
    else{const R=t.res.ids,a=R.findIndex(T=>T.includes(t.pk)),c=R.findIndex(T=>T.includes(id));
      if(a===c)t.pk=id;else{R[a][R[a].indexOf(t.pk)]=id;R[c][R[c].indexOf(id)]=t.pk;t.pk=null}}}
  else if(act==='tmcopy'){const byId=new Map(tmPlayers().map(p=>[p.id,p]));const txt=(t.res?.ids||[]).map((T,i)=>`Team ${i+1}: `+T.map(id=>byId.get(id)?.name||'?').join(', ')).join('\n');
    navigator.clipboard?.writeText(txt).then(()=>toast('Teams copied'),()=>toast('Couldn’t copy'));return}
  saveUI();renderTeamMaker();
}

/* typing @ in a text box with data-mention shows a little list of players to pick from */
const MAC={el:null,box:null,items:[],i:0,start:0};
function macCaret(ta,pos){const d=document.createElement('div'),cs=getComputedStyle(ta);
  for(const k of ['boxSizing','width','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','whiteSpace','wordWrap','tabSize'])d.style[k]=cs[k];
  d.style.position='absolute';d.style.visibility='hidden';d.style.whiteSpace='pre-wrap';d.style.wordWrap='break-word';d.style.top='0';d.style.left='-9999px';
  d.textContent=ta.value.slice(0,pos);const sp=document.createElement('span');sp.textContent='\u200b';d.appendChild(sp);document.body.appendChild(d);
  const r=ta.getBoundingClientRect(),x=r.left+sp.offsetLeft-ta.scrollLeft,y=r.top+sp.offsetTop-ta.scrollTop+parseFloat(cs.lineHeight||'18');d.remove();return {x,y}}
function macHide(){if(MAC.box)MAC.box.hidden=true;MAC.items=[]}
function macShow(ta){
  const pos=ta.selectionStart,before=ta.value.slice(0,pos),m=before.match(/(^|[\s(])@([\p{L}\p{N}_.\-]{0,32})$/u);
  if(!m){macHide();return}
  const q=m[2].toLowerCase();MAC.start=pos-m[2].length-1;MAC.el=ta;
  lastSeenName('');const L=[...LSN.keys()].map(sid=>({sid,n:pName(sid,LSN.get(sid)),r:realOf(sid)})).filter(z=>!q||z.n.toLowerCase().includes(q)||z.r.toLowerCase().includes(q)||z.n.replace(/\s+/g,'').toLowerCase().includes(q))
    .sort((a,b)=>(+!a.n.toLowerCase().startsWith(q))-(+!b.n.toLowerCase().startsWith(q))||a.n.localeCompare(b.n,'en',{sensitivity:'base'})).slice(0,8);
  if(!L.length){macHide();return}
  MAC.items=L;MAC.i=Math.min(MAC.i,L.length-1);
  if(!MAC.box){MAC.box=document.createElement('div');MAC.box.className='mac';document.body.appendChild(MAC.box);
    MAC.box.addEventListener('mousedown',e=>{const b=e.target.closest('[data-mi]');if(!b)return;e.preventDefault();macPick(+b.dataset.mi)})}
  MAC.box.innerHTML=L.map((z,k)=>`<div class="mac-i${k===MAC.i?' on':''}" data-mi="${k}">${av(z.sid,22,z.n)}<span>${fullNameH(z.sid,z.n)}</span></div>`).join('');
  MAC.box.hidden=false;const c=macCaret(ta,MAC.start),W=MAC.box.offsetWidth,H=MAC.box.offsetHeight;
  let x=Math.min(c.x,innerWidth-W-8),y=c.y+4;if(y+H>innerHeight-8)y=c.y-H-24;MAC.box.style.left=Math.max(8,x)+'px';MAC.box.style.top=Math.max(8,y)+'px';
}
function macPick(k){const z=MAC.items[k],ta=MAC.el;if(!z||!ta)return;const pos=ta.selectionStart,tag='@'+z.n.replace(/\s+/g,'')+' ';
  ta.value=ta.value.slice(0,MAC.start)+tag+ta.value.slice(pos);const np=MAC.start+tag.length;ta.setSelectionRange(np,np);ta.focus();macHide();
  ta.dispatchEvent(new Event('input',{bubbles:true}))}
document.addEventListener('input',e=>{const t=e.target;if(t&&t.matches&&t.matches('textarea[data-mention],input[data-mention]')){MAC.i=0;macShow(t)}});
document.addEventListener('keydown',e=>{if(!MAC.items.length||MAC.box?.hidden||e.target!==MAC.el)return;
  if(e.key==='ArrowDown'){e.preventDefault();MAC.i=(MAC.i+1)%MAC.items.length;macShow(MAC.el)}
  else if(e.key==='ArrowUp'){e.preventDefault();MAC.i=(MAC.i-1+MAC.items.length)%MAC.items.length;macShow(MAC.el)}
  else if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();macPick(MAC.i)}
  else if(e.key==='Escape'){e.preventDefault();macHide()}},true);
document.addEventListener('focusout',e=>{if(e.target===MAC.el)setTimeout(macHide,120)});
addEventListener('scroll',()=>{if(MAC.items.length&&MAC.el)macShow(MAC.el)},true);

/* ---- every table can be sorted by clicking a column header ---- */
const TSORT=new Map();
const tHeadRow=t=>t.tHead&&t.tHead.rows.length?t.tHead.rows[t.tHead.rows.length-1]:null;
const tCanSort=t=>{const h=tHeadRow(t);return !!(h&&t.tBodies[0]&&!t.classList.contains('ebt')&&!t.querySelector('th[data-sort],tbody input,tbody select,tbody textarea'))};
const tKey=t=>(document.body.dataset.view||'')+'|'+t.className.replace(/\bts\S*/g,'').trim()+'|'+[...tHeadRow(t).cells].map(c=>c.textContent.trim()).join('/');
const tCol=cell=>{let i=0;for(const c of cell.parentNode.cells){if(c===cell)return i;i+=c.colSpan||1}return -1};
const tCell=(tr,col)=>{let i=0;for(const c of tr.cells){if(col>=i&&col<i+(c.colSpan||1))return c;i+=c.colSpan||1}return null};
const MON={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
function tVal(c){
  if(!c)return null;if(c.dataset.v!=null&&c.dataset.v!=='')return +c.dataset.v;
  const lk=c.querySelector('a');const t=((lk&&lk.textContent.trim())||c.textContent).replace(/\u2212/g,'-').replace(/\s+/g,' ').trim();
  if(!t||/^[—–-]$/.test(t)||/^(never|n\/a)$/i.test(t))return null;
  if(/^(just now|online|now)/i.test(t))return 0;
  let m=t.match(/^(\d+)\s*(s|sec|m|min|mins|h|hr|hrs|hour|hours|d|day|days|w|wk|week|weeks|mo|month|months|y|yr|year|years)\b.*ago$/i);
  if(m){const u=m[2].toLowerCase()[0],x=m[2].toLowerCase();const mult=x.startsWith('mo')?43200:{s:1/60,m:1,h:60,d:1440,w:10080,y:525600}[u];return -(+m[1])*mult}
  m=t.match(/^(?:[A-Za-z]+,? )?(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})/);if(m&&MON[m[2].toLowerCase()]!=null)return new Date(+m[3],MON[m[2].toLowerCase()],+m[1]).getTime();
  m=t.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]*$/);if(m&&MON[m[2].toLowerCase()]!=null){const n=new Date();let d=new Date(n.getFullYear(),MON[m[2].toLowerCase()],+m[1]);if(d-n>864e5*2)d.setFullYear(d.getFullYear()-1);return d.getTime()}
  m=t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);if(m)return new Date(+m[3]<100?2000+ +m[3]:+m[3],m[2]-1,+m[1]).getTime();
  m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return new Date(+m[1],m[2]-1,+m[3]).getTime();
  m=t.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/i);if(m&&(m[1]||m[2]))return (+m[1]||0)*60+(+m[2]||0);
  m=t.match(/^(\d{1,2}):(\d{2})$/);if(m)return +m[1]*60+ +m[2];
  if(/^\d+\s*v\s*\d+/i.test(t))return t.toLowerCase();
  m=t.match(/^[+-]?\d+(?:[ ,]\d{3})*(?:\.\d+)?/);if(m)return parseFloat(m[0].replace(/[ ,]/g,''));
  return t.toLowerCase();
}
function tApply(t,st){
  const h=tHeadRow(t),tb=t.tBodies[0];
  const all=[...tb.rows];all.forEach((r,i)=>{if(r.dataset.oi==null)r.dataset.oi=i});
  const pinned=r=>r.classList.contains('gs')||r.classList.contains('pin')||(r.cells.length===1&&(r.cells[0].colSpan||1)>1);
  const rows=all.filter(r=>!pinned(r)),pins=all.filter(pinned);if(rows.length<2&&st)return;
  const rankCol=h.cells[0]&&h.cells[0].textContent.trim()==='#';
  if(st){const byRank=rankCol&&st.col===0;
    const v=rows.map(r=>({r,v:byRank?+r.dataset.oi:tVal(tCell(r,st.col)),i:+r.dataset.oi}));
    v.sort((a,b)=>{if(a.v==null||b.v==null)return a.v==null&&b.v==null?a.i-b.i:a.v==null?1:-1;
      const c=typeof a.v==='number'&&typeof b.v==='number'?a.v-b.v:String(a.v).localeCompare(String(b.v),'en',{numeric:true});return c?c*st.dir:a.i-b.i});
    v.forEach(x=>tb.appendChild(x.r));
  }else rows.sort((a,b)=>a.dataset.oi-b.dataset.oi).forEach(r=>tb.appendChild(r));
  pins.forEach(r=>tb.appendChild(r));
  if(rankCol)[...tb.rows].filter(r=>!pinned(r)).forEach((r,i)=>{const c=r.cells[0];if(c&&/^\d+$/.test(c.textContent.trim()))c.textContent=i+1});
  [...h.cells].forEach(c=>{c.classList.remove('ts-up','ts-dn');if(st&&tCol(c)===st.col)c.classList.add(st.dir>0?'ts-up':'ts-dn')});
}
function tScan(){for(const t of document.querySelectorAll('table:not(.tsdone)')){t.classList.add('tsdone');if(!tCanSort(t))continue;t.classList.add('tsable');
  [...tHeadRow(t).cells].forEach(c=>{if(!c.textContent.trim()||(c.colSpan||1)>1)c.classList.add('tsno')});
  const st=TSORT.get(tKey(t));if(st)tApply(t,st)}}
window.lsT={tCol,tVal,tCell};window.lsX={get D(){return D},pAgg};let tScanQ=0;new MutationObserver(()=>{if(!tScanQ)tScanQ=requestAnimationFrame(()=>{tScanQ=0;tScan()})}).observe(document.body,{childList:true,subtree:true});tScan();
document.addEventListener('click',e=>{
  const th=e.target.closest('table.tsable>thead>tr:last-child>th:not(.tsno)');if(!th||e.target.closest('a,button,input,label'))return;
  const t=th.closest('table'),k=tKey(t),col=tCol(th),cur=TSORT.get(k);
  let st;if(cur&&cur.col===col)st=cur.dir===cur.first?{col,dir:-cur.dir,first:cur.first}:null;
  else{const tb=t.tBodies[0];const v=[...tb.rows].map(r=>tVal(tCell(r,col))).find(x=>x!=null);const first=(typeof v==='number'&&!(col===0&&th.textContent.trim()==='#'))?-1:1;st={col,dir:first,first}}
  if(st)TSORT.set(k,st);else TSORT.delete(k);tApply(t,st);
});
/* ---- demo reader on demand (online site loads it only when an admin imports demos) ---- */
async function needParser(){
  if(document.getElementById('dp-src'))return;
  if(!window.LS_PARSER){await new Promise((ok,no)=>{const s=document.createElement('script');s.src='parser.js';s.onload=ok;s.onerror=()=>no(new Error('Couldn’t load the demo reader'));document.head.appendChild(s)})}
  for(const [id,txt] of [['dp-src',LS_PARSER.src],['dp-wasm',LS_PARSER.wasm]]){const s=document.createElement('script');s.type='text/plain';s.id=id;s.textContent=txt;document.body.appendChild(s)}
}

applyRole();
const MAPS_5V5=['Ancient','Anubis','Cache','Dust2','Inferno','Mirage','Nuke','Overpass','Train','Vertigo'];
const MAPS_WM=['Poseidon','Sanctum','Debris','El Dorado','Brewery','Dogtown','Rooftop','Transit'];
const MAPS=[...MAPS_5V5,...MAPS_WM];
/* nice names for demo map ids (de_eldorado -> El Dorado) */
const MAPNICE={dust2:'Dust2',eldorado:'El Dorado',el_dorado:'El Dorado',pool_day:'Pool Day',poolday:'Pool Day'};
const niceMap=n=>{const raw=String(n||'').trim(),k=raw.toLowerCase().replace(/^(de|cs|ar|gd|dz)_/,'');return MAPNICE[k]||MAPS.find(x=>x.toLowerCase().replace(/ /g,'')===k.replace(/[ _]/g,''))||raw};
/* map options grouped: 5v5 maps, Wingman maps, then any other map in your data */
function mapGroups(){const have=mapsAll().map(niceMap);return [['',[...new Set([...MAPS,...have])].filter(Boolean).sort((a,b)=>a.localeCompare(b))]]}
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>{const x=parseInt(v,10);return isNaN(x)||x<0?0:x};
const nv=v=>{if(v===''||v==null)return '';const x=Number(v);return isFinite(x)&&x>=0?Math.round(x*100)/100:''};
const opp=s=>s==='T'?'CT':'T';
const same=(x,y)=>String(x).toLowerCase()===String(y).toLowerCase();
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>ymd(new Date());
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const fmtD=s=>{const [y,m,d]=String(s).split('-').map(Number);return y?new Date(y,m-1,d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):''};
/* when each map started and ended (minutes after midnight). A start time set by an admin wins;
   otherwise a map starts 5 minutes after the one before ends, and the first map starts at the match time.
   A map's length comes from its demo. */
const mapSecs=m=>m.len||(m.demo?.rd?m.demo.rd.reduce((t,r)=>t+(r.d||0)+20,0):0);
const hm2m=t=>{if(!/^\d\d:\d\d$/.test(t||''))return null;const [h,m]=t.split(':').map(Number);return h*60+m};
const m2hm=x=>`${String(Math.floor(x/60)%24).padStart(2,'0')}:${String(x%60).padStart(2,'0')}`;
function mapTimes(s){let cur=hm2m(s.time);return s.maps.map((m,i)=>{
  const st=hm2m(m.t)??(i===0?hm2m(s.time):cur);if(st==null||m.ff){return null}
  const len=mapSecs(m),en=len?st+Math.round(len/60):null;cur=en!=null?en+5:null;return {st,en,set:!!m.t}})}
const fmtDay=s=>{const [y,m,d]=String(s).split('-').map(Number);return y?new Date(y,m-1,d).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):''};
const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:'';
const num=x=>Number.isInteger(x)?String(x):x.toFixed(1);
const PC=(w,p)=>p?Math.round(w/p*100):null;
const rdS=x=>(x>0?'+':'')+x;
const BOS=[[1,'BO1'],[3,'BO3'],[5,'BO5']];
const SK=['r','k','d','a','hs','dmg','kast','ok','od','tk','td','k2','k3','k4','k5','ca','cw','c1','c2','c3','c4','c5','fa','ef','bt','ud','pl','df','s','he','fl','sm','mo','de','wb','sk','ns','bk','kn','dist','tkl'];

/* ================= data ================= */
const blankD=()=>({app:'h2h-tracker',version:3,updated:0,settings:{types:['5v5','Wingman','Scrim','Tournament'],stats:[{id:'plants',name:'Bomb plants',side:'T'},{id:'defuses',name:'Defuses',side:'CT'},{id:'clutch',name:'Clutches won',side:'both'}]},series:[]});
const blankP=()=>({app:'h2h-players',version:1,updated:0,players:{}});
const cleanSO=o=>{const r={};for(const k of SK)r[k]=Math.max(0,Number(o?.[k])||0);return r};
const I=x=>Number.isInteger(+x)?+x:-1,Nn=x=>Math.max(0,Number(x)||0),Sx=x=>String(x??'').slice(0,40);
function cleanWK(o){const r={};if(o&&typeof o==='object')for(const k in o){const w=String(k).replace(/[^a-z0-9_]/gi,'').slice(0,30);if(w)r[w]={k:Nn(o[k]?.k),hs:Nn(o[k]?.hs)}}return r}
function cleanRD(a,np){
  if(!Array.isArray(a))return null;const ok=i=>{i=I(i);return i>=0&&i<np?i:-1};
  return a.map(x=>({d:Nn(x?.d),eq:[Nn(x?.eq?.[0]),Nn(x?.eq?.[1])],sc:[Nn(x?.sc?.[0]),Nn(x?.sc?.[1])],
    ki:(Array.isArray(x?.ki)?x.ki:[]).filter(Array.isArray).map(k=>[ok(k[0]),ok(k[1]),Sx(k[2]),Nn(k[3])|0,Nn(k[4]),ok(k[5]),Sx(k[6])]),
    ...(Array.isArray(x?.pe)&&x.pe.length===np?{pe:x.pe.map(v=>Math.max(0,Math.min(20000,Nn(v)|0)))}:{}),
    ...(Array.isArray(x?.dm)?{dm:x.dm.filter(Array.isArray).map(z=>[ok(z[0]),ok(z[1]),Math.max(0,Math.min(500,Nn(z[2])|0)),Nn(z[3])])}:{}),
    pl:Array.isArray(x?.pl)?[ok(x.pl[0]),Sx(x.pl[1]),Nn(x.pl[2])]:null,df:Array.isArray(x?.df)?[ok(x.df[0]),Nn(x.df[1])]:null}));
}
function cleanDemo(d){
  if(!d||!Array.isArray(d.players)||!Array.isArray(d.rounds))return null;
  const players=d.players.filter(p=>p&&/^\d{5,20}$/.test(String(p.sid))).map(p=>({sid:String(p.sid),name:String(p.name||''),g:p.g==='b'?'b':'a',all:cleanSO(p.all),T:cleanSO(p.T),CT:cleanSO(p.CT),wk:cleanWK(p.wk)}));
  const out={rounds:d.rounds.filter(Array.isArray).map(x=>{const g=x[0]==='b'?'b':'a',sd=x[2]==='CT'?'CT':'T',ws=g==='a'?sd:(sd==='CT'?'T':'CT');let w=['bomb','defuse','elim','time','other'].includes(x[1])?x[1]:'other';
    /* older imports could not read “bomb exploded” / “time ran out”: a T round won without kills is the bomb, a CT one is the clock */
    if(w==='other')w=ws==='T'?'bomb':'time';return [g,w,sd]}),
    half:Number(d.half)||null,file:String(d.file||''),players};
  if(players.length===d.players.length){const rd=cleanRD(d.rd,players.length);if(rd&&rd.length===out.rounds.length)out.rd=rd}
  normRating(out);computeSwing(out);
  return out;
}
/* Rating is tuned to 5v5. For smaller matches (1v1 to 4v4) each stat is scaled so that this
   match's average player lines up with a typical 5v5 player before it goes into the formula. */
const NK=[['nk','k'],['nd','d'],['na','a'],['nkast','kast'],['ndmg','dmg'],['sw','sw0'],['nsw','nsw0'],['swr','swr0'],['ek','ek0'],['ed','ed0'],['nmk','mk0']];
/* Swing: how much each kill, plant and defuse moved the team's chance to win the round.
   Chance comes from players alive on each side, both teams' equipment and whether the bomb is down. */
function winP(a,b,eqA,eqB,n,planted,aIsT){
  if(b<=0)return 1;if(a<=0)return 0;
  let odds=Math.pow(a/b,3.3);
  if(eqA!=null&&eqB!=null)odds*=Math.exp(Math.max(-4,Math.min(4,(eqA-eqB)/(Math.max(1,n)*3000))));
  if(planted)odds*=aIsT?2.2:1/2.2;
  return odds/(1+odds);
}
function winPE(aE,bE,eqA,eqB,n,planted,aIsT){
  if(bE<=0)return 1;if(aE<=0)return 0;
  let odds=Math.pow(aE/bE,3.3);
  if(eqA!=null&&eqB!=null)odds*=Math.exp(Math.max(-4,Math.min(4,(eqA-eqB)/(Math.max(1,n)*3000))));
  if(planted)odds*=aIsT?2.2:1/2.2;
  return odds/(1+odds);
}
/* one round, event by event: hits, kills, plant, defuse. A player is worth 0.5 for being alive and up to 0.5 more for health,
   so damage moves the win chance too. cr = who gets how much swing from each event */
function rdEvents(d,r){
  const P=d.players,x=d.rd[r],na=P.filter(p=>p.g==='a').length,nb=P.filter(p=>p.g==='b').length,n=Math.max(na,nb);
  const sideA=d.rounds[r]?.[2]||'T',aIsT=sideA==='T',hp=P.map(()=>100),alive=P.map(()=>true);
  const eff=g=>{let t=0;P.forEach((p,i)=>{if(p.g===g&&alive[i])t+=0.5+0.5*Math.max(0,hp[i])/100});return t};
  const cnt=g=>P.reduce((t,p,i)=>t+(p.g===g&&alive[i]?1:0),0);
  /* buy: the average gear of the players still alive (killing the AWPer hurts more than killing the eco player) */
  const eqOf=g=>{const ng=g==='a'?na:nb,tot=x.eq[g==='a'?0:1];if(!x.pe)return tot/Math.max(1,ng)*n;let t=0,c=0;P.forEach((p,i)=>{if(p.g===g&&alive[i]){t+=x.pe[i];c++}});return c?t/c*n:0};
  let planted=false;const wp=()=>winPE(eff('a'),eff('b'),eqOf('a'),eqOf('b'),n,planted,aIsT);
  let pA=wp();const out=[{t:0,pA,a:na,b:nb,kind:'start',cr:[]}];
  const ev=[...(x.pl?[{t:x.pl[2],o:0,pl:x.pl}]:[]),...(x.dm||[]).map(z=>({t:z[3],o:1,dm:z})),...x.ki.map(k=>({t:k[4],o:2,k})),...(x.df?[{t:x.df[1],o:3,df:x.df}]:[])].sort((u,v)=>u.t-v.t||u.o-v.o);
  for(const e of ev){
    const cr=[];
    if(e.dm){const [ai,vi,dmg]=e.dm,v=P[vi];if(!v||!alive[vi]||!(dmg>0))continue;hp[vi]-=dmg;
      const nP=wp(),dA=nP-pA;pA=nP;const dv=v.g==='a'?dA:-dA;cr.push([vi,dv]);const A=P[ai];if(A&&A.g!==v.g)cr.push([ai,-dv]);
      out.push({t:e.t,pA,a:cnt('a'),b:cnt('b'),kind:'dmg',dm:e.dm,cr})}
    else if(e.k){const [ki,vi,w,fl,,ai]=e.k,v=P[vi];if(!v||!alive[vi])continue;alive[vi]=false;
      const nP=wp(),dA=nP-pA;pA=nP;const dv=v.g==='a'?dA:-dA;cr.push([vi,dv]);
      const K=P[ki];if(K&&K.g!==v.g&&!(fl&256)){const as=P[ai];if(as&&as.g===K.g){cr.push([ki,-dv*0.75]);cr.push([ai,-dv*0.25])}else cr.push([ki,-dv])}
      out.push({t:e.t,pA,a:cnt('a'),b:cnt('b'),kind:'kill',k:e.k,cr})}
    else if(e.pl){planted=true;const nP=wp(),dA=nP-pA;pA=nP;const p=P[e.pl[0]];if(p)cr.push([e.pl[0],p.g==='a'?dA:-dA]);out.push({t:e.t,pA,a:cnt('a'),b:cnt('b'),kind:'plant',pl:e.pl,cr})}
    else if(e.df){const p=P[e.df[0]];if(p){const nP=p.g==='a'?1:0,dA=nP-pA;pA=nP;cr.push([e.df[0],p.g==='a'?dA:-dA]);out.push({t:e.t,pA,a:cnt('a'),b:cnt('b'),kind:'defuse',df:e.df,cr})}}
  }
  const w=d.rounds[r][0],last=out[out.length-1];
  out.push({t:Math.max(x.d||0,last.t+1),pA:w==='a'?1:0,a:last.a,b:last.b,kind:'end',why:d.rounds[r][1],cr:[]});
  return out;
}
function computeSwing(m){
  const P=m.players;for(const p of P)for(const o of [p.all,p.T,p.CT]){o.sw=0;o.nsw=0;o.swr=0;o.ek=0;o.ed=0}
  if(!m.rd)return;
  const na=P.filter(p=>p.g==='a').length,nb=P.filter(p=>p.g==='b').length,n=Math.max(na,nb);
  const RS=[];Object.defineProperty(m,'_rsw',{value:RS,writable:true,configurable:true,enumerable:false});
  m.rd.forEach((x,r)=>{
    const sideA=m.rounds[r]?.[2]||'T',sideOf=p=>p.g==='a'?sideA:opp(sideA);
    const rs=RS[r]=new Array(P.length).fill(0);
    const add=(i,v)=>{const p=P[i];if(!p)return;p.all.sw+=v;p[sideOf(p)].sw+=v;rs[i]+=v};
    const addE=(i,key,val)=>{const p=P[i];if(!p)return;p.all[key]+=val;p[sideOf(p)][key]+=val};
    for(const p of P){p.all.swr++;p[sideOf(p)].swr++}
    for(const e of rdEvents(m,r)){
      for(const [i,v] of e.cr)add(i,v);
      if(e.kind==='kill'){const [ki,vi,,fl]=e.k,v=P[vi],kk=P[ki];
        /* eco-adjusted: weight by equipment per player of the two teams this round */
        const per=g=>(g==='a'?x.eq[0]/Math.max(1,na):x.eq[1]/Math.max(1,nb));
        let ef=1;if(kk&&kk.g!==v.g&&per(kk.g)>0&&per(v.g)>0)ef=Math.min(2,Math.max(0.3,Math.sqrt(per(v.g)/per(kk.g))));
        addE(vi,'ed',ef);if(kk&&kk.g!==v.g&&!(fl&256))addE(ki,'ek',ef)}
    }
  });
  for(const p of P)for(const o of [p.all,p.T,p.CT])o.nsw=o.sw*(n/5);
}
const BASE={k:0.68,d:0.68,a:0.13,kast:0.70,dmg:75};
function normRating(m){
  const P=m.players,NR=m.rounds.length||1,sum=k=>P.reduce((t,p)=>t+(p.all[k]||0),0),R=sum('r');
  const ts=Math.max(1,Math.round(R/NR/2));m.ts=ts;
  const f={k:1,d:1,a:1,kast:1,dmg:1};
  if(ts<5&&R)for(const k in f){const avg=sum(k)/R;if(avg>0)f[k]=Math.min(3,Math.max(0.4,BASE[k]/avg))}
  for(const p of P)for(const o of [p.all,p.T,p.CT])for(const [nk,k] of NK)if(f[k]!=null)o[nk]=(o[k]||0)*f[k];
  /* multi-kill score like HLTV: 1 kill = 1, 2 = 4, 3 = 9, 4 = 16, 5 = 25 per round */
  const mk=o=>Math.max(0,o.k-2*o.k2-3*o.k3-4*o.k4-5*o.k5)+4*o.k2+9*o.k3+16*o.k4+25*o.k5;
  let fm=1;if(ts<5&&R){const avg=P.reduce((t,p)=>t+mk(p.all),0)/R;if(avg>0)fm=Math.min(3,Math.max(0.4,1.277/avg))}
  for(const p of P)for(const o of [p.all,p.T,p.CT])o.nmk=mk(o)*fm;
}
function cleanMap(r){
  const s={a:{T:{},CT:{}},b:{T:{},CT:{}}};
  for(const w of ['a','b'])for(const sd of ['T','CT']){const src=r.stats?.[w]?.[sd]||{};for(const k in src){const v=nv(src[k]);if(v!=='')s[w][sd][String(k)]=v}}
  const mrv=parseInt(r.mr,10);const m={map:String(r.map||'').trim(),mr:mrv>0&&mrv<=30?mrv:0,len:Math.max(0,parseInt(r.len,10)||0),st:r.st==='CT'?'CT':'T',a1:n(r.a1),b1:n(r.b1),a2:n(r.a2),b2:n(r.b2),ao:n(r.ao),bo:n(r.bo),p1:['a','b'].includes(r.p1)?r.p1:'',p2:['a','b'].includes(r.p2)?r.p2:'',stats:s};if(r.ff==='a'||r.ff==='b')m.ff=r.ff;
  {const u=safeUrl(String(r.link||'').trim());if(u)m.link=u}
  if(/^\d\d:\d\d$/.test(r.t||''))m.t=r.t;
  if(Array.isArray(r.ex)){const e=[...new Set(r.ex.map(x=>String(x||'').trim()).filter(Boolean))].slice(0,20);if(e.length)m.ex=e}
  const d=cleanDemo(r.demo);if(d)m.demo=d;return m;
}
const cleanSeries=r=>({id:String(r.id||uid()),cid:String(r.cid||'').slice(0,40),event:['tournament','friendly'].includes(r.event)?r.event:'',time:/^\d\d:\d\d$/.test(r.time||'')?r.time:'',date:/^\d{4}-\d\d-\d\d$/.test(r.date)?r.date:today(),type:String(r.type||''),bo:[1,3,5].includes(+r.bo)?+r.bo:1,A:String(r.A||'').trim(),B:String(r.B||'').trim(),An:!!r.An,Bn:!!r.Bn,link:String(r.link||''),notes:String(r.notes||''),maps:(Array.isArray(r.maps)?r.maps:[]).map(cleanMap).filter(m=>m.map||m.ff)});
/* ---- team names come from the players: "Henry & Lars & Tobias".
   Only the players on the first map count; substitutes on later maps are left out.
   A lineup that played before keeps its old order; if 2+ of them were a team before,
   that team's name comes first and the new players are added with " & ". Names set by hand (An/Bn) stay on that one match. ---- */
function autoTeamsPrep(){
  const dn=new Map();for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])if(!dn.has(p.sid))dn.set(p.sid,p.name);
  const nm=sid=>pName(sid,dn.get(sid)||sid);
  return {nm,prev:new Map()};
}
function autoOrder(R,ctx){
  const key=[...R].sort().join('|');
  if(ctx.prev.has(key))return ctx.prev.get(key).order;
  let best=null;
  for(const t of ctx.prev.values()){if(t.set.size<2||t.set.size>=R.length)continue;if(![...t.set].every(x=>R.includes(x)))continue;
    if(!best||t.set.size>best.set.size||(t.set.size===best.set.size&&t.n>best.n))best=t}
  const az=a=>a.slice().sort((x,y)=>ctx.nm(x).localeCompare(ctx.nm(y),'en',{sensitivity:'base'}));
  const order=best?[...best.order,...az(R.filter(x=>!best.set.has(x)))]:az(R);
  return order;
}
let AUTOSEQ=0;
function autoTeams(){
  const ctx=autoTeamsPrep(),ti=D.settings.timg||(D.settings.timg={});
  const L=[...D.series].sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.time||'').localeCompare(b.time||''));
  for(const s of L){
    for(const [g,k,f] of [['a','A','An'],['b','B','Bn']]){
      const R=serStarters(s,g);if(!R.length)continue;
      const order=autoOrder(R,ctx),key=[...R].sort().join('|');
      ctx.prev.set(key,{set:new Set(R),order,n:++AUTOSEQ});
      if(s[f])continue;
      const name=(order.length===1?'Team ':'')+order.map(ctx.nm).join(' & ');
      if(name&&name!==s[k]){const ok=String(s[k]||'').trim().toLowerCase(),nk=name.toLowerCase();if(ti[ok]&&!ti[nk])ti[nk]=ti[ok];s[k]=name}
    }
  }
  AUTOCTX=ctx;
}
let AUTOCTX=null;
window.lsAT=(series,pl)=>{const s0=D.series,p0=PL.players;D.series=series;PL.players={...p0,...pl};autoTeams();const r=D.series.map(x=>x.A+'  vs  '+x.B);D.series=s0;PL.players=p0;autoTeams();return r};
/* name a lineup the same way (used while importing, before it is saved) */
const autoNameFor=sids=>{const c=AUTOCTX||autoTeamsPrep();return sids.length?(sids.length===1?'Team ':'')+autoOrder(sids,c).map(c.nm).join(' & '):''};

/* ---- real names and @mentions ---- */
const realOf=sid=>String(PL.players[sid]?.real||'').trim();
/* Mathias "Mafred24" Fredy */
function fullName(sid,fb){const nick=pName(sid,fb),r=realOf(sid);if(!r)return nick;const w=r.split(/\s+/);if(w[0].toLowerCase()===nick.toLowerCase())return r;if(w.length===1)return `${w[0]} "${nick}"`;return `${w[0]} "${nick}" ${w.slice(1).join(' ')}`}
/* same, as HTML: only the in-game name is bold */
function fullNameH(sid,fb){const nick=pName(sid,fb),r=realOf(sid),B=`<b class="ign">${esc(nick)}</b>`;if(!r)return B;const w=r.split(/\s+/);if(w[0].toLowerCase()===nick.toLowerCase())return `${B}${w.length>1?' '+esc(w.slice(1).join(' ')):''}`;return `${esc(w[0])} <b class="ign">"${esc(nick)}"</b>${w.length>1?' '+esc(w.slice(1).join(' ')):''}`}
let MENTIX=null,MENTAT=0;
function mentionIndex(){
  if(MENTIX&&MENTAT===D.series.length+':'+Object.keys(PL.players).length)return MENTIX;
  const M=new Map(),add=(k,sid)=>{k=String(k||'').trim().toLowerCase();if(k&&!M.has(k))M.set(k,sid)};
  const seen=new Map();for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])seen.set(p.sid,p.name);
  for(const [sid,nm] of seen){add(pName(sid,nm),sid);add(pName(sid,nm).replace(/\s+/g,''),sid);const r=realOf(sid);if(r){add(r,sid);add(r.split(/\s+/)[0],sid);add(r.replace(/\s+/g,''),sid)}}
  for(const [sid,nm] of seen)add(nm,sid);
  MENTIX=M;MENTAT=D.series.length+':'+Object.keys(PL.players).length;return M;
}
/* the little player card shown when hovering a mention */
function playerCard(sid,fb){
  const from=ymd(new Date(Date.now()-864e5*91)),pick=(L,all)=>L.map(s=>({...s,maps:s.maps.filter(m=>m.demo&&(all||szOK(m,s,{sizes:null}))&&m.demo.players.some(p=>p.sid===sid))})).filter(s=>s.maps.length);
  /* team games first; 1v1s only if that is all they have played */
  const recent=D.series.filter(s=>(s.date||'')>=from);let L=pick(recent),per='Past 3 months';
  if(!L.length){L=pick(D.series);per='All time'}if(!L.length){L=pick(recent,1);per='Past 3 months'}if(!L.length){L=pick(D.series,1);per='All time'}
  const x=pAgg(L,'all').find(z=>z.sid===sid),o=x?.o,r=o?rating(o):null;
  const last=L.length?[...L].sort(byDate).pop():null,team=last?(last.maps.some(m=>m.demo.players.some(p=>p.sid===sid&&p.g==='a'))?last.A:last.B):'';
  const bd=PL.players[sid]?.born,age=bd?(()=>{const b=new Date(bd+'T12:00'),n=new Date();let a=n.getFullYear()-b.getFullYear();if(n.getMonth()<b.getMonth()||(n.getMonth()===b.getMonth()&&n.getDate()<b.getDate()))a--;return a>0&&a<100?a:null})():null;
  const row=(k,v)=>`<div class="pcd-r"><span>${k}</span><b>${v}</b></div>`;
  return `<div class="pcd"><div class="pcd-h"><span class="pcd-n">${fullNameH(sid,fb)}</span><span>${per}</span></div><div class="pcd-b"><div class="pcd-p">${av(sid,128,fb)}</div><div class="pcd-s">${row('Age:',age??'–')}${team?row('Team:',esc(team)):''}${row('Rating:',r!=null?r.toFixed(2):'–')}${row('Maps played:',x?x.maps:0)}${row('KPR:',o&&o.r?(o.k/o.r).toFixed(2):'–')}${row('DPR:',o&&o.r?(o.d/o.r).toFixed(2):'–')}</div></div></div>`;
}
/* text someone typed: links become links, @Name becomes a player link with a hover card */
function richText(t,seen){seen=seen||new Set();
  const IX=mentionIndex();
  return esc(t).replace(/https?:\/\/[^\s<]+/g,u=>{const v=safeUrl(u.replace(/&amp;/g,'&'));return v?`<a href="${esc(v)}" target="_blank" rel="noopener">${u}</a>`:u})
    .replace(/(^|[\s(>])@([\p{L}\p{N}_.\-]{2,32})/gu,(all,pre,name)=>{let nm=name.replace(/[.\-]+$/,''),tail=name.slice(nm.length);const sid=IX.get(nm.toLowerCase());if(!sid)return all;
      return pre+menA(sid,nm,seen)+tail});
}
function menA(sid,nm,seen){return `<a class="pmen" href="#player/${esc(sid)}" data-tipa data-tip="${esc(fullName(sid,nm))}" data-tiph="${esc(playerCard(sid,nm))}">${seen.has(sid)?`<b class="ign">${esc(pName(sid,nm))}</b>`:(seen.add(sid),fullNameH(sid,nm))}</a>`}

/* team pictures live in settings.timg, keyed by lower-case team name */
const timg=t=>(D.settings.timg||{})[String(t||'').trim().toLowerCase()]||'';
/* logo letters skip the "Team" in names like "Team Lars" */
const noTeam=t=>String(t||'').trim().replace(/^team\s+(?=\S)/i,'');
const tLogo=(t,cls,txt)=>{const i=timg(t),x=txt??((noTeam(t)[0]||'?').toUpperCase());return i?`<span class="${cls} hasimg" style="--h:${hue(t)}"><img src="${esc(i)}" alt=""></span>`:`<span class="${cls}" style="--h:${hue(t)}">${esc(x)}</span>`};
const initials=t=>noTeam(t).split(/\s+/).map(w=>w[0]).join('').slice(0,3).toUpperCase()||'?';
function normD(o){
  const d=blankD();if(!o||typeof o!=='object')return d;
  if(Array.isArray(o))o={matches:o};
  if(o.settings){
    if(Array.isArray(o.settings.types))d.settings.types=[...new Set(o.settings.types.map(String).filter(Boolean))];
    if(o.settings.timg&&typeof o.settings.timg==='object')d.settings.timg=Object.fromEntries(Object.entries(o.settings.timg).filter(([k,v])=>typeof v==='string'&&v.startsWith('data:image/')).map(([k,v])=>[k.toLowerCase(),v]));
    if(Array.isArray(o.settings.stats))d.settings.stats=o.settings.stats.filter(s=>s&&s.name).map(s=>({id:String(s.id||uid()),name:String(s.name),side:['T','CT','both'].includes(s.side)?s.side:'both'}));
  }
  if(Array.isArray(o.series))d.series=o.series.map(cleanSeries).filter(s=>s.A&&s.B&&s.maps.length);
  if(Array.isArray(o.matches))for(const m of o.matches)if(m&&m.A&&m.B&&!m.sample)d.series.push(cleanSeries({id:m.id,date:m.date,bo:1,A:m.A,B:m.B,link:m.link,notes:m.notes,maps:[m]}));
  d.updated=+o.updated||0;return d;
}
function normP(o){
  const d=blankP();if(!o||typeof o!=='object'||typeof o.players!=='object')return d;
  for(const sid in o.players){if(!/^\d{5,20}$/.test(sid))continue;const p=o.players[sid]||{};
    d.players[sid]={name:String(p.name||''),dn:String(p.dn||''),img:/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(p.img||'')?p.img:'',note:String(p.note||''),seen:String(p.seen||''),real:String(p.real||'').slice(0,60),born:/^\d{4}-\d\d-\d\d$/.test(p.born||'')?p.born:''}}
  d.updated=+o.updated||0;return d;
}
const LSD='h2h-tracker-v3',LSP='h2h-players-v1',UI='h2h-tracker-ui3';
let D=blankD(),PL=blankP();
try{const r=localStorage.getItem(LSD)||localStorage.getItem('h2h-tracker-v2');if(r)D=normD(JSON.parse(r))}catch(e){}
try{const r=localStorage.getItem(LSP);if(r)PL=normP(JSON.parse(r))}catch(e){}
if(PUB){try{const o=window.LS_PUB||JSON.parse(PUBEL.textContent);D=normD(o.D);PL=normP(o.PL);PUBAT=o.at||0}catch(e){D=blankD();PL=blankP()}}
let U={sel:[],swr:'',swrId:'',lbWk:null,mpage:'overview',swp:'',kmx:'all',lbMin:'1',lbSide:'all',opq:'',drot:0,h:{type:'',bo:'',map:''},r:{type:'',bo:'',mr:''},t:{type:'',bo:''},p:{type:'',min:'1',side:'all',det:false,sort:'rating',dir:-1},side:'all',det:false,gf:{event:'',time:'',bo:'',type:'',map:''},gfo:'map',af:{side:'all',own:'',opp:'',rres:'',mres:''},cmp:'',eco:false,lastType:'',pv:{tab:'overview',type:'',time:'',map:'',mr:''}};
try{const u=JSON.parse(localStorage.getItem(UI)||'{}');for(const k in u)if(k in U)U[k]=u[k]}catch(e){}
U.gf={event:'',time:'30',from:'',to:'',bo:'',type:'',map:'',sizes:null,opIn:[],opEx:[],plIn:[],plEx:[],...(U.gf||{})};delete U.gf.size;/* 1v2 is off by default now: take it out of a saved pick once */if(!U.szv2){if(Array.isArray(U.gf.sizes))U.gf.sizes=U.gf.sizes.filter(l=>l!=='1v2');U.szv2=1}/* every visit starts on the last month; a time picked earlier isn't kept */U.gf.time='30';U.gf.from='';U.gf.to='';U.gfCustom=false;delete U.gfv;U.gf.type='';U.af={side:'all',own:'',opp:'',rres:'',mres:'',...(U.af||{})};U.pv=U.pv||{tab:'overview'};if(!['overview','matches','career','weapons','utility','clutches','multikills','opponents'].includes(U.pv.tab))U.pv.tab='overview';
const saveUI=()=>{try{localStorage.setItem(UI,JSON.stringify(U))}catch(e){}};

/* ================= save files ================= */
const FS='showSaveFilePicker' in window;
function idb(){return new Promise((ok,no)=>{const r=indexedDB.open('h2h-tracker',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function kvGet(k){try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null)})}catch(e){return null}}
async function kvSet(k,v){try{const d=await idb();await new Promise(ok=>{const t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=ok;t.onerror=ok})}catch(e){}}
function store(key,ls,name,label,get,set,norm){
  const S={key,name,label,fh:null,st:'none',saved:null,wt:null};
  const types=[{description:label,accept:{'application/json':['.json']}}];
  S.local=()=>{try{localStorage.setItem(ls,JSON.stringify(get()))}catch(e){}};
  S.write=async()=>{try{const w=await S.fh.createWritable();await w.write(JSON.stringify(get(),null,1));await w.close();S.saved=new Date();S.st='ok'}catch(e){S.st=e&&e.name==='NotAllowedError'?'need':'err'}status()};
  S.commit=()=>{get().updated=Date.now();S.local();if(S.fh&&S.st==='ok'){clearTimeout(S.wt);S.wt=setTimeout(S.write,200)}status()};
  S.read=async replace=>{
    const t=await (await S.fh.getFile()).text();let o=null;try{o=t.trim()?JSON.parse(t):null}catch(e){}
    if(t.trim()&&!o){S.st='err';status();toast('That file isn’t '+label.toLowerCase());return false}
    if(o){const d=norm(o);if(replace||d.updated>=get().updated||isEmpty())set(d)}
    S.st='ok';S.local();await S.write();render();return true;
  };
  const isEmpty=()=>key==='fh'?!D.series.length:!Object.keys(PL.players).length;
  S.choose=async()=>{try{S.fh=await showSaveFilePicker({suggestedName:name,types});await kvSet(key,S.fh);S.st='ok';await S.write();toast('Saving to '+S.fh.name);render()}catch(e){if(e&&e.name!=='AbortError')toast('This browser can’t save to a file here')}};
  S.open=async()=>{try{[S.fh]=await showOpenFilePicker({types});await kvSet(key,S.fh);if(await S.read(true))toast('Loaded '+S.fh.name)}catch(e){if(e&&e.name!=='AbortError')toast('Couldn’t open that file')}};
  S.reconnect=async()=>{try{if(await S.fh.requestPermission({mode:'readwrite'})==='granted')await S.read(false)}catch(e){S.st='err'}status();render()};
  S.boot=async()=>{const h=await kvGet(key);if(!h)return;S.fh=h;try{const p=await h.queryPermission({mode:'readwrite'});if(p==='granted')await S.read(false);else S.st='need'}catch(e){S.st='need'}status()};
  return S;
}
const SD=store('fh',LSD,'ladsastats-matches.json','LadsaStats match data',()=>D,x=>{D=x},normD);
const SP=store('ph',LSP,'ladsastats-players.json','LadsaStats players',()=>PL,x=>{PL=x},normP);
const commit=()=>CLOUD?cloudSave():(PUB||SD.commit()),commitP=()=>CLOUD?cloudSave():(PUB||SP.commit());
function status(){
  if($('#sfiles')&&typeof renderSide==='function')try{renderSide()}catch(e){}
  if(CLOUD){cloudStat(SAVEST);return}
  const b=$('#fst'),s=b.querySelector('span');b.className='';
  if(!FS){s.textContent='Saved in this browser';return}
  const need=[SD,SP].filter(x=>x.fh&&x.st==='need'),bad=[SD,SP].filter(x=>x.fh&&x.st==='err'),none=[SD,SP].filter(x=>!x.fh);
  if(need.length){b.className='warn';s.textContent='Click to reconnect save files';return}
  if(bad.length){b.className='warn';s.textContent='Couldn’t write '+bad.map(x=>x.fh.name).join(', ');return}
  if(none.length===2){b.className='warn';s.textContent='Not saved to a file';return}
  if(none.length){b.className='warn';s.textContent=(none[0]===SD?'Matches':'Players')+' not saved to a file';return}
  const t=[SD.saved,SP.saved].filter(Boolean).sort((x,y)=>y-x)[0];
  b.className='ok';s.textContent='Saved'+(t?' '+t.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'');
}
$('#fst').onclick=async()=>{if(CLOUD){if(SAVEST==='err')cloudFlush();return}const need=[SD,SP].filter(x=>x.fh&&x.st==='need');if(need.length){for(const x of need)await x.reconnect();toast('Save files reconnected')}else go('settings')};
if(FS&&!PUB){SD.boot();SP.boot()}
function download(obj,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,1)],{type:'application/json'}));a.download=name;document.body.appendChild(a);a.click();a.remove()}

/* ================= players ================= */
const hue=s=>{let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))%360;return h};
const pName=(sid,fb)=>PL.players[sid]?.name||PL.players[sid]?.dn||fb||sid;
function av(sid,size,fb){
  const p=PL.players[sid],nm=pName(sid,fb),s=size?`--s:${size}px;`:'';
  return p&&p.img?`<span class="av" style="${s}"><img src="${esc(p.img)}" alt=""></span>`:`<span class="av" style="${s}--h:${hue(sid)}">${esc((nm.trim()[0]||'?').toUpperCase())}</span>`;
}
const plink=(sid,fb)=>`<a class="pl" href="#player/${esc(sid)}">${av(sid,22,fb)}<span>${esc(pName(sid,fb))}</span></a>`;
function notePlayers(list,date){
  let add=0;
  for(const p of list){const x=PL.players[p.sid];
    if(!x){PL.players[p.sid]={name:'',dn:p.name,img:'',note:'',seen:date};add++}
    else{if(p.name)x.dn=p.name;if(!x.seen||date>x.seen)x.seen=date}}
  commitP();return add;
}
async function saveImage(sid,f){
    if(!f||!/^image\//.test(f.type)){toast('That isn’t an image');return}
    try{const bmp=await createImageBitmap(f),c=document.createElement('canvas'),S=256;c.width=c.height=S;
      const k=Math.max(S/bmp.width,S/bmp.height),w=bmp.width*k,h=bmp.height*k;
      c.getContext('2d').drawImage(bmp,(S-w)/2,(S-h)/2,w,h);
      let url=c.toDataURL('image/webp',.85);if(!url.startsWith('data:image/webp'))url=c.toDataURL('image/jpeg',.85);
      (PL.players[sid]||(PL.players[sid]={name:'',dn:'',img:'',note:'',seen:''})).img=url;commitP();render();toast('Picture saved')}
    catch(e){toast('Couldn’t read that image')}
}
function pickImage(sid){
  const inp=$('#img-in');
  inp.onchange=()=>{const f=inp.files[0];inp.value='';if(f)saveImage(sid,f)};
  inp.click();
}
/* drag an image onto a player's photo */
document.addEventListener('dragover',e=>{const t=e.target.closest?.('[data-drop-img]');if(t&&[...e.dataTransfer.items].some(i=>i.kind==='file')){e.preventDefault();t.classList.add('dragon')}});
document.addEventListener('dragleave',e=>{const t=e.target.closest?.('[data-drop-img]');if(t&&!t.contains(e.relatedTarget))t.classList.remove('dragon')});
document.addEventListener('drop',e=>{const t=e.target.closest?.('[data-drop-img]');if(!t)return;if(RO()){e.preventDefault();return}e.preventDefault();e.stopPropagation();t.classList.remove('dragon');const f=e.dataTransfer.files[0];if(f)saveImage(t.dataset.dropImg,f)},true);

/* ================= stats ================= */
/* a forfeit map counts as a won map with no rounds */
const mapScore=m=>m.ff?(m.ff==='a'?[1,0]:[0,1]):[m.a1+m.a2+m.ao,m.b1+m.b2+m.bo];
const ffLab=m=>m.ff?'Forfeit':'';
function seriesScore(s){let x=0,y=0;for(const m of s.maps){const [p,q]=mapScore(m);if(p>q)x++;else if(q>p)y++}return [x,y]}
function mapLine(m,who){
  const s1=who==='a'?m.st:opp(m.st),s2=opp(s1),o={T:{w:0,p:0,pw:0,pp:0},CT:{w:0,p:0,pw:0,pp:0}};
  o[s1].w+=who==='a'?m.a1:m.b1;o[s1].p+=m.a1+m.b1;o[s2].w+=who==='a'?m.a2:m.b2;o[s2].p+=m.a2+m.b2;
  if(m.p1){o[s1].pp++;if(m.p1===who)o[s1].pw++}
  if(m.p2){o[s2].pp++;if(m.p2===who)o[s2].pw++}
  return o;
}
function agg(list,name,mapF){
  const r={s:{n:0,w:0,l:0,d:0},m:{n:0,w:0,l:0,d:0},rd:0,T:{w:0,p:0,pw:0,pp:0},CT:{w:0,p:0,pw:0,pp:0},cs:{T:{},CT:{}},last:''};
  for(const s of list){
    const who=same(s.A,name)?'a':same(s.B,name)?'b':null;if(!who)continue;
    const maps=mapF?s.maps.filter(m=>m.map===mapF):s.maps;if(!maps.length)continue;
    if(!mapF){const [x,y]=seriesScore(s),me=who==='a'?x:y,th=who==='a'?y:x;r.s.n++;me>th?r.s.w++:me<th?r.s.l++:r.s.d++}
    if(s.date>r.last)r.last=s.date;
    for(const m of maps){
      if(m.ff)continue;const [x,y]=mapScore(m),me=who==='a'?x:y,th=who==='a'?y:x;
      r.m.n++;me>th?r.m.w++:me<th?r.m.l++:r.m.d++;r.rd+=me-th;
      const o=mapLine(m,who);
      for(const sd of ['T','CT']){for(const k of ['w','p','pw','pp'])r[sd][k]+=o[sd][k];
        const cs=m.stats[who][sd];for(const id in cs){const c=r.cs[sd][id]||(r.cs[sd][id]={sum:0,n:0});c.sum+=cs[id];c.n++}}
    }
  }
  return r;
}
const sumO=(a,b)=>{for(const k of SK)a[k]+=b[k]||0;for(const [nk,k] of NK)a[nk]+=b[nk]??b[k]??0;return a};
const zero=()=>{const o=cleanSO({});for(const [nk] of NK)o[nk]=0;return o};
const swingPct=o=>o&&o.swr?(o.nsw??o.sw)/o.swr*100:null;
const ecoOK=o=>o&&o.swr&&o.swr>=o.r;
const ecoK=o=>ecoOK(o)?o.ek:o.k,ecoD=o=>ecoOK(o)?o.ed:o.d;
/* Rating, built like HLTV Rating 3.0: six parts, each compared with an average player (1.00),
   then averaged with weights. No part can go below 0, so the rating can't go negative. */
function ratingParts(o,eco){
  if(!o||!o.r)return null;
  const R=o.r,v=(nk,k)=>(o[nk]??o[k]);
  let kills=v('nk','k'),deaths=v('nd','d');
  if(eco&&ecoOK(o)){kills=o.ek*(o.k?v('nk','k')/o.k:1);deaths=o.ed*(o.d?v('nd','d')/o.d:1)}
  const mk=o.nmk??(Math.max(0,o.k-2*o.k2-3*o.k3-4*o.k4-5*o.k5)+4*o.k2+9*o.k3+16*o.k4+25*o.k5);
  const parts={kill:[kills/R/0.68,0.20],surv:[Math.max(0,1-Math.min(1,deaths/R))/0.32,0.15],kast:[v('nkast','kast')/R/0.70,0.15],multi:[mk/R/1.277,0.10],dmg:[v('ndmg','dmg')/R/75,0.15]};
  if(o.swr){const avg=(o.nsw??o.sw)/o.swr,part=Math.min(1.5,Math.max(0.6,1+avg/0.04*0.35)),k=o.swr/(o.swr+16);parts.swing=[1+(part-1)*k,0.15*Math.min(1,o.swr/R)]}
  return parts;
}
function rating(o,eco){
  const p=ratingParts(o,eco);if(!p)return null;
  return rUp(ratingRaw(p));
}
const rUp=v=>v==null||!isFinite(v)?v:Math.ceil(v*100-1e-9)/100;
function ratingRaw(p){
  let t=0,w=0;for(const k in p){t+=Math.max(0,p[k][0])*p[k][1];w+=p[k][1]}
  return t/w;
}
const impact=o=>o.r?2.13*(o.nk??o.k)/o.r+0.42*(o.na??o.a)/o.r-0.41:0;
/* a player-map an admin left out of ratings and stats */
function isEx(m,sid){return !!(m&&m.ex&&m.ex.includes(sid))}
function pAgg(list,side,keep){
  const M=new Map();
  for(const s of list)for(const m of s.maps){if(!m.demo)continue;
    for(const p of m.demo.players){
      if(isEx(m,p.sid))continue;if(keep&&!keep(s,m,p))continue;const o=p[side==='all'?'all':side];if(!o||!o.r)continue;
      const x=M.get(p.sid)||{sid:p.sid,name:p.name,maps:0,o:zero(),team:{},last:'',lastName:p.name};
      x.maps++;sumO(x.o,o);const tm=p.g==='a'?s.A:s.B;x.team[tm]=(x.team[tm]||0)+1;
      if(s.date>=x.last){x.last=s.date;x.lastName=p.name}
      M.set(p.sid,x);
    }}
  for(const x of M.values())x.tm=Object.entries(x.team).sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
  return [...M.values()];
}
function teams(){const t=[];for(const s of D.series)for(const x of [s.A,s.B])if(!t.some(y=>same(y,x)))t.push(x);return t.sort((a,b)=>a.localeCompare(b))}
const byDate=(a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||'')||String(b.id).localeCompare(String(a.id));
const typesAll=()=>[...new Set([...D.settings.types,...D.series.map(s=>s.type).filter(Boolean)])];
const mapsAll=()=>[...new Set(D.series.flatMap(s=>s.maps.map(m=>m.map)))].sort();
const tname=t=>t||'No type';
const evOf=s=>s.event||(s.type==='Tournament'?'tournament':'friendly');
const EVN={tournament:'Tournament',friendly:'Friendly'};
function sOK(s,f){f=f||U.gf;if(f.event&&evOf(s)!==f.event)return false;if(Array.isArray(f.bo)?f.bo.length&&!f.bo.includes(String(s.bo)):f.bo&&s.bo!=f.bo)return false;if(f.type&&s.type!==f.type)return false;
  if(f.time&&f.time!=='all'){const d=new Date();d.setDate(d.getDate()-(+f.time));if(s.date<ymd(d))return false}
  if(f.from&&s.date<f.from)return false;if(f.to&&s.date>f.to)return false;return true}
const inL=(l,t)=>(l||[]).some(x=>same(x,t));
/* opponents filter. With a team given, checks that team's opponent; without, checks both teams of the match */
function oppOK(s,team){const f=U.gf,inc=f.opIn||[],exc=f.opEx||[];if(!inc.length&&!exc.length)return true;
  if(team){const o=same(s.A,team)?s.B:same(s.B,team)?s.A:null;if(o==null)return true;return (!inc.length||inL(inc,o))&&!inL(exc,o)}
  return (!inc.length||inL(inc,s.A)||inL(inc,s.B))&&!inL(exc,s.A)&&!inL(exc,s.B)}
/* keep fn for player stats: the player's opponent must pass */
const pOpp=(s,m,p)=>oppOK(s,p.g==='a'?s.A:s.B);
/* series that pass the sidebar filters; with a map filter only that map is kept */
function gl(noOpp){const f=U.gf;return D.series.filter(s=>sOK(s,f)&&(noOpp||oppOK(s))).map(s=>{const ms=s.maps.filter(m=>(Array.isArray(f.map)?!f.map.length||f.map.includes(m.map):!f.map||m.map===f.map)&&szOK(m,s,f)&&plOK(m,f));return ms.length===s.maps.length?s:{...s,maps:ms}}).filter(s=>s.maps.length)}
/* players filter: only maps with (any of) these players, and none of the left-out ones */
function plOK(m,f){const inc=f.plIn||[],exc=f.plEx||[];if(!inc.length&&!exc.length)return true;const ps=(m.demo?.players||[]).map(p=>p.sid);if(!ps.length)return !inc.length;return (!inc.length||inc.some(x=>ps.includes(x)))&&!exc.some(x=>ps.includes(x))}
const gfOn=()=>Object.entries(U.gf).some(([k,v])=>k==='time'?!!v&&v!=='30':Array.isArray(v)?v.length:Boolean(v));
const filt=(l,f)=>l.filter(s=>(!f.type||s.type===f.type)&&(!f.bo||s.bo==f.bo)&&(!f.map||s.maps.some(m=>m.map===f.map))&&(!f.mr||s.maps.some(m=>m.mr==f.mr)));
const MRS=()=>[...new Set(D.series.flatMap(s=>s.maps.map(m=>m.mr)).filter(Boolean))].sort((a,b)=>a-b).map(v=>[v,'MR'+v]);
const fillSel=(el,label,opts,val)=>{el.innerHTML=(label!=null?`<option value="">${label}</option>`:'')+opts.map(([v,t])=>`<option value="${esc(v)}"${String(v)===String(val)?' selected':''}>${esc(t)}</option>`).join('')};
function pcell(w,p,side){const v=PC(w,p);return v==null?'<td class="n mu">—</td>':`<td class="n"><span class="pb" style="--v:${v}%;--c:var(--${side==='T'?'t':side==='CT'?'ct':'mu'})">${v}%</span> <small>${w}/${p}</small></td>`}
const wl=(w,l,d)=>`<span class="W">${w}</span>–<span class="L">${l}</span>${d?` <small>${d}D</small>`:''}`;
const rcell=o=>{const r=rating(o);return r==null?'<td class="n mu">—</td>':`<td class="n"><span class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r.toFixed(2)}</span></td>`};
const f1=x=>x.toFixed(1);

/* scoreboard columns */
const COLS=[
  ['Kills','k',o=>o.k,o=>o.k],
  ['Deaths','d',o=>o.d,o=>o.d],
  ['+/−','pm',o=>o.k-o.d,o=>{const v=o.k-o.d;return `<span class="${v>0?'W':v<0?'L':'mu'}">${rdS(v)}</span>`}],
  ['Swing','swg',o=>swingPct(o)??-99,o=>{const v=swingPct(o);return v==null?'—':`<span class="${v>0.5?'W':v<-0.5?'L':''}">${(v>0?'+':'')+v.toFixed(2)}%</span>`}],
  ['ADR','adr',o=>o.dmg/o.r,o=>f1(o.dmg/o.r)],
  ['KAST','kast',o=>o.kast/o.r,o=>Math.round(o.kast/o.r*100)+'%'],
];
const DCOLS=[
  ['A','a',o=>o.a,o=>o.a],
  ['HS%','hs',o=>o.k?o.hs/o.k:0,o=>o.k?Math.round(o.hs/o.k*100)+'%':'—'],
  ['Opening K–D','op',o=>o.ok-o.od,o=>`${o.ok}–${o.od}`],
  ['Multi-kills','mk',o=>o.k2+o.k3*2+o.k4*3+o.k5*4,o=>o.k2+o.k3+o.k4+o.k5?`<span title="2k / 3k / 4k / 5k">${o.k2}/${o.k3}/${o.k4}/${o.k5}</span>`:'—'],
  ['Clutches','cl',o=>o.cw,o=>o.ca?`<span title="1v1: ${o.c1}, 1v2: ${o.c2}, 1v3: ${o.c3}, 1v4: ${o.c4}, 1v5: ${o.c5}">${o.cw}/${o.ca}</span>`:'—'],
  ['Trades','tr',o=>o.tk,o=>`<span title="Trade kills / deaths traded">${o.tk}/${o.td}</span>`],
  ['Flash ast.','fa',o=>o.fa,o=>o.fa],
  ['Flashed','ef',o=>o.ef,o=>o.ef],
  ['Util dmg','ud',o=>o.ud/o.r,o=>`${o.ud} <small>${f1(o.ud/o.r)}/r</small>`],
  ['Nades','nd',o=>o.he+o.fl+o.sm+o.mo+o.de,o=>{const t=o.he+o.fl+o.sm+o.mo+o.de;return t?`<span title="HE: ${o.he}, flash: ${o.fl}, smoke: ${o.sm}, molotov: ${o.mo}, decoy: ${o.de}">${t}</span>`:'—'}],
  ['Impact','im',o=>impact(o),o=>impact(o).toFixed(2)],
];
function scoreboard(rows,det,title,sortable){
  const cols=det?[...COLS,...DCOLS]:COLS;
  const sorted=rows.slice().sort((x,y)=>(rating(y.o)??-9)-(rating(x.o)??-9));
  return `<div class="scroll"><table class="sb"><thead><tr><th>${title}</th>${rows[0]&&rows[0].maps!=null&&sortable?'<th class="n">Maps</th>':''}${cols.map(c=>`<th class="n">${c[0]}</th>`).join('')}<th class="n">Rating</th></tr></thead><tbody>${
    sorted.map(x=>`<tr><td>${plink(x.sid,x.lastName||x.name)}</td>${x.maps!=null&&sortable?`<td class="n">${x.maps}</td>`:''}${cols.map(c=>`<td class="n">${x.o.r?c[3](x.o):'—'}</td>`).join('')}${rcell(x.o)}</tr>`).join('')||`<tr><td colspan="${cols.length+2}" class="mu">No rounds on this side.</td></tr>`}</tbody></table></div>`;
}

/* ================= round history icons ================= */
const ICO={
  elim:'<svg viewBox="0 0 16 16"><path fill="currentColor" fill-rule="evenodd" d="M8 1.3C4.3 1.3 1.8 3.8 1.8 7c0 1.9.9 3.4 2.3 4.2v1.9c0 .6.4 1 1 1h.9v-1.7h1.2v1.7h1.6v-1.7H10v1.7h.9c.6 0 1-.4 1-1v-1.9c1.4-.8 2.3-2.3 2.3-4.2 0-3.2-2.5-5.7-6.2-5.7zM3.9 7.5a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0zM8.7 7.5a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0zM8 9.4l-1 1.6h2z"/></svg>',
  bomb:'<svg viewBox="0 0 16 16"><path fill="currentColor" fill-rule="evenodd" d="M8.00 0.60 L9.38 4.67 L13.23 2.77 L11.33 6.62 L15.40 8.00 L11.33 9.38 L13.23 13.23 L9.38 11.33 L8.00 15.40 L6.62 11.33 L2.77 13.23 L4.67 9.38 L0.60 8.00 L4.67 6.62 L2.77 2.77 L6.62 4.67Z M6 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z"/></svg>',
  defuse:'<svg viewBox="0 0 16 16"><path fill="currentColor" fill-rule="evenodd" d="M8 .4C5.9 2.2 5.3 4.8 5.8 7.4h4.4C10.7 4.8 10.1 2.2 8 .4zM7.55 2.4h.9v5h-.9z M8 5.9a2.4 2.4 0 1 0 .001 0zM8 7.5a.8.8 0 1 1-.001 0z M5.9 9.3C4.5 10.8 3.3 12.6 2.5 14.5c-.4 1 .7 1.7 1.5.9 1.5-1.6 2.9-3.5 3.9-5.3z M10.1 9.3c1.4 1.5 2.6 3.3 3.4 5.2.4 1-.7 1.7-1.5.9-1.5-1.6-2.9-3.5-3.9-5.3z"/></svg>',
  time:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="8" cy="9.2" r="5.3"/><path d="M8 9.2V6.4M6.3 1.6h3.4M8 1.6v2.3M12.4 4.4l1 -1"/></svg>',
  other:'<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.6" fill="currentColor"/></svg>'
};
const WHY={elim:'Elimination',bomb:'Bomb exploded',defuse:'Bomb defused',time:'Time ran out',other:'Other'};
const WN={ak47:'AK-47',m4a1_silencer:'M4A1-S',m4a1:'M4A4',awp:'AWP',ssg08:'SSG 08',g3sg1:'G3SG1',scar20:'SCAR-20',aug:'AUG',sg556:'SG 553',famas:'FAMAS',galilar:'Galil AR',
  usp_silencer:'USP-S',hkp2000:'P2000',glock:'Glock-18',p250:'P250',deagle:'Desert Eagle',revolver:'R8 Revolver',fiveseven:'Five-SeveN',tec9:'Tec-9',cz75a:'CZ75-Auto',elite:'Dual Berettas',
  mac10:'MAC-10',mp9:'MP9',mp7:'MP7',mp5sd:'MP5-SD',ump45:'UMP-45',p90:'P90',bizon:'PP-Bizon',nova:'Nova',xm1014:'XM1014',mag7:'MAG-7',sawedoff:'Sawed-Off',m249:'M249',negev:'Negev',
  hegrenade:'HE grenade',inferno:'Molotov',molotov:'Molotov',incgrenade:'Incendiary',flashbang:'Flashbang',smokegrenade:'Smoke',decoy:'Decoy',knife:'Knife',taser:'Zeus x27',world:'World',planted_c4:'Bomb'};
const wn=w=>WN[w]||String(w||'').replace(/_/g,' ');
const MRl=m=>m&&m.mr?'MR'+m.mr:'';
const mmss=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
const PLACE=x=>String(x||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/Bombsite /,'').replace(/^([AB])$/,'$1 site');
function buyType(eq,n,pistol){if(pistol)return 'Pistol';const v=eq/Math.max(1,n);return v<1000?'Eco':v<2000?'Semi-eco':v<3900?'Semi-buy':'Full buy'}
function roundsBox(s,m,ecoOnly){
  const d=m.demo,P=d.players,R=d.rd;if(!R)return ecoOnly?'':'<div class="box"><h2>Rounds</h2><p>This map was imported from an older match file without round details. If you still have the demo, delete this match and import the demo again to get the round-by-round view.</p></div>';
  const half=d.half||R.length,isP=i=>i===0||i===half,na=P.filter(p=>p.g==='a').length||5,nb=P.filter(p=>p.g==='b').length||5;
  const sideOf=(i,g)=>{const a=d.rounds[i][2];return g==='a'?a:opp(a)};
  const who=(ix,i)=>{const p=P[ix];if(!p)return '<span class="mu">World</span>';return `<a class="pl ${sideOf(i,p.g)}" href="#player/${esc(p.sid)}" style="color:var(--${sideOf(i,p.g)==='T'?'t':'ct'})">${esc(pName(p.sid,p.name))}</a>`};
  const FL=[[128,'first kill'],[1,'HS'],[2,'wallbang'],[4,'through smoke'],[8,'no-scope'],[16,'while blind'],[32,'flash assist'],[64,'trade'],[256,'team kill']];
  const eco={a:{},b:{}};
  const rows=R.map((x,i)=>{
    const [w,why]=d.rounds[i],ba=buyType(x.eq[0],na,isP(i)),bb=buyType(x.eq[1],nb,isP(i));
    for(const [g,b] of [['a',ba],['b',bb]]){const e=eco[g][b]||(eco[g][b]={p:0,w:0});e.p++;if(w===g)e.w++}
    const ws=sideOf(i,w),kA=x.ki.filter(k=>P[k[0]]?.g==='a'&&!(k[3]&256)).length,kB=x.ki.filter(k=>P[k[0]]?.g==='b'&&!(k[3]&256)).length;
    const feed=x.ki.map(k=>`<div class="kl"><span class="mu">${mmss(k[4])}</span> ${who(k[0],i)}${k[5]>=0?` <span class="mu">+ ${esc(pName(P[k[5]]?.sid,P[k[5]]?.name))}</span>`:''} <b>${esc(wn(k[2]))}</b> ${FL.filter(([b])=>k[3]&b).map(([,t])=>`<span class="kt">${t}</span>`).join('')} <span class="mu">→</span> ${who(k[1],i)}${k[6]?` <span class="mu">(${esc(PLACE(k[6]))})</span>`:''}</div>`).join('');
    const obj=(x.pl?`<div class="kl"><span class="mu">${mmss(x.pl[2])}</span> ${who(x.pl[0],i)} planted the bomb${x.pl[1]?' at '+esc(PLACE(x.pl[1])):''}</div>`:'')+(x.df?`<div class="kl"><span class="mu">${mmss(x.df[1])}</span> ${who(x.df[0],i)} defused the bomb</div>`:'');
    return `<details class="rd"><summary><span class="n">${i+1}</span><span class="${ws}" style="color:var(--${ws==='T'?'t':'ct'});font-weight:700">${esc(w==='a'?s.A:s.B)}</span><span class="mu">${WHY[why]}</span><span class="n mu">${mmss(x.d)}</span><span class="n">$${x.eq[0].toLocaleString('en-US')} <small>${ba}</small></span><span class="n">$${x.eq[1].toLocaleString('en-US')} <small>${bb}</small></span><span class="n"><b>${x.sc[0]}–${x.sc[1]}</b></span><span class="n">${kA}–${kB}</span></summary><div class="kf">${obj}${feed||'<span class="mu">No kills.</span>'}</div></details>`;
  }).join('');
  const BT=['Pistol','Eco','Semi-eco','Semi-buy','Full buy'];
  const ecoT=`<div class="box"><h2>Economy</h2><div class="scroll"><table><thead><tr><th>Team</th>${BT.map(b=>`<th class="n">${b}</th>`).join('')}</tr></thead><tbody>${['a','b'].map(g=>`<tr><td>${esc(g==='a'?s.A:s.B)}</td>${BT.map(b=>{const e=eco[g][b];return e?pcell(e.w,e.p,''):'<td class="n mu">—</td>'}).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  if(ecoOnly)return ecoT;
  return `<div class="box"><h2>Rounds</h2><div class="scroll"><div class="rds" style="min-width:720px"><div class="rdh"><span class="n">#</span><span>Winner</span><span>How</span><span class="n">Time</span><span class="n">${esc(s.A)} equipment</span><span class="n">${esc(s.B)} equipment</span><span class="n">Score</span><span class="n">Kills</span></div>${rows}</div></div></div>${ecoT}`;
}
/* simpler explicit grid: three rows of cells */
function roundGrid(s,m){
  const R=m.demo.rounds,half=m.demo.half||R.length,gapAt=i=>i&&(i===half||(i>2*half-1&&(i-2*half)%3===0));
  const rd=m.demo.rd||[];let ca=0,cb=0;const SC=R.map((x,i)=>{const sc=rd[i]?.sc;if(Array.isArray(sc)&&sc.length===2){ca=sc[0];cb=sc[1]}else if(x[0]==='a')ca++;else if(x[0]==='b')cb++;return [ca,cb]});
  const tipOf=i=>{const x=R[i],ws=x[0]==='a'?x[2]:opp(x[2]);return `${SC[i][0]}:${SC[i][1]}\nRound ${i+1}: ${WHY[x[1]]||'Round won'}, ${ws} win`};
  const row=g=>R.map((x,i)=>{const side=g==='a'?x[2]:opp(x[2]),tip=esc(tipOf(i));const c=x[0]===g?`<span class="rc ${side} won" data-tip="${tip}"><span class="${side} ri">${ICO[x[1]]||ICO.other}</span></span>`:'<span class="rc"></span>';return (gapAt(i)?'<span class="rc gap"></span>':'')+c}).join('');
  const nums=R.map((x,i)=>(gapAt(i)?'<span></span>':'')+`<span class="rn">${i===0||(i+1)%5===0?i+1:''}</span>`).join('');
  const cols=R.length+R.filter((x,i)=>gapAt(i)).length;
  return `<div class="scroll"><div class="rgrid" style="grid-template-columns:minmax(70px,140px) repeat(${cols},minmax(20px,1fr));min-width:${110+cols*24}px">
    <span class="lb" style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:6px">${esc(s.A)}</span>${row('a')}
    <span class="lb" style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:6px">${esc(s.B)}</span>${row('b')}
    <span></span>${nums}</div></div>`;
}

/* ================= views ================= */
/* home numbers that count up */
let CU=true,CUlast='';
const fmtN=(v,d)=>v.toLocaleString('en-GB',{minimumFractionDigits:d,maximumFractionDigits:d});
function countUp(el){
  const to=+el.dataset.to,d=+el.dataset.dec||0;
  const t0=performance.now(),dur=1800;
  const step=t=>{const k=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-k,4);el.textContent=fmtN(k<1?to*e:to,d);if(k<1)requestAnimationFrame(step)};
  el.textContent=fmtN(0,d);requestAnimationFrame(step);
}
function renderHomeStats(){
  let rounds=0,secs=0,kills=0;
  for(const s of D.series)for(const m of s.maps){if(m.ff)continue;const [p,q]=mapScore(m);rounds+=p+q;
    if(m.demo){secs+=m.len||(m.demo.rd?m.demo.rd.reduce((t,r)=>t+(r.d||0)+20,0):0);for(const x of m.demo.players)kills+=x.all?.k||0}}
  const hrs=secs/3600,time=hrs<100?[Math.round(secs/60),0,'Minutes played','Time on the server across every demo']:[Math.round(hrs),0,'Hours played','Time on the server across every demo'];
  const list=[[rounds,0,'Rounds played','Every round from every map'],time,[kills,0,'Kills recorded','Every frag in the kill feeds']];
  const el=$('#r-stats'),key=list.map(x=>x[0].toFixed(1)).join();
  if(!D.series.length){el.innerHTML='';return}
  if(!CU&&key===CUlast&&el.children.length)return;
  el.innerHTML=list.map(([v,d,l,t])=>`<div class="hst" title="${esc(t)}"><b data-to="${v}" data-dec="${d}">${fmtN(v,d)}</b><span>${esc(l)}</span></div>`).join('');
  if(CU||key!==CUlast)for(const b of el.querySelectorAll('b'))countUp(b);
  CU=false;CUlast=key;
}
function renderResults(){
  renderHomeStats();
  const q='';
  const l=gl().filter(s=>!q||[s.A,s.B,s.type,...s.maps.map(m=>m.map)].join(' ').toLowerCase().includes(q)).sort(byDate);
  if(!D.series.length){$('#r-list').innerHTML=CLOUD&&!CLOUDOK?'<p class="empty">Loading matches…</p>':'<p class="empty">No matches yet. <a href="#import">Import your demos</a> to get started.</p>';return}
  if(!l.length){$('#r-list').innerHTML=`<p class="empty">No matches fit these filters.${szMore()}</p>`;return}
  let h='',day='';
  for(const s of l){
    if(s.date!==day){day=s.date;h+=`<div class="day">${esc(fmtDay(day))}</div>`}
    const [x,y]=seriesScore(s),one=s.bo===1&&s.maps[0];
    const sc=one?mapScore(one):[x,y];
    const ts=[...new Set(s.maps.map(m=>m.demo?.ts).filter(t=>t&&t!==5))].map(t=>t+'v'+t).join(' ');
    const sz=sLab(s),ex=[s.time?`<span>${esc(s.time)}</span>`:'',`<span>${one?esc(one.map):(s.time?'':'BO'+s.bo+' ')+s.maps.map(m=>esc(m.map)).join(', ')}</span>`,sz?`<span>${esc(sz)}</span>`:''].join('');
    h+=`<a class="res" href="#match/${esc(s.id)}"><span class="ta ${x>y?'':'mu'}">${esc(s.A)}</span><span class="sc"><span class="${sc[0]>sc[1]?'W':sc[0]<sc[1]?'L':''}">${sc[0]}</span> – <span class="${sc[1]>sc[0]?'W':sc[1]<sc[0]?'L':''}">${sc[1]}</span></span><span class="tb ${y>x?'':'mu'}">${esc(s.B)}</span><span class="ex">${ex}${s.maps.some(m=>m.demo)?'<span class="dem">DEMO</span>':''}</span></a>`;
  }
  $('#r-list').innerHTML=h;
}

/* ===== match page: Performance + Economy tabs ===== */
const HV=()=>matchMedia('(hover: none)').matches?'Tap':'Hover';
const TCA='#e5484d',TCB='#8f9bb0';
function mapCards(s,mi){
  const [x,y]=seriesScore(s),wc=(a,b)=>a>b?'W':a<b?'L':'';
  return `<div class="mcards">${s.maps.map((m,i)=>{const [p,q]=mapScore(m);return `<button type="button" class="mcard${mi===i?' on':''}${m.demo?'':' nod'}" data-act="tab" data-v="${i}"${m.demo?'':' title="No demo for this map"'}><b>${m.ff?`<span class="ffc ${p>q?'W':'L'}">${p>q?'W':'L'}</span> <span class="ffk">FF</span> <span class="ffc ${q>p?'W':'L'}">${q>p?'W':'L'}</span>`:`<span class="${wc(p,q)}">${p}</span> - <span class="${wc(q,p)}">${q}</span>`}</b><small>${esc(m.map||'Forfeit')}${m.ff&&m.map?' (forfeit)':''}</small></button>`}).join('')}</div>`;
}
const BUYS=['Pistol','Eco','Semi-eco','Semi-buy','Full buy'];
const BUYICO={
  'Pistol':'<path d="M2 5h10v3H8l-1 4H4l1-4H2z"/>',
  'Eco':'<path d="M3 6h7v2H7l-.7 3H4.5l.7-3H3z"/>',
  'Semi-eco':'<path d="M1 5h12v2.5H9l-.5 1.5H10v2H7l.5-3.5H5l-1 3H2l1-3H1z"/>',
  'Semi-buy':'<path d="M1 5h15v2h-3v1.5h-2V7H8l-.6 3.5H5.5L6 7H4l-.8 2.5H1.4L2 7H1z"/>',
  'Full buy':'<path d="M0 6h11l1-1h5v2.2h-4l-.6.8H9.5l-.8 3.5H6.8L7.4 8H4.5l-1 2.5H1.6L2.5 8H0z"/>'
};
const bico=b=>`<svg viewBox="0 0 17 13" class="bico">${BUYICO[b]}</svg>`;
/* one round, event by event: win chance after each event and who it was credited to (same model as computeSwing) */
function roundTimeline(m,r){return rdEvents(m.demo,r)}
const FLN=[[128,'first kill'],[1,'headshot'],[2,'wallbang'],[4,'through smoke'],[8,'no-scope'],[16,'while blind'],[64,'trade']];
function roundDetail(s,m,r,sel,mi){
  const d=m.demo,P=d.players,x=d.rd[r],R=d.rd,me=P[sel],myG=me.g,TL=roundTimeline(m,r),half=d.half||R.length;
  const mine=myG==='a'?s.A:s.B,them=myG==='a'?s.B:s.A,myCol=myG==='a'?TCA:TCB,thCol=myG==='a'?TCB:TCA;
  const pm=e=>myG==='a'?e.pA:1-e.pA,al=e=>myG==='a'?[e.a,e.b]:[e.b,e.a];
  const nm=i=>P[i]?pName(P[i].sid,P[i].name):'World',sideOf=g=>{const sa=d.rounds[r][2];return g==='a'?sa:opp(sa)};
  const pct=v=>(v*100).toFixed(1)+'%',sg=v=>(v>0?'+':'')+(v*100).toFixed(2)+'%';
  const W=720,H=250,pl=10,pr=44,top=16,bot=30,T=TL[TL.length-1].t||1,X=t=>pl+(W-pl-pr)*t/T,Y=v=>top+(H-top-bot)*(1-v);
  let g='';for(const v of [0,0.25,0.5,0.75,1])g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v===0.5?'#4a4444':'#2c2828'}"/><text x="${W-pr+6}" y="${Y(v)+3.5}" class="fx">${v*100}%</text>`;
  /* step line + area */
  let pts=[[X(0),Y(pm(TL[0]))]];for(let i=1;i<TL.length;i++){pts.push([X(TL[i].t),Y(pm(TL[i-1]))]);pts.push([X(TL[i].t),Y(pm(TL[i]))])}
  g+=`<path d="M${pts.map(p=>p.join(',')).join('L')}L${X(T)},${Y(0)}L${X(0)},${Y(0)}Z" fill="${myCol}" fill-opacity=".22"/><polyline fill="none" stroke="${myCol}" stroke-width="2" points="${pts.map(p=>p.join(',')).join(' ')}"/>`;
  for(let t=0;t<=T;t+=15)g+=`<text x="${X(t)}" y="${H-10}" text-anchor="middle" class="fx">${mmss(t)}</text>`;
  /* markers */
  const ICK='<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5c-3.3 0-5.5 2.3-5.5 5.2 0 1.8.9 3 2 3.7V13h1.6v-1.5h.9V13h2v-1.5h.9V13h1.6v-2.6c1.1-.7 2-1.9 2-3.7 0-2.9-2.2-5.2-5.5-5.2zM5.7 8.6a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6zm4.6 0a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6z"/></svg>';
  const rows=[];
  TL.forEach((e,i)=>{if(e.kind==='start')return;
    const [ma,mb]=al(e),head=`${mine} ${pct(pm(e))}   ${ma} vs ${mb}   ${pct(1-pm(e))} ${them}`;
    let title,ico,col,lines=[];
    if(e.kind==='kill'){const [ki,vi,w,fl,,ai]=e.k,K=P[ki],tk=fl&256;title=`${nm(ki)} killed ${nm(vi)}${tk?' (team kill)':''}`;ico=ICK;col=K?(K.g==='a'?TCA:TCB):'#9a9290';
      lines.push(`${wn(w)}${FLN.filter(([b2])=>fl&b2).map(([,t])=>', '+t).join('')}${ai>=0&&P[ai]?`, assist ${nm(ai)}`:''}`)}
    else if(e.kind==='plant'){title=`${nm(e.pl[0])} planted the bomb${e.pl[1]?' at '+PLACE(e.pl[1]):''}`;ico=ICO.bomb;col=P[e.pl[0]]?.g==='a'?TCA:TCB}
    else if(e.kind==='defuse'){title=`${nm(e.df[0])} defused the bomb`;ico=ICO.defuse;col=P[e.df[0]]?.g==='a'?TCA:TCB}
    else {title=`Round over: ${d.rounds[r][0]==='a'?s.A:s.B} won (${WHY[e.why]})`;ico=ICO[e.why]||ICO.other;col=d.rounds[r][0]==='a'?TCA:TCB}
    const cr=(e.cr||[]).filter(c=>Math.abs(c[1])>=0.0005).sort((p,q)=>Math.abs(q[1])-Math.abs(p[1]));
    for(const [pi,v] of cr)lines.push(`${nm(pi)} ${sg(v)}`);
    const tip=[head,title,...lines].join('\n');
    const cx=X(e.t),cy=Y(pm(e));
    g+=`<g data-tip="${esc(tip)}" class="rmk"><circle cx="${cx}" cy="${cy}" r="10" fill="#141313" stroke="${col}" stroke-width="2"/>${ico.replace('<svg ',`<svg x="${cx-6}" y="${cy-6}" width="12" height="12" style="color:${col}" `)}</g>`;
    rows.push(`<tr class="${cr.some(c=>c[0]===sel)?'mine':''}"><td class="mu">${mmss(Math.round(e.t))}</td><td><i class="dot" style="background:${col}"></i>${esc(title)}${lines.length&&e.kind==='kill'?` <small class="mu">${esc(lines[0])}</small>`:''}</td><td class="n">${ma} v ${mb}</td><td class="n"><b>${pct(pm(e))}</b></td><td class="crs">${cr.map(([pi,v])=>`<span class="${v>0?'W':'L'}${pi===sel?' me':''}">${esc(nm(pi))} ${sg(v)}</span>`).join('')}</td></tr>`);
  });
  const w=d.rounds[r][0],won=w===myG,mySw=(m._rsw||d._rsw)?.[r]?.[sel]||0;
  const eqMe=x.eq[myG==='a'?0:1],eqTh=x.eq[myG==='a'?1:0],nMe=P.filter(p=>p.g===myG).length,nTh=P.length-nMe,isP=r===0||r===half;
  const nav=`<div class="rdn"><button type="button" class="sm" data-act="swr" data-v="${mi}:${r-1}" ${r<=0?'disabled':''}>‹ Round ${r}</button><b>Round ${r+1}</b><button type="button" class="sm" data-act="swr" data-v="${mi}:${r+1}" ${r>=R.length-1?'disabled':''}>Round ${r+2} ›</button><button type="button" class="sm" data-act="swr" data-v="">Back to overview</button></div>`;
  const facts=`<div class="rdf"><div><b class="${won?'W':'L'}">${won?'Won':'Lost'}</b><span>${esc(WHY[d.rounds[r][1]])}</span></div><div><b>${mmss(Math.round(x.d||T))}</b><span>Round length</span></div><div><b>${sideOf(myG)==='T'?'Terrorist':'CT'}</b><span>${esc(mine)} side</span></div><div><b>$${eqMe.toLocaleString('en')}</b><span>${esc(mine)}: ${buyType(eqMe,nMe,isP)}</span></div><div><b>$${eqTh.toLocaleString('en')}</b><span>${esc(them)}: ${buyType(eqTh,nTh,isP)}</span></div><div><b class="${mySw>0?'W':mySw<0?'L':''}">${sg(mySw)}</b><span>${esc(pName(me.sid,me.name))} swing</span></div></div>`;
  return `${nav}${facts}<div class="rdc"><svg viewBox="0 0 ${W} ${H}" class="swsv">${g}</svg><p class="swl"><span>Line: ${esc(mine)}'s chance to win the round</span><span>${HV()} a marker for details</span></p></div>
    <div class="scroll"><table class="rdt"><thead><tr><th>Time</th><th>Event</th><th class="n">Alive</th><th class="n">${esc(mine)} win %</th><th>Swing given</th></tr></thead><tbody><tr><td class="mu">0:00</td><td class="mu">Round start</td><td class="n">${al(TL[0]).join(' v ')}</td><td class="n"><b>${pct(pm(TL[0]))}</b></td><td></td></tr>${rows.join('')}</tbody></table></div>`;
}

function perfView(s,m){
  const d=m.demo,P=d.players,R=d.rd,rs=m._rsw||d._rsw;
  const iA=P.map((p,i)=>i).filter(i=>P[i].g==='a'),iB=P.map((p,i)=>i).filter(i=>P[i].g==='b');
  const tot=(ix,k)=>ix.reduce((t,i)=>t+(P[i].all[k]||0),0);
  /* overview bars */
  const ov=[['Kills','k'],['Deaths','d'],['Assists','a']].map(([l,k])=>{const a=tot(iA,k),b=tot(iB,k),pa=a+b?a/(a+b)*100:50;return `<div class="pvr" data-tip="${esc(diffTip(l,s.A,s.B,a,b,v=>v,{lower:k==='d'}))}"><span>${l}</span><b>${a}</b><i><em class="ea" style="width:${pa}%"></em><em class="eb" style="width:${100-pa}%"></em><u></u></i><b>${b}</b></div>`}).join('');
  const overview=`<div class="box"><h2><span>Performance overview</span><span class="pleg"><i class="a"></i>${esc(s.A)} <i class="b"></i>${esc(s.B)}</span></h2><div class="pvw">${ov}</div></div>`;
  /* round swing */
  let swing='';
  if(R&&rs){
    const mi=s.maps.indexOf(m),sw=i=>swingPct(P[i].all)??0;
    let sel=P.findIndex(p=>p.sid===U.swp);if(sel<0)sel=[...P.keys()].sort((a,b)=>sw(b)-sw(a))[0];
    const [rmi,rr]=String(U.swr||'').split(':'),openR=U.swr&&U.swrId===s.id&&+rmi===mi&&R[+rr]?+rr:null;
    const me=P[sel],myG=me.g,mine=myG==='a'?s.A:s.B,them=myG==='a'?s.B:s.A,myCol=myG==='a'?TCA:TCB,half=d.half||R.length,swGap=r=>r&&r<R.length&&(r===half||(r>2*half-1&&(r-2*half)%3===0));
    const val=i=>openR!=null?(rs[openR]?.[i]||0)*100:sw(i),fmt=v=>(v>0?'+':'')+v.toFixed(2)+'%',cls=v=>v>0.005?'W':v<-0.005?'L':'';
    const card=i=>`<button type="button" class="rsc${i===sel?' on':''}" data-act="swp" data-v="${esc(P[i].sid)}">${av(P[i].sid,38,P[i].name)}<span><b>${esc(pName(P[i].sid,P[i].name))}</b><em class="${cls(val(i))}">${fmt(val(i))}</em></span></button>`;
    const W=720,H=262,pl=8,pr=48,top=16,bot=10;
    let g='',body='';
    if(openR==null){
      const vals=R.map((x,r)=>(rs[r]?.[sel]||0)*100),mx=Math.max(20,...vals.map(Math.abs)),lim=Math.ceil(mx/20)*20,cw=(W-pl-pr)/R.length,Y=v=>top+(H-top-bot)*(0.5-v/(2*lim));
      for(let v=-lim;v<=lim;v+=lim/2)g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" class="${v===0?'rsz':'rsg'}"/><text x="${W-pr+8}" y="${Y(v)+3.5}" class="fx">${v>0?'+':''}${Math.round(v)} %</text>`;
      R.forEach((x,r)=>{if(swGap(r))g+=`<line x1="${pl+r*cw}" x2="${pl+r*cw}" y1="${top}" y2="${H-bot}" class="rsh"/>`});
      R.forEach((x,r)=>{const v=vals[r],cx=pl+r*cw+cw/2,bw=Math.max(4,Math.min(14,cw*0.5)),y0=Y(0),y1=Y(v),[w,why]=d.rounds[r],won=w===myG;
        const k=x.ki.filter(z=>z[0]===sel&&P[z[1]]?.g!==myG&&!(z[3]&256)).length,died=x.ki.some(z=>z[1]===sel),dmg=(x.dm||[]).filter(z=>z[0]===sel&&P[z[1]]?.g!==myG).reduce((t,z)=>t+z[2],0);
        const tip=`Round ${r+1}: ${fmt(v)}\n${won?'Won':'Lost'} (${WHY[why]})\n${k} kill${k===1?'':'s'}${x.dm?`, ${dmg} damage`:''}, ${died?'died':'survived'}\nClick for the round`;
        g+=`<rect x="${cx-bw/2}" y="${Math.min(y0,y1)}" width="${bw}" height="${Math.max(1.5,Math.abs(y1-y0))}" class="${v>0.5?'rsbW':v<-0.5?'rsbL':'rsb0'}"/>`;
        g+=`<rect x="${pl+r*cw}" y="${top}" width="${cw}" height="${H-top-bot}" fill="transparent" data-tip="${esc(tip)}" data-act="swr" data-v="${mi}:${r}" class="swh"/>`});
    }else{
      const r=openR,TL=rdEvents(d,r),x=R[r];
      const pm=e=>myG==='a'?e.pA:1-e.pA,al=e=>myG==='a'?[e.a,e.b]:[e.b,e.a],nm=i=>P[i]?pName(P[i].sid,P[i].name):'World';
      const pct=v=>(v*100).toFixed(1)+'%',sg=v=>(v>0?'+':'')+(v*100).toFixed(2)+'%',thCol=myG==='a'?TCB:TCA;
      const ICK='<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5c-3.3 0-5.5 2.3-5.5 5.2 0 1.8.9 3 2 3.7V13h1.6v-1.5h.9V13h2v-1.5h.9V13h1.6v-2.6c1.1-.7 2-1.9 2-3.7 0-2.9-2.2-5.2-5.5-5.2zM5.7 8.6a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6zm4.6 0a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6z"/></svg>';
      const IBUY='<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8.8 1.5v1.3c1.4.2 2.4 1 2.6 2.3l-1.6.3c-.2-.7-.7-1.1-1.6-1.1-.9 0-1.5.4-1.5 1 0 .6.4.8 1.9 1.2 1.9.5 3 1.1 3 2.7 0 1.4-1 2.3-2.8 2.5v1.3H7.4v-1.3c-1.6-.2-2.7-1.1-2.9-2.6l1.7-.3c.2.9.9 1.4 1.9 1.4 1 0 1.6-.4 1.6-1.1 0-.6-.4-.9-1.9-1.3-1.8-.5-2.9-1.1-2.9-2.6 0-1.3 1-2.2 2.5-2.4V1.5z"/></svg>';
      /* markers: round start (the buy), then every kill, plant and defuse; hits are added to the marker that follows them */
      const MK=[];let pend=[];
      TL.forEach((e,i)=>{
        if(e.kind==='dmg'){pend.push(e);return}
        if(e.kind==='end'&&e.why==='elim'&&!pend.length)return;
        const all=new Map();for(const z of [...pend,e])for(const [pi,v] of z.cr)all.set(pi,(all.get(pi)||0)+v);
        MK.push({e,i,hits:pend.length,cr:[...all].filter(c=>Math.abs(c[1])>=0.00005).sort((p,q)=>Math.abs(q[1])-Math.abs(p[1])),all});pend=[];
      });
      const N=MK.length,X=k=>pl+20+(W-pl-pr-40)*(N>1?k/(N-1):0.5),Y=v=>top+(H-top-bot)*(1-v);
      for(let v=0;v<=1.0001;v+=0.1)g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" class="${Math.abs(v-0.5)<0.01?'rsz':'rsg'}"/><text x="${W-pr+8}" y="${Y(v)+3.5}" class="fx">${Math.round(v*100)} %</text>`;
      /* each stretch is shaded in the colour of whoever is ahead there */
      for(let k=0;k<N-1;k++){const a=pm(MK[k].e),b=pm(MK[k+1].e),c=(a+b)/2>=0.5?myCol:thCol;
        g+=`<path d="M${X(k)},${Y(a)}L${X(k+1)},${Y(b)}L${X(k+1)},${Y(0)}L${X(k)},${Y(0)}Z" fill="${c}" fill-opacity=".16"/>`}
      g+=`<polyline fill="none" stroke="${myCol}" stroke-width="2.2" stroke-linejoin="round" points="${MK.map((z,k)=>X(k).toFixed(1)+','+Y(pm(z.e)).toFixed(1)).join(' ')}"/>`;
      const rows=[];
      MK.forEach((z,k)=>{const e=z.e;
        let title,ico,col,actor=-1,extra='',team='';
        if(e.kind==='start'){const em=x.eq[myG==='a'?0:1],et=x.eq[myG==='a'?1:0];title='Round start';extra=`${mine} $${em.toLocaleString('en')} vs ${them} $${et.toLocaleString('en')}`;ico=IBUY;col='#e8b04a'}
        else if(e.kind==='kill'){const [ki,vi,w,fl,,ai]=e.k,K=P[ki];title=`${nm(ki)} killed ${nm(vi)}${fl&256?' (team kill)':''}`;ico=ICK;col=K?(K.g==='a'?TCA:TCB):'#9a9290';actor=ki>=0?ki:vi;team=K?K.g:'';extra=`${wn(w)}${FLN.filter(([b2])=>fl&b2).map(([,t])=>', '+t).join('')}${ai>=0&&P[ai]?`, assist ${nm(ai)}`:''}`}
        else if(e.kind==='plant'){title=`${nm(e.pl[0])} planted the bomb${e.pl[1]?' at '+PLACE(e.pl[1]):''}`;ico=ICO.bomb;col=P[e.pl[0]]?.g==='a'?TCA:TCB;actor=e.pl[0];team=P[e.pl[0]]?.g||''}
        else if(e.kind==='defuse'){title=`${nm(e.df[0])} defused the bomb`;ico=ICO.defuse;col=P[e.df[0]]?.g==='a'?TCA:TCB;actor=e.df[0];team=P[e.df[0]]?.g||''}
        else{title=`${d.rounds[r][0]==='a'?s.A:s.B} won the round`;extra=WHY[e.why];ico=ICO[e.why]||ICO.other;col=d.rounds[r][0]==='a'?TCA:TCB;team=d.rounds[r][0]}
        const [ma,mb]=al(e),act=actor>=0?(z.all.get(actor)||0):0;
        const tiph=`<div class="rt-h"><span>${esc(mine)}</span><b>${pct(pm(e))}</b><i>${ma} vs ${mb}</i><b>${pct(1-pm(e))}</b><span>${esc(them)}</span></div><div class="rt-e">${actor>=0&&P[actor]?av(P[actor].sid,30,P[actor].name):`<span class="rt-ic" style="color:${col}">${ico}</span>`}<div><b>${esc(title)}</b>${extra?`<small>${esc(extra)}</small>`:''}${actor>=0&&P[actor]?`<span>${esc(nm(actor))} <em class="${act>0?'W':act<0?'L':''}">${sg(act)}</em></span>`:''}${z.hits?`<small class="mu">${z.hits} hit${z.hits===1?'':'s'} before this included</small>`:''}${e.kind!=='start'?'<small class="mu">Click for all players involved</small>':''}</div></div>`;
        const cx=X(k),cy=Y(pm(e)),on=U.swe===`${r}:${z.i}`;
        g+=`<g class="rmk${on?' on':''}" data-tip="${esc(title)}" data-tiph="${esc(tiph)}"${e.kind!=='start'?` data-act="swe" data-v="${r}:${z.i}"`:''}><rect x="${cx-11}" y="${cy-11}" width="22" height="22" rx="3" fill="#141313" stroke="${col}" stroke-width="1.6"/>${ico.replace('<svg ',`<svg x="${cx-7}" y="${cy-7}" width="14" height="14" style="color:${col}" `)}${team?`<circle cx="${cx}" cy="${cy+16}" r="3.2" fill="${team==='a'?TCA:TCB}"/>`:''}</g>`;
        if(on)body=`<div class="rsinv"><h3>${esc(title)} <span class="mu">${mmss(Math.round(e.t))}${z.hits?`, with ${z.hits} hit${z.hits===1?'':'s'} before it`:''}</span></h3>${z.cr.map(([pi,v])=>`<span class="rsiv">${av(P[pi].sid,22,P[pi].name)}<b>${esc(nm(pi))}</b><em class="${v>0?'W':'L'}">${sg(v)}</em></span>`).join('')||'<span class="mu">Nobody</span>'}</div>`;
        if(e.kind!=='start')rows.push(`<tr class="${z.cr.some(c=>c[0]===sel)?'mine':''}"><td class="mu">${mmss(Math.round(e.t))}</td><td><i class="dot" style="background:${col}"></i>${esc(title)}${extra&&e.kind==='kill'?` <small class="mu">${esc(extra)}</small>`:''}</td><td class="n">${ma} v ${mb}</td><td class="n"><b>${pct(pm(e))}</b></td><td>${z.cr.slice(0,4).map(([pi,v])=>`<span class="rsg2 ${v>0?'W':'L'}">${esc(nm(pi))} ${sg(v)}</span>`).join(' ')}</td></tr>`);
      });
      body+=`<details class="rsev"><summary>All events</summary><div class="scroll"><table class="rdt"><thead><tr><th>Time</th><th>Event</th><th class="n">Alive</th><th class="n">${esc(mine)} win %</th><th>Swing</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></details>`;
    }
    const strip=R.map((x,r)=>{const [w,why]=d.rounds[r];return `${swGap(r)?'<span class="rsgap"></span>':''}<button type="button" class="rsi${openR===r?' on':''}" style="color:${w==='a'?TCA:TCB}" data-act="swr" data-v="${openR===r?'':mi+':'+r}" data-tip="${esc(`Round ${r+1}: ${w==='a'?s.A:s.B} (${WHY[why]})`)}">${ICO[why]||ICO.other}</button>`}).join('');
    const hv=openR!=null?(rs[openR]?.[sel]||0)*100:sw(sel);
    swing=`<div class="box"><h2><span>Round swing</span></h2><div class="rsw swdet">
      <div class="rsrow">${iA.map(card).join('')}</div>
      <div class="rsmid"><div class="rshero" style="--tc:${myCol}">${av(me.sid,150,me.name)}<div><b>${esc(pName(me.sid,me.name))}</b><strong class="${cls(hv)}">${fmt(hv)}</strong><small>${openR!=null?'this round':'per round'}</small></div></div>
        <div class="rsmain"><div class="rshd"><span class="rsrn">${openR!=null?`Round ${openR+1}`:'All rounds'}</span><span class="rstm"><b>${esc(s.A)}</b> <small>vs</small> <b>${esc(s.B)}</b><em>${esc(niceMap(m.map))}</em>${openR!=null?`<button type="button" class="lnk" data-act="swr" data-v="">Back to overview</button>`:''}</span></div>
          <svg viewBox="0 0 ${W} ${H}" class="swsv rssv">${g}</svg><div class="rsstrip">${strip}</div></div></div>
      ${body}
      <div class="rsrow">${iB.map(card).join('')}</div></div></div>`;
  }
  /* kill matrix */
  let km='';
  if(R){
    const mode=U.kmx||'all',ok=z=>!(z[3]&256)&&(mode==='all'||(mode==='first'&&z[3]&128)||(mode==='awp'&&z[2]==='awp'));
    const K={};for(const x of R)for(const z of x.ki)if(ok(z)){const k=z[0]+'>'+z[1];K[k]=(K[k]||0)+1}
    const c=(i,j)=>K[i+'>'+j]||0;
    const nmx=i=>esc(pName(P[i].sid,P[i].name));
    const mxN=Math.max(1,...iA.flatMap(i=>iB.map(j=>Math.abs(c(i,j)-c(j,i)))));
    const head=`<tr><th class="kmcorner"><span class="ka-t">${esc(s.A)}</span> <span class="mu">vs</span> <span class="kb-t">${esc(s.B)}</span></th>${iB.map(j=>`<th class="kmh">${av(P[j].sid,26,P[j].name)}<span>${nmx(j)}</span></th>`).join('')}<th class="kmh kmtot">Total</th></tr>`;
    const rows=iA.map(i=>{let tk=0,td=0;const cells=iB.map(j=>{const a=c(i,j),b=c(j,i);tk+=a;td+=b;const d2=a-b,t=Math.abs(d2)/mxN;
        const bg=d2>0?`rgb(79 208 106/${(0.15+0.45*t).toFixed(2)})`:d2<0?`rgb(255 93 93/${(0.15+0.45*t).toFixed(2)})`:'transparent';
        const tip=`${pName(P[i].sid,P[i].name)} vs ${pName(P[j].sid,P[j].name)}\n${pName(P[i].sid,P[i].name)} killed them ${a} time${a===1?'':'s'}\n${pName(P[j].sid,P[j].name)} killed them ${b} time${b===1?'':'s'}\n${d2>0?pName(P[i].sid,P[i].name)+' won this duel':d2<0?pName(P[j].sid,P[j].name)+' won this duel':'Even'}`;
        return `<td class="kmc${a+b?'':' z'}" style="background:${bg}" data-tip="${esc(tip)}"><b>${a}</b><i>–</i><b>${b}</b></td>`}).join('');
      const n2=tk-td;return `<tr><th class="kmr">${av(P[i].sid,26,P[i].name)}<span>${nmx(i)}</span></th>${cells}<td class="kmc kmtot ${n2>0?'W':n2<0?'L':''}"><b>${tk}</b><i>–</i><b>${td}</b></td></tr>`}).join('');
    const legend=`<p class="kml">Read each row as a score for that ${esc(s.A)} player: <b>kills on</b> the ${esc(s.B)} player above <b>–</b> <b>deaths to</b> them. <span class="g">Green</span> = won the duel, <span class="r">red</span> = lost it, stronger colour = bigger gap. ${HV()} a cell for details.</p>`;
    km=`<div class="box"><h2><span>Kill matrix</span><span class="tg">${[['all','All'],['first','First kills'],['awp','AWP kills']].map(([v,t])=>`<button type="button" data-act="kmx" data-v="${v}" class="${mode===v?'on':''}">${t}</button>`).join('')}</span></h2>${legend}<div class="scroll"><table class="kmx">${head}${rows}</table></div></div>`;
  }
  /* player cards */
  const BAR=[['KPR',o=>o.k/o.r,0.68,2],['DPR',o=>o.d/o.r,0.68,2,'',1],['KAST',o=>o.kast/o.r*100,70,1,'%'],['MK rating',o=>(o.nmk??0)/o.r/1.277,1,2],['Swing',o=>swingPct(o)??0,0,2,'%',0,1],['ADR',o=>o.dmg/o.r,75,1],['Rating 3.0',o=>rating(o)??0,1,2]];
  const pcard=i=>{const p=P[i],o=p.all;return `<a class="ppc" href="#player/${esc(p.sid)}"><div class="ppn">${esc(pName(p.sid,p.name))}</div><div class="ppb">${av(p.sid,74,p.name)}<div class="ppbars">${BAR.map(([l,f,avg,dp,u,inv,sw])=>{const v=o.r?f(o):0,good=sw?v>=0:inv?v<=avg:v>=avg,w=sw?Math.max(3,Math.min(100,50+v*6)):Math.max(3,Math.min(100,v/avg*50));return `<span>${l}</span><i><em style="width:${w}%;background:${l==='Rating 3.0'?'#4e7fd1':good?'#2f9e8f':'#d7a03a'}"></em><u></u></i><b>${sw&&v>0?'+':''}${v.toFixed(dp)}${u||''}</b>`}).join('')}<span></span><small class="ppavg">Avg</small><span></span></div></div></a>`};
  const cards=`<div class="box"><h2><span>Player performance overview</span></h2><div class="ppg"><div><h3>${esc(s.A)}</h3>${iA.sort((a,b)=>(rating(P[b].all)??0)-(rating(P[a].all)??0)).map(pcard).join('')}</div><div><h3>${esc(s.B)}</h3>${iB.sort((a,b)=>(rating(P[b].all)??0)-(rating(P[a].all)??0)).map(pcard).join('')}</div></div></div>`;
  return overview+swing+km+cards;
}
function ecoView(s,m){
  const d=m.demo,P=d.players,R=d.rd;
  if(!R)return '<div class="box"><p class="empty">This map has no round data. Import its demo again to see the economy.</p></div>';
  const na=P.filter(p=>p.g==='a').length||1,nb=P.filter(p=>p.g==='b').length||1,half=d.half||R.length,isP=r=>r===0||r===half,n=Math.max(na,nb);
  /* line chart */
  const W=720,H=270,pl=50,pr=66,top=12,bot=34,mxE=Math.max(n*6500,...R.flatMap(x=>x.eq))*1.05,X=r=>pl+(W-pl-pr)*(R.length>1?r/(R.length-1):0.5),Y=v=>top+(H-top-bot)*(1-v/mxE);
  let g='';const step=mxE>40000?10000:mxE>16000?5000:mxE>6000?2000:1000;
  for(let v=0;v<=mxE;v+=step)g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2c2828"/><text x="${pl-6}" y="${Y(v)+3.5}" text-anchor="end" class="fx">${(v/1000).toFixed(v%1000?1:0)}k</text>`;
  for(const [v,l,c] of [[3900*n,'Full buy','#c9d34a'],[1000*n,'Eco','#e8b04a']])g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-opacity=".7"/><text x="${W-pr+5}" y="${Y(v)+3.5}" class="fx" fill="${c}" style="fill:${c}">${l}</text>`;
  /* a split at every half, overtime halves too */
  const gap=r=>r&&r<R.length&&(r===half||(r>2*half-1&&(r-2*half)%3===0));
  R.forEach((x,r)=>{if(gap(r))g+=`<line x1="${(X(r-1)+X(r))/2}" x2="${(X(r-1)+X(r))/2}" y1="${top}" y2="${H-bot}" stroke="#4a4444" stroke-dasharray="3 3"/>`});
  const line=(k,col,dash)=>`<polyline fill="none" stroke="${col}" stroke-width="2" ${dash?'stroke-dasharray="5 4"':''} points="${R.map((x,r)=>X(r)+','+Y(x.eq[k])).join(' ')}"/>`;
  g+=line(0,TCA)+line(1,TCB,1);
  R.forEach((x,r)=>{const w=d.rounds[r][0];for(const [k,gg,col,nn] of [[0,'a',TCA,na],[1,'b',TCB,nb]]){const won=w===gg,tip=`Round ${r+1}: ${gg==='a'?s.A:s.B}\n$${x.eq[k].toLocaleString('en')} equipment\n${buyType(x.eq[k],nn,isP(r))}, ${won?'won':'lost'}`;
    g+=`<circle cx="${X(r)}" cy="${Y(x.eq[k])}" r="${won?5:3}" fill="${won?col:'#141313'}" stroke="${won?'#fff':col}" stroke-width="${won?1.2:1.6}" data-tip="${esc(tip)}"/>`}
    if(r===0||(r+1)%2===0||R.length<=16)g+=`<text x="${X(r)}" y="${H-12}" text-anchor="middle" class="fx">${r+1}</text>`});
  const chart=`<div class="box"><h2><span>Round start equipment value</span><span class="pleg"><i class="a"></i>${esc(s.A)} <i class="b" style="background:${TCB}"></i>${esc(s.B)} (dashed)</span></h2><div class="ecw"><svg viewBox="0 0 ${W} ${H}" class="ecsv">${g}</svg><p class="swl"><span>Big filled dot = that team won the round</span><span>${HV()} a dot for details</span></p></div></div>`;
  /* breakdown */
  const br=(k,gg,nn)=>{const c={};BUYS.forEach(b=>c[b]={p:0,w:0});R.forEach((x,r)=>{const b=buyType(x.eq[k],nn,isP(r));c[b].p++;if(d.rounds[r][0]===gg)c[b].w++});
    return `<table class="ebt"><tbody>${BUYS.map(b=>`<tr><td>${bico(b)} ${b} rounds <small class="mu">${b==='Pistol'?'':b==='Eco'?`(under $${(1000*nn/1000).toFixed(0)}k)`:b==='Semi-eco'?`($${nn}k-${2*nn}k)`:b==='Semi-buy'?`($${2*nn}k-${(3.9*nn).toFixed(1)}k)`:`($${(3.9*nn).toFixed(1)}k+)`}</small></td><td class="n">${c[b].p} <span class="mu">(${c[b].w} won)</span></td></tr>`).join('')}</tbody></table>`};
  const breakdown=`<div class="box"><h2><span>Round breakdown by round start equipment value</span></h2><div class="ebg"><div><h3>${esc(s.A)}</h3>${br(0,'a',na)}</div><div><h3>${esc(s.B)}</h3>${br(1,'b',nb)}</div></div></div>`;
  /* one round history, split at every half and every overtime half, like round swing */
  const cols=['120px'];R.forEach((x,r)=>{if(gap(r))cols.push('10px');cols.push('minmax(14px,26px)')});
  const cells=f=>R.map((x,r)=>(gap(r)?'<span></span>':'')+f(x,r)).join('');
  const hist=`<div class="box"><h2><span>Round history</span></h2><div class="scroll"><div class="erh erh1" style="grid-template-columns:${cols.join(' ')}">${[['a',0,na,s.A,TCA],['b',1,nb,s.B,TCB]].map(([gg,k,nn,name,col])=>`<span class="ern">${esc(name)}</span>${cells((x,r)=>{const won=d.rounds[r][0]===gg,bt=buyType(x.eq[k],nn,isP(r));return `<span class="erc${won?' w':''}" style="${won?`color:${col}`:''}" data-tip="${esc(`Round ${r+1}: ${name}\n${bt}, $${x.eq[k].toLocaleString('en')}\n${won?'Won':'Lost'}`)}">${bico(bt)}</span>`})}`).join('')}<span></span>${cells((x,r)=>`<span class="ernum">${r+1}</span>`)}</div></div></div>`;
  return chart+breakdown+hist+roundsBox(s,m,true);
}

function renderMatch(id){
  const s=D.series.find(x=>x.id===id),el=$('#v-match');
  if(!s){el.innerHTML=waitBox('match','#results','results')||'<div class="box"><p class="empty">That match doesn’t exist any more. <a href="#results">Back to results</a></p></div>';return}
  let mi=U.mapTab?.[id];if(mi==null||(mi!=='all'&&!s.maps[mi]))mi=s.maps.length>1?'all':0;
  const [x,y]=seriesScore(s),one=s.bo===1&&s.maps.length===1,top=one?mapScore(s.maps[0]):[x,y],l=safeUrl(s.link);
  const side=U.side,sk=side==='all'?'all':side,det=U.det;
  const wc=(a,b)=>a>b?'W':a<b?'L':'';
  const sideBtns=`<span class="tg">${[['all','Both sides'],['T','T side'],['CT','CT side']].map(([v,t])=>`<button type="button" data-act="side" data-v="${v}" class="${side===v?'on':''}">${t}</button>`).join('')}</span><label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-act="det" ${det?'checked':''} style="width:auto;min-height:0"> More columns</label>`;
  const fmt=m=>[m.demo?.ts?m.demo.ts+'v'+m.demo.ts:'',m.mr?'MR'+m.mr:''].filter(Boolean).join(', ');
  /* banner */
  const logo=t=>tLogo(t,'blg',initials(t));
  const what=one?esc(s.maps[0].map):'Best of '+s.bo,big=s.time?esc(s.time):what;
  /* end time: start + every map's length (from the demo), plus a short break between maps */
  const MT=mapTimes(s),mts=MT.filter(Boolean),last=[...mts].reverse().find(x=>x.en!=null);
  let endTip='';if(mts.length&&last){const st=mts[0].st,en=last.en+(last.en<st?1440:0),f=m2hm,dur=en-st;
    endTip=`Started ${f(st)}\nEnded ${f(en)}${en>=1440?' (next day)':''}\nLength ${dur>=60?Math.floor(dur/60)+'h ':''}${dur%60}m`}
  const head=`<div class="bnr" style="--ha:${hue(s.A)};--hb:${hue(s.B)}">
    <div class="bt"><a class="btl" href="${tlink(s.A)}">${logo(s.A)}<b>${esc(s.A)}</b></a><span class="${wc(top[0],top[1])}">${top[0]}</span></div>
    <div class="bc"><div class="bbig${s.time?' btime':''}"${endTip?` data-tip="${esc(endTip)}"`:''}>${big}</div><small>${esc(fmtDay(s.date).replace(/^\w+, /,''))}</small><span>${s.time?(one?what+' ':'')+esc(s.type||''):esc(s.type||'')}</span><b>Match over</b></div>
    <div class="bt"><a class="btl" href="${tlink(s.B)}">${logo(s.B)}<b>${esc(s.B)}</b></a><span class="${wc(top[1],top[0])}">${top[1]}</span></div>
    <div class="bact edit-only"><button type="button" class="sm" data-act="edit" data-id="${esc(s.id)}">Edit maps and details</button><button type="button" class="sm" data-act="del" data-id="${esc(s.id)}">Delete</button></div>
  </div>`;
  /* info box: your own text plus the Xplay link, only when there is something to show */
  const MSEEN=new Set(),lk=t=>richText(t,MSEEN);
  const lines=String(s.notes||'').split(/\n/).map(x=>x.trim()).filter(Boolean);
  const noteP=lines.map(x=>`<p>${lk(x)}</p>`);
  s.maps.forEach((m,k)=>(m.ex||[]).forEach(sid=>{const p=m.demo?.players.find(z=>z.sid===sid);if(!p)return;
    noteP.push(`<p>* ${menA(sid,p.name,MSEEN)} sin rating på map ${k+1}${m.map?` (${esc(m.map)})`:''} blir ikke telt. Ratingen vises bare her og teller ikke med i statistikken.</p>`)}));
  const xl=[...(l?[['Series',l]]:[]),...s.maps.map((m,k)=>m.link?[`Map ${k+1}: ${m.map}`,m.link]:null).filter(Boolean)];
  const info=noteP.length||xl.length?`<div class="mirow"><div class="mmaps"><h3>Maps</h3><div class="mmb"><div class="mmh"><span></span><span></span><span class="mms"><b>${esc(s.A)}</b><i>–</i><b>${esc(s.B)}</b></span></div>${s.maps.map((m,i)=>{const [p,q]=mapScore(m);return `<button type="button" class="mmr" data-act="tab" data-v="${i}" title="Open ${esc(m.map)}"><span class="mu">${i+1}</span><b>${esc(m.map||'Forfeit')}</b><span class="mms">${m.ff?`<b class="${wc(p,q)}">${p>q?'W':'FF'}</b><i>–</i><b class="${wc(q,p)}">${q>p?'W':'FF'}</b>`:`<b class="${wc(p,q)}">${p}</b><i>–</i><b class="${wc(q,p)}">${q}</b>`}</span></button>`}).join('')}</div></div><div class="minfo"><h3>Information</h3><div class="mib">${noteP.map(x=>x).join('')}${xl.length?`<div class="xpls">${xl.map(([t,u])=>`<div class="xpr"><span>${esc(t)}</span><a href="${esc(u)}" target="_blank" rel="noopener" title="${esc(u)}">${esc(u.replace(/^https?:\/\/(www\.)?/,''))}</a></div>`).join('')}</div>`:''}</div></div></div>`:'';
  /* players of the shown maps */
  const shown=(mi==='all'?s.maps:[s.maps[mi]]).filter(m=>m&&m.demo);
  const team=g=>{const M=new Map();for(const m of shown)for(const p of m.demo.players){if(p.g!==g)continue;const z=M.get(p.sid)||{sid:p.sid,name:p.name,lastName:p.name,o:zero(),wk:{},mp:new Set()};z.mp.add(s.maps.indexOf(m));sumO(z.o,p[sk]);for(const w in p.wk||{}){const q=z.wk[w]||(z.wk[w]={k:0});q.k+=p.wk[w].k}M.set(p.sid,z)}
    return [...M.values()].sort((a,b)=>(rating(b.o)??-9)-(rating(a.o)??-9))};
  const eco=!!U.eco;
  const TA=team('a'),TB=team('b'),all=[...TA,...TB];
  const rk=o=>rating(o,eco);TA.sort((a,b)=>(rk(b.o)??-9)-(rk(a.o)??-9));TB.sort((a,b)=>(rk(b.o)??-9)-(rk(a.o)??-9));
  /* ---- Match stats (HLTV-style block) */
  const n0=v=>eco?Math.round(v):v;
  const swc=o=>{const v=swingPct(o);return v==null?'<td class="n mu">—</td>':`<td class="n ${v>0.5?'W':v<-0.5?'L':''}">${(v>0?'+':'')+v.toFixed(2)}%</td>`};
  const E=eco?'e':'';const SIMPLE=[[E+'Kills',o=>n0(eco?ecoK(o):o.k)],[E+'Deaths',o=>n0(eco?ecoD(o):o.d)],['Swing',null],['ADR',o=>f1(o.dmg/o.r)],['KAST',o=>(o.kast/o.r*100).toFixed(1)+'%']];
  const DETAIL=[[E+'Kills (hs)',o=>`${n0(eco?ecoK(o):o.k)} <small>(${o.hs})</small>`],['Assists (f)',o=>`${o.a} <small>(${o.fa})</small>`],[E+'Deaths (t)',o=>`${n0(eco?ecoD(o):o.d)} <small>(${o.td})</small>`],['Op. K-D',o=>`${o.ok} : ${o.od}`],['MKs',o=>o.k2+o.k3+o.k4+o.k5],['1vsX',o=>o.cw],['Swing',null],['ADR',o=>f1(o.dmg/o.r)],['KAST',o=>(o.kast/o.r*100).toFixed(1)+'%']];
  const C=det?DETAIL:SIMPLE;
  const subsOf=rows=>mi==='all'&&shown.length>1&&rows.some(z=>z.mp.size<shown.length);
  const andList=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' and '+l[l.length-1];
  const dots=z=>`<span class="subd" title="${esc(z.mp.size>=shown.length?'Played in all maps this series':'Played on '+andList([...z.mp].sort((a,b)=>a-b).map(k=>s.maps[k]?.map)))}">${shown.map(m=>`<span class="sdot${z.mp.has(s.maps.indexOf(m))?' on':''}"></span>`).join('')}</span>`;
  const msT=(name,rows)=>`<table class="mst${det?' det':''}${subsOf(rows)?' hsub':''}"><colgroup><col class="cn">${C.map(()=>'<col>').join('')}<col></colgroup><thead><tr><th class="tn">${esc(name)}</th>${C.map(c=>`<th class="n">${c[0]}</th>`).join('')}<th class="n">Rating</th></tr></thead><tbody>${rows.map(z=>{const r=rk(z.o),xk=shown.filter(m=>isEx(m,z.sid)).map(m=>s.maps.indexOf(m)+1),nm=xk.length?`<span class="exn">${plink(z.sid,z.lastName)}${exMark(xk)}</span>`:plink(z.sid,z.lastName);return `<tr${xk.length?' class="exr"':''}><td>${subsOf(rows)?`<span class="subw">${dots(z)}${nm}</span>`:nm}${mi!=='all'?`<button type="button" class="exb edit-only${xk.length?' on':''}" data-act="pex" data-v="${esc(z.sid)}" data-m="${mi}" data-tip="${xk.length?'Count this map in ratings and stats again':'Leave this map out of ratings and stats'}" aria-label="Leave out of stats">${xk.length?'Not counted':'Count'}</button>`:''}</td>${C.map(c=>c[1]?`<td class="n">${z.o.r?c[1](z.o):'—'}</td>`:swc(z.o)).join('')}<td class="n"><span class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r==null?'—':r.toFixed(2)}</span></td></tr>`}).join('')||`<tr><td class="mu" colspan="${C.length+2}">No player stats.</td></tr>`}</tbody></table>`;
  const ecoAvail=shown.some(m=>m.demo.rd);
  function exMark(xk){return xk.length?`<span class="exs" data-tip="${esc(xk.length>1?'Maps '+xk.join(' and ')+' are':'Map '+xk[0]+' is')} not counted in ratings and stats">*</span>`:''}
  const msHead=`<div class="msh"><h3>Match stats</h3><div class="msc"><button type="button" class="ecob${eco?' on':''}" data-act="eco" ${ecoAvail?'':'disabled title="Needs round data from a demo"'}>Eco-adjusted</button><span class="mu">Side</span><span class="tg">${[['all','Both'],['T','Terrorist'],['CT','Counter-Terrorist']].map(([v,t])=>`<button type="button" data-act="side" data-v="${v}" class="${side===v?'on':''}">${t}</button>`).join('')}</span></div></div>
    <div class="mtab">${s.maps.length>1?`<button type="button" data-act="tab" data-v="all" class="${mi==='all'?'on':''}">All maps</button>`:''}${s.maps.map((m,i)=>`<button type="button" data-act="tab" data-v="${i}" class="${mi===i?'on':''}">${esc(m.map)}</button>`).join('')}<label class="dts"><input type="checkbox" data-act="det" ${det?'checked':''}> Detailed stats</label></div>`;
  const matchStats=`<div class="ms">${msHead}${shown.length?`<div class="scroll">${msT(s.A,TA)}</div><div class="scroll" style="margin-top:10px">${msT(s.B,TB)}</div>`:`<p class="empty">No demo for ${mi==='all'?'this match':'this map'} yet. Import its demo and choose “Add to an existing series” to fill in player stats.</p>`}</div>`;
  let body='';
  if(!shown.length){
    body=matchStats;
  }else{
    /* map heading + round history (single map) */
    if(mi!=='all'){const m=s.maps[mi],[p,q]=mapScore(m);
      body+=`<div class="box"><h2><span>Round history${fmt(m)||m.len?` <small>${[fmt(m),m.len?Math.round(m.len/60)+' min':''].filter(Boolean).join(', ')}</small>`:''}</span></h2>${roundGrid(s,m)}</div>`;
    }
    /* summary + top performers (the "Henry / Tias" box) */
    const tr=rows=>{const v=rows.map(z=>rating(z.o,eco)).filter(v=>v!=null);return v.length?rUp(v.reduce((a,b)=>a+b,0)/v.length).toFixed(2):'—'};
    const sumT=(rows,k)=>rows.reduce((t,z)=>t+(z.o[k]||0),0);
    let sumBox='';
    if(mi!=='all'){const m=s.maps[mi],[p,q]=mapScore(m);
      sumBox=`<div class="msum"><div class="mhd"><div><b>${esc(s.A)}</b><span class="${wc(p,q)}">${p}</span></div><div class="mm"><small>Map</small><b>${esc(m.map)}</b></div><div><b>${esc(s.B)}</b><span class="${wc(q,p)}">${q}</span></div></div>
        <div class="kv"><span>Breakdown</span><span><span class="${wc(p,q)}">${p}</span> : <span class="${wc(q,p)}">${q}</span> &nbsp;(<span class="${m.st}">${m.a1}</span> : <span class="${opp(m.st)}">${m.b1}</span>) (<span class="${opp(m.st)}">${m.a2}</span> : <span class="${m.st}">${m.b2}</span>)${m.ao||m.bo?` (${m.ao} : ${m.bo})`:''}</span></div>`;
    }else sumBox=`<div class="msum"><div class="mhd mhs"><div><b title="${esc(s.A)}">${esc(s.A)}</b></div><div class="mm"><small>Maps</small><b><span class="${wc(x,y)}">${x}</span> : <span class="${wc(y,x)}">${y}</span></b></div><div><b title="${esc(s.B)}">${esc(s.B)}</b></div></div>`;
    const solo=shown.every(m=>(m.demo.ts||5)===1);
    sumBox+=`<div class="kv"><span>Team rating</span><span>${tr(TA)} : ${tr(TB)}</span></div>${solo?'':`<div class="kv"><span>First kills</span><span>${sumT(TA,'ok')} : ${sumT(TB,'ok')}</span></div><div class="kv"><span>Clutches won</span><span>${sumT(TA,'cw')} : ${sumT(TB,'cw')}</span></div>`}</div>`;
    const best=(f,fm)=>{let b=null,bv=-1e9;for(const z of all){const v=f(z);if(v>bv){bv=v;b=z}}return b&&bv>0?[b,fm(bv)]:null};
    const tops=[['Most kills',best(z=>z.o.k,v=>v)],['Most damage',best(z=>z.o.r?z.o.dmg/z.o.r:0,v=>f1(v))],['Most assists',best(z=>z.o.a,v=>v)],['Most AWP kills',best(z=>z.wk.awp?.k||0,v=>v)],['Most first kills',best(z=>z.o.ok,v=>v)],['Best rating',best(z=>rating(z.o,eco)??-9,v=>v.toFixed(2))]].filter(t=>t[1]);
    const topBox=`<div class="tops">${tops.map(([lab,[z,v]])=>`<a class="tpr" href="#player/${esc(z.sid)}">${av(z.sid,30,z.lastName)}<span><small>${lab}</small><b>${esc(pName(z.sid,z.lastName))}</b></span><b class="tv">${v}</b></a>`).join('')}</div>`;
    body+=`<div class="mgrid2">${sumBox}${topBox}</div>`;
    body+=matchStats;
    /* scoreboards (as before, now with swing) */
    /* performance */
    const rows=all.map(z=>({z,g:TA.includes(z)?'a':'b',r:rating(z.o,eco)??0})).sort((u,v)=>v.r-u.r),mx=Math.max(1.6,...rows.map(r=>r.r))*1.05,pc=v=>Math.max(0,Math.min(100,v/mx*100));
    body+=`<div class="box"><h2><span>Performance <small>rating</small></span><span class="pleg"><i class="a"></i>${esc(s.A)} <i class="b"></i>${esc(s.B)}</span></h2><div class="pf">${rows.map(({z,g,r})=>`<div class="pfr"><a href="#player/${esc(z.sid)}">${esc(pName(z.sid,z.lastName))}</a><span class="pft"><i class="${g}" style="width:${pc(r)}%"></i><em style="left:${pc(1)}%"></em></span><b class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r.toFixed(2)}</b></div>`).join('')}<div class="pfr pfa"><span></span><span class="pft"><small style="left:${pc(1)}%">1.00</small></span><span></span></div></div></div>`;
    /* economy (single map) */
  }
  /* player of the match (not for 1v1) */
  const dm=s.maps.filter(m=>m.demo),is1v1=dm.length&&dm.every(m=>(m.demo.ts||5)===1);
  if(dm.length&&!is1v1){
    const M=new Map();for(const m of dm)for(const p of m.demo.players){if(isEx(m,p.sid))continue;const z=M.get(p.sid)||{sid:p.sid,lastName:p.name,o:zero(),g:p.g};sumO(z.o,p.all);M.set(p.sid,z)}
    const c=[...M.values()].sort((a,b)=>(rating(b.o)??-9)-(rating(a.o)??-9))[0];
    if(c&&c.o.r){const o=c.o,sw=swingPct(o)??0;
      const bars=[['KPR',o.k/o.r,0.68,2],['DPR',o.d/o.r,0.68,2],['KAST',o.kast/o.r*100,70,1,'%'],['Impact',impact(o),1,2],['Swing',sw,0,2,'%',1],['ADR',o.dmg/o.r,75,1],['Rating',rating(o),1,2]];
      body+=`<div class="box"><h2><span>Player of the match <small>${dm.length} map${dm.length>1?'s':''}</small></span></h2><div class="potm"><a class="pp" href="#player/${esc(c.sid)}">${av(c.sid,120,c.lastName)}<b>${esc(pName(c.sid,c.lastName))}</b><small>${esc(c.g==='a'?s.A:s.B)}</small></a>
        <div class="pbars">${bars.map(([lb,v,avg,dp,u,isSw])=>{const h=isSw?Math.max(4,Math.min(100,50+v*8)):Math.max(4,Math.min(100,v/avg*50));return `<div class="pbc"><b>${(isSw&&v>0?'+':'')+v.toFixed(dp)}${u||''}</b><i style="height:${h}%"></i><span>${lb}</span></div>`}).join('')}<div class="pavg"><span>Avg</span></div></div></div></div>`}
  }
  /* head to head: previous matches, right here */
  /* only this match and the ones played before it */
  const si=D.series.indexOf(s),before=z=>z===s||z.date<s.date||(z.date===s.date&&(z.time&&s.time?z.time<s.time||(z.time===s.time&&D.series.indexOf(z)<si):D.series.indexOf(z)<si));
  const pair=D.series.filter(z=>((same(z.A,s.A)&&same(z.B,s.B))||(same(z.A,s.B)&&same(z.B,s.A)))&&before(z)).sort(byDate);
  let wa=0,wb=0,ot=0;const hr=[];
  for(const z of pair)for(const m of z.maps.slice().reverse()){if(m.ff)continue;const [p,q]=mapScore(m),ma=same(z.A,s.A)?p:q,mb=same(z.A,s.A)?q:p;if(ma>mb)wa++;else if(mb>ma)wb++;if(m.ao||m.bo)ot++;hr.push({z,m,ma,mb})}
  body+=`<div class="box"><h2><span>Head to head</span></h2><div class="h2s"><div>${esc(s.A)}</div><div><b>${wa}</b><small>Wins</small></div><div><b>${ot}</b><small>Overtimes</small></div><div><b>${wb}</b><small>Wins</small></div><div style="justify-content:flex-end">${esc(s.B)}</div></div>
    <div class="scroll"><table class="h2l"><tbody>${hr.map(({z,m,ma,mb},i)=>{const gi=[...new Set(hr.slice(0,i+1).map(h=>h.z.id))].length-1,first=!i||hr[i-1].z.id!==z.id;return `<tr data-href="#match/${esc(z.id)}" style="cursor:pointer" class="${[gi%2?'g2':'g1',z.id===s.id?'cur':''].join(' ')}"><td class="mu">${esc(dmy(z.date))}</td><td class="${ma>mb?'b':''}">${esc(s.A)}</td><td class="${mb>ma?'b':''}">${esc(s.B)}</td><td class="mu">${(()=>{const t=mapTimes(z)[z.maps.indexOf(m)],own=t&&t.set?m2hm(t.st):'';return first?`${own||(z.time?esc(z.time):'BO'+z.bo)}${sLab(z)?' '+esc(sLab(z)):''}`:own})()}</td><td class="mu">${esc(m.map)}</td><td class="n"><span class="${wc(ma,mb)}">${ma}</span> - <span class="${wc(mb,ma)}">${mb}</span></td></tr>`}).join('')}</tbody></table></div></div>`;
  /* page tabs: Overview / Performance / Economy */
  const pg=U.mpage||'overview',anyDemo=s.maps.some(m=>m.demo);
  const ptabs=`<div class="tabs mpt">${[['overview','Overview'],['perf','Performance'],['eco','Economy']].map(([k,l])=>`<button type="button" data-act="mpage" data-v="${k}" class="${pg===k?'on':''}"${k!=='overview'&&!anyDemo?' disabled title="Needs a demo"':''}>${l}</button>`).join('')}</div>`;
  if(pg!=='overview'&&anyDemo){
    let mj=mi==='all'||!s.maps[mi]?.demo?s.maps.findIndex(m=>m.demo):mi;
    const m=s.maps[mj];
    body=mapCards(s,mj)+(pg==='perf'?perfView(s,m):ecoView(s,m));
  }
  document.title=`${s.A} vs ${s.B} - ${{overview:'Overview',perf:'Performance',eco:'Economy'}[pg]||'Overview'}`;
  el.innerHTML=head+(pg==='overview'?info:'')+ptabs+body;
}

function renderPlayers(){
  const f=U.p;
  $('#p-min').value=f.min;$('#p-det').checked=f.det;
  $('#p-side').innerHTML=[['all','Both sides'],['T','T side'],['CT','CT side']].map(([v,t])=>`<button type="button" data-act="pside" data-v="${v}" class="${f.side===v?'on':''}">${t}</button>`).join('');
  const q=$('#p-q').value.trim().toLowerCase();
  let rows=pAgg(gl(true),f.side,pOpp).filter(x=>x.maps>=+f.min&&(!q||(pName(x.sid,x.lastName)+' '+x.sid+' '+x.tm).toLowerCase().includes(q)));
  if(!D.series.some(s=>s.maps.some(m=>m.demo))){$('#p-list').innerHTML='<p class="empty">Player stats come from demos. <a href="#import">Import demos</a> to fill this page.</p>';return}
  const cols=f.det?[...COLS,...DCOLS]:COLS;
  const key=f.sort,dir=f.dir;
  const val=x=>key==='rating'?rating(x.o)??-9:key==='maps'?x.maps:key==='name'?pName(x.sid,x.lastName).toLowerCase():(cols.find(c=>c[1]===key)?.[2](x.o)??0);
  rows.sort((a,b)=>{const p=val(a),q=val(b);return (p<q?-1:p>q?1:0)*dir});
  if(CLOUD&&ME)rows.sort((a,b)=>isFav('players',b.sid)-isFav('players',a.sid));
  const th=(lab,k,cls='n')=>`<th class="${cls}" data-sort="${k}">${lab}${key===k?(dir<0?' ↓':' ↑'):''}</th>`;
  $('#p-list').innerHTML=`<div class="scroll"><table class="sb"><thead><tr>${th('Player','name','')}<th>Team</th>${th('Maps','maps')}${cols.map(c=>th(c[0],c[1])).join('')}${th('Rating','rating')}</tr></thead><tbody>${
    rows.map(x=>`<tr${CLOUD&&isFav('players',x.sid)?' class="fvr"':''}><td>${CLOUD&&isFav('players',x.sid)?'<span class="fvm" title="Favourite">★</span>':''}${plink(x.sid,x.lastName)}</td><td class="mu">${esc(x.tm)}</td><td class="n">${x.maps}</td>${cols.map(c=>`<td class="n">${c[3](x.o)}</td>`).join('')}${rcell(x.o)}</tr>`).join('')||'<tr><td colspan="20" class="empty">No players fit these filters.${szMore()}</td></tr>'}</tbody></table></div>`;
}


/* weapon donut: hover shows the weapon, drag to rotate */
const DCOL=['#e5484d','#e8b04a','#77a2ec','#4fd06a','#c77dde','#4cc7c0','#f08a5d','#9a9290'];
function donutBox(list,tot){
  if(!tot)return '';
  const pos=list.filter(([,z])=>z.k>0);const top=pos.slice(0,7).map(([w,z])=>({n:wn(w),k:z.k})),rest=pos.slice(7).reduce((t,[,z])=>t+z.k,0);if(rest)top.push({n:'Other',k:rest});
  tot=top.reduce((t,g)=>t+g.k,0);if(!tot)return '';
  const C2=2*Math.PI*42;let acc=0;
  const segs=top.map((g,i)=>{const len=Math.min(C2,g.k/tot*C2),dash=top.length===1?'':` stroke-dasharray="${len.toFixed(3)} ${Math.max(0,C2-len).toFixed(3)}" stroke-dashoffset="${(-acc).toFixed(3)}"`,el=`<circle data-i="${i}" data-n="${esc(g.n)}" data-k="${g.k}" data-p="${Math.round(g.k/tot*100)}" cx="60" cy="60" r="42" fill="none" stroke="${DCOL[i]}" stroke-width="20"${dash}/>`;acc+=len;return el}).join('');
  return `<div class="box"><h2>Weapon kills</h2><div class="dn"><svg viewBox="0 0 120 120" class="dsv" data-tot="${tot}"><circle cx="60" cy="60" r="42" fill="none" stroke="#2c2828" stroke-width="20"/><g class="drot" transform="rotate(${-90+(U.drot||0)} 60 60)">${segs}</g><text x="60" y="56" text-anchor="middle" class="dtx">${tot}</text><text x="60" y="71" text-anchor="middle" class="dsb">kills</text></svg>
    <div class="dlg">${top.map((g,i)=>`<div data-i="${i}"><i style="background:${DCOL[i]}"></i><span>${esc(g.n)}</span><b>${g.k}</b><small>${Math.round(g.k/tot*100)}%</small></div>`).join('')}</div></div></div>`;
}
function dnHover(svg,i){
  const box=svg.closest('.dn'),c=i==null?null:svg.querySelector(`circle[data-i="${i}"]`),t=svg.querySelector('.dtx'),sb=svg.querySelector('.dsb');
  box.querySelectorAll('circle[data-i]').forEach(z=>z.classList.toggle('dim',!!c&&z!==c));
  box.querySelectorAll('.dlg>div').forEach(z=>z.classList.toggle('hl',!!c&&z.dataset.i==i));
  if(c){t.textContent=c.dataset.k;sb.textContent=c.dataset.n.length>12?c.dataset.n.slice(0,11)+'…':c.dataset.n;sb.classList.add('nm')}else{t.textContent=svg.dataset.tot;sb.textContent='kills';sb.classList.remove('nm')}
}
const TIP=document.createElement('div');TIP.id='tip';TIP.hidden=true;document.body.appendChild(TIP);
let TIPON=null;
/* text cut off with … gets the browser's own hover text with the whole thing */
document.addEventListener('mouseover',e=>{let el=e.target;for(let k=0;k<3&&el&&el.nodeType===1;k++,el=el.parentElement){if(el.title||el.hasAttribute('data-tip'))return;if(el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).textOverflow==='ellipsis'){el.title=el.textContent.trim();return}}},true);
const tipAnchor=t=>{const r=t.getBoundingClientRect(),W2=TIP.offsetWidth,H2=TIP.offsetHeight;let x=r.left+r.width/2-W2/2,y=r.bottom+8;if(x<6)x=6;if(x+W2>innerWidth-6)x=innerWidth-W2-6;if(y+H2>innerHeight-6)y=r.top-H2-8;TIP.style.left=x+'px';TIP.style.top=Math.max(6,y)+'px'};
const tipFill=t=>{const h=t.dataset.tiph;TIP.classList.toggle('rich',!!h);if(h){TIP.innerHTML=h;return}const [a,...rest]=t.dataset.tip.split('\n');TIP.innerHTML=`<b>${esc(a)}</b>${rest.map(r=>`<span>${esc(r)}</span>`).join('')}`};
document.addEventListener('pointermove',e=>{if(e.pointerType&&e.pointerType!=='mouse')return;const t=e.target.closest?.('[data-tip]');
  if(TIPON&&TIPON!==t){TIPON.closest('svg')?.querySelectorAll('.fpt.on').forEach(z=>z.classList.remove('on'))}
  if(!t||DRAG){TIP.hidden=true;TIPON=null;return}
  if(TIPON!==t){tipFill(t);TIP.classList.toggle('tc',t.hasAttribute('data-tipc'));TIPON=t;
    if(t.dataset.fi!=null)t.closest('svg').querySelectorAll('.fpt')[+t.dataset.fi]?.classList.add('on')}
  TIP.hidden=false;if(t.hasAttribute('data-tipa')){tipAnchor(t);return}const W2=TIP.offsetWidth,H2=TIP.offsetHeight;let x=e.clientX-W2/2,y=e.clientY+18;
  if(x<6)x=6;if(x+W2>innerWidth-6)x=innerWidth-W2-6;if(y+H2>innerHeight-6)y=e.clientY-H2-14;
  TIP.style.left=x+'px';TIP.style.top=y+'px'});
document.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')TIP.hidden=true},true);
addEventListener('scroll',()=>{TIP.hidden=true;TIPON=null},true);
document.addEventListener('input',e=>{const t=e.target;if(t.dataset&&'plq' in t.dataset){U.plq=t.value;const l=document.getElementById('pll');if(l)l.innerHTML=plList();return}if(t.id==='apq'){const q=t.value.trim().toLowerCase();document.querySelectorAll('.apl tbody tr[data-q]').forEach(r=>r.hidden=!!q&&!r.dataset.q.includes(q));return}if(t.dataset&&'opq' in t.dataset){U.opq=t.value;const l=document.getElementById('opl');if(l)l.innerHTML=oppList()}});
/* touch screens have no hover: tap something with a tip to show it, tap elsewhere to hide */
document.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')return;const t=e.target.closest?.('[data-tip]');
  if(!t){TIP.hidden=true;TIPON=null;return}
  tipFill(t);TIP.classList.toggle('tc',t.hasAttribute('data-tipc'));TIPON=t;TIP.hidden=false;
  if(t.hasAttribute('data-tipa')){tipAnchor(t);return}const W2=TIP.offsetWidth,H2=TIP.offsetHeight;let x=e.clientX-W2/2,y=e.clientY-H2-18;if(x<6)x=6;if(x+W2>innerWidth-6)x=innerWidth-W2-6;if(y<6)y=e.clientY+22;TIP.style.left=x+'px';TIP.style.top=y+'px'},true);
let DRAG=null;
document.addEventListener('pointerover',e=>{if(DRAG)return;const c=e.target.closest?.('.dsv circle[data-i]');if(c)return dnHover(c.closest('svg'),c.dataset.i);const l=e.target.closest?.('.dlg>div');if(l)return dnHover(l.closest('.dn').querySelector('.dsv'),l.dataset.i)});
document.addEventListener('pointerout',e=>{if(DRAG)return;const a=e.target.closest?.('.dsv circle[data-i],.dlg>div');if(a&&!a.contains(e.relatedTarget))dnHover(a.closest('.dn').querySelector('.dsv'),null)});
const dAng=(svg,e)=>{const r=svg.getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)*180/Math.PI};
document.addEventListener('pointerdown',e=>{const svg=e.target.closest?.('.dsv');if(!svg)return;e.preventDefault();DRAG={svg,a0:dAng(svg,e),r0:U.drot||0};svg.classList.add('grab');try{svg.setPointerCapture(e.pointerId)}catch{}});
document.addEventListener('pointermove',e=>{if(!DRAG)return;U.drot=(DRAG.r0+dAng(DRAG.svg,e)-DRAG.a0)%360;DRAG.svg.querySelector('.drot').setAttribute('transform',`rotate(${-90+U.drot} 60 60)`)});
document.addEventListener('pointerup',()=>{if(!DRAG)return;DRAG.svg.classList.remove('grab');DRAG=null;saveUI()});
/* ===== player page ===== */
const MCODE={Mirage:'mrg',Inferno:'inf',Dust2:'d2',Ancient:'anc',Anubis:'anb',Nuke:'nuke',Train:'trn',Overpass:'ovp',Vertigo:'vtg',Cache:'cch'};
const mcode=m=>MCODE[m]||m.slice(0,4).toLowerCase();
const dmy=s=>{const [y,m,d]=String(s).split('-');return y?`${d}/${m}/${y.slice(2)}`:''};
const SNIPE=new Set(['awp','ssg08','scar20','g3sg1']);
/* every map this player has, with sidebar filters applied */
function playerGames(sid){
  const out=[];
  for(const s of gl(true))s.maps.forEach(m=>{const x=m.demo?.players.find(z=>z.sid===sid);if(x&&!isEx(m,sid)&&pOpp(s,m,x))out.push({s,m,i:D.series.find(z=>z.id===s.id).maps.indexOf(m),x})});
  return out.sort((a,b)=>byDate(a.s,b.s)||b.i-a.i);
}
const mapWon=g=>{const [p,q]=mapScore(g.m);return g.x.g==='a'?p>q:q>p};
const roundMode=()=>!!(U.af.own||U.af.opp||U.af.rres);
/* stats for one player in one map, rebuilt from the round data, only for rounds that pass the advanced filters */
function roundStats(m,x,side){
  const d=m.demo,P=d.players,pi=P.indexOf(x),R=d.rd;if(!R||pi<0)return null;
  const af=U.af,half=d.half||R.length,o=zero();o.nodmg=1;
  const na=P.filter(p=>p.g==='a').length||1,nb=P.filter(p=>p.g==='b').length||1;
  R.forEach((rd,r)=>{
    const sideA=d.rounds[r][2],mySide=x.g==='a'?sideA:opp(sideA);if(side!=='all'&&mySide!==side)return;
    const pistol=r===0||r===half,own=buyType(rd.eq[x.g==='a'?0:1],x.g==='a'?na:nb,pistol),them=buyType(rd.eq[x.g==='a'?1:0],x.g==='a'?nb:na,pistol);
    const won=d.rounds[r][0]===x.g;
    if(af.own&&own!==af.own)return;if(af.opp&&them!==af.opp)return;if(af.rres&&(af.rres==='won')!==won)return;
    o.r++;let k=0,died=false,as=false,traded=false;
    rd.ki.forEach((kk,j)=>{const [ki,vi,w,fl,t,ai]=kk,K=P[ki],V=P[vi];
      if(ki===pi&&V&&V.g!==x.g&&!(fl&256)){k++;o.k++;if(fl&1)o.hs++;if(fl&128)o.ok++;if(fl&64)o.tk++;if(fl&32&&false)o.fa++;if(SNIPE.has(w))o.snk=(o.snk||0)+1}
      if(vi===pi){died=true;o.d++;if(fl&128&&K&&K.g!==x.g)o.od++;
        if(K&&K.g!==x.g)traded=rd.ki.slice(j+1).some(z=>z[1]===ki&&P[z[0]]?.g===x.g&&z[4]-t<=5)}
      if(ai===pi&&K&&K.g===x.g){as=true;o.a++;if(fl&32)o.fa++}
    });
    if(k>=2)o['k'+Math.min(k,5)]++;
    if(!died)o.s++;
    if(k||as||!died||traded)o.kast++;
    if(traded)o.td++;
    {const RS=m._rsw||m.demo._rsw;if(RS){o.sw+=RS[r]?.[pi]||0;o.swr++}}
  });
  o.nk=o.k;o.nd=o.d;o.na=o.a;o.nkast=o.kast;
  o.nmk=Math.max(0,o.k-2*o.k2-3*o.k3-4*o.k4-5*o.k5)+4*o.k2+9*o.k3+16*o.k4+25*o.k5;
  return o;
}
/* stats object for a game, honouring side + advanced filters */
function gameStats(g){
  const side=U.af.side||'all';
  if(roundMode())return roundStats(g.m,g.x,side);
  return g.x[side==='all'?'all':side];
}
function filteredGames(sid){
  let G=playerGames(sid);
  if(U.af.mres)G=G.filter(g=>(U.af.mres==='won')===mapWon(g));
  return G.map(g=>({...g,o:gameStats(g)})).filter(g=>g.o&&g.o.r);
}
/* the seven HLTV-style categories, each sub-stat scored against a typical value */
const CATS=[
  ['Firepower',[['Kills per round',o=>o.k/o.r,0.68,2],['Kills per round win',o=>o.rw?o.kw/o.rw:null,1.0,2],['Rounds with a kill',o=>o.rk!=null?o.rk/o.r*100:null,48,1,'%'],['Rounds with a multi-kill',o=>(o.k2+o.k3+o.k4+o.k5)/o.r*100,17,1,'%'],['Damage per round',o=>o.nodmg?null:o.dmg/o.r,75,1],['Net kills per 24 rounds',o=>(o.k-o.d)/o.r*24,0,2,'',1]]],
  ['Entrying',[['Opening attempts',o=>(o.ok+o.od)/o.r*100,20,1,'%'],['Opening deaths',o=>o.od/o.r*100,10,1,'%',0,1],['Deaths traded',o=>o.d?o.td/o.d*100:null,20,1,'%'],['Traded deaths per round',o=>o.td/o.r,0.13,2]]],
  ['Trading',[['Trade kills per round',o=>o.tk/o.r,0.13,2],['Trade kills',o=>o.k?o.tk/o.k*100:null,18,1,'%'],['Assists per round',o=>o.a/o.r,0.13,2],['Flash assists per round',o=>o.fa/o.r,0.03,2]]],
  ['Opening',[['Opening kills per round',o=>o.ok/o.r,0.1,2],['Opening success',o=>o.ok+o.od?o.ok/(o.ok+o.od)*100:null,50,1,'%'],['Opening attempts',o=>(o.ok+o.od)/o.r*100,20,1,'%']]],
  ['Closing',[['Clutches won per 24 rounds',o=>o.cw/o.r*24,0.35,2],['Clutch success',o=>o.ca?o.cw/o.ca*100:null,15,1,'%'],['Last alive',o=>o.ca/o.r*100,18,1,'%'],['Survived rounds',o=>o.s/o.r*100,32,1,'%']]],
  ['Sniping',[['Sniper kills',o=>o.k?(o.snk||0)/o.k*100:null,12,1,'%'],['Sniper kills per round',o=>(o.snk||0)/o.r,0.08,2],['AWP kills per round',o=>(o.awk||0)/o.r,0.07,2]]],
  ['Utility',[['Utility damage per round',o=>o.nodmg?null:o.ud/o.r,5,1],['Flashes thrown per round',o=>o.nodmg?null:o.fl/o.r,0.5,2],['Enemies flashed per round',o=>o.nodmg?null:o.ef/o.r,0.4,2],['Smokes thrown per round',o=>o.nodmg?null:o.sm/o.r,0.4,2],['Molotovs thrown per round',o=>o.nodmg?null:o.mo/o.r,0.3,2],['HE grenades thrown per round',o=>o.nodmg?null:o.he/o.r,0.3,2]]]
];
const subScore=(v,base,isNet,inv)=>v==null?null:Math.max(0,Math.min(100,isNet?50+v*5:inv?100-50*v/base:base?50*v/base:50));
function catScores(o){
  return CATS.map(([name,subs])=>{const sc=subs.map(([,f,b,,,net,inv])=>subScore(f(o),b,net,inv)).filter(v=>v!=null);return [name,sc.length?Math.round(sc.reduce((a,b)=>a+b,0)/sc.length):null]});
}
/* add round-based extras (kills in won rounds, rounds with a kill, sniper/AWP kills) from the round data */
function addExtras(o,G){
  o.rw=0;o.kw=0;o.rk=0;o.awk=0;let snk=0,have=true;
  for(const g of G){const d=g.m.demo,P=d.players,pi=P.indexOf(g.x);if(!d.rd){have=false;continue}
    const side=U.af.side||'all';
    d.rd.forEach((rd,r)=>{const sideA=d.rounds[r][2],my=g.x.g==='a'?sideA:opp(sideA);if(side!=='all'&&my!==side)return;
      const won=d.rounds[r][0]===g.x.g;let k=0;for(const kk of rd.ki)if(kk[0]===pi&&P[kk[1]]&&P[kk[1]].g!==g.x.g&&!(kk[3]&256)){k++;if(SNIPE.has(kk[2]))snk++;if(kk[2]==='awp')o.awk++}
      if(won){o.rw++;o.kw+=k}if(k)o.rk++});}
  if(!roundMode())o.snk=snk;
  if(!have){o.rk=null}
  return o;
}
function playerSummary(sid){const G=filteredGames(sid),o=G.reduce((t,g)=>sumO(t,g.o),zero());if(G.some(g=>g.o.nodmg))o.nodmg=1;return {G,o:addExtras(o,G)}}

function gauge(r,tR,ctR){
  const v=r??0,mn=0.5,mx=1.5,f=Math.max(0,Math.min(1,(v-mn)/(mx-mn))),ang=Math.PI*(1-f),R=58,cx=70,cy=70;
  const lab=v>=1.25?['GREAT','#4fd06a']:v>=1.1?['GOOD','#4fd06a']:v>=0.9?['OKAY','#e8b04a']:['POOR','#ff5d5d'];
  const x=cx+R*Math.cos(ang),y=cy-R*Math.sin(ang);
  return `<div class="gg"><div class="gside"><b class="T">${tR==null?'—':tR.toFixed(2)}</b><small>T rating</small></div>
    <svg viewBox="0 0 140 80" class="gsv"><path d="M12 70 A58 58 0 0 1 128 70" fill="none" stroke="#3a3535" stroke-width="7"/><path d="M12 70 A58 58 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${lab[1]}" stroke-width="7"/>
      <text x="70" y="38" text-anchor="middle" class="gl" fill="${lab[1]}">${lab[0]}</text><text x="70" y="62" text-anchor="middle" class="gv">${r==null?'—':r.toFixed(2)}</text><text x="70" y="76" text-anchor="middle" class="gsub">RATING</text></svg>
    <div class="gside"><b class="CT">${ctR==null?'—':ctR.toFixed(2)}</b><small>CT rating</small></div></div>`;
}
function meter(label,v,fmt,lo,hi,good,poor,invert){
  if(v==null||!isFinite(v))return `<div class="mt2"><b>—</b><span>${label}</span><i class="mtr"></i><small>N/A</small></div>`;
  const p=Math.max(0,Math.min(100,(v-lo)/(hi-lo)*100)),q=invert?(v<=good?'GOOD':v>=poor?'POOR':'OKAY'):(v>=good?'GOOD':v<=poor?'POOR':'OKAY');
  const c=q==='GOOD'?'#4fd06a':q==='POOR'?'#ff5d5d':'#e8b04a',pos=x=>Math.max(0,Math.min(100,(x-lo)/(hi-lo)*100)).toFixed(1);
  const zg=invert?`linear-gradient(90deg,#4fd06a 0 ${pos(good)}%,#e8b04a ${pos(good)}% ${pos(poor)}%,#ff5d5d ${pos(poor)}%)`:`linear-gradient(90deg,#ff5d5d 0 ${pos(poor)}%,#e8b04a ${pos(poor)}% ${pos(good)}%,#4fd06a ${pos(good)}%)`;
  const lo2=invert?good:poor,hi2=invert?poor:good,zs=invert?[['GOOD','#4fd06a',`${fmt(good)} or lower`],['OKAY','#e8b04a',`${fmt(good)} to ${fmt(poor)}`],['POOR','#ff5d5d',`${fmt(poor)} or higher`]]:[['POOR','#ff5d5d',`${fmt(poor)} or lower`],['OKAY','#e8b04a',`${fmt(poor)} to ${fmt(good)}`],['GOOD','#4fd06a',`${fmt(good)} or higher`]];
  const edges=[0,+pos(lo2),+pos(hi2),100],zones=zs.map(([t,col,rng],k)=>`<span class="mz" style="left:${edges[k]}%;width:${Math.max(0,edges[k+1]-edges[k])}%;--zc:${col}" data-tip="${esc(label)}: ${t==='GOOD'?'Good':t==='OKAY'?'Okay':'Poor'}&#10;${esc(rng)}"></span>`).join('');
  return `<div class="mt2"><b>${fmt(v)}</b><span>${label}</span><i class="mtr mtz">${zones}<em style="left:${p}%;background:${c}"></em></i><small style="color:${c}">${q}</small></div>`;
}
function radar(series,size){
  const N=CATS.length,c=size/2,R=c-58,pt=(i,v)=>{const a=-Math.PI/2+i*2*Math.PI/N;return [c+Math.cos(a)*R*v/100,c+Math.sin(a)*R*v/100]};
  let g='';for(const lv of [25,50,75,100])g+=`<polygon points="${CATS.map((_,i)=>pt(i,lv).join(',')).join(' ')}" fill="none" stroke="#3a3535"/>`;
  CATS.forEach((_,i)=>{const [x,y]=pt(i,100);g+=`<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="#3a3535"/>`});
  const hit=CATS.map(([n],i)=>{const [x,y]=pt(i,100),[lx,ly]=pt(i,118);const tip=[n,...series.map(z=>`${z[3]}: ${z[0][i]??'—'} / 100`)].join('\n');return `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="transparent" stroke-width="22" data-tip="${esc(tip)}"/><circle cx="${lx}" cy="${ly+4}" r="18" fill="transparent" data-tip="${esc(tip)}"/>`}).join('');
  for(const [sc,col,fill] of series)g+=`<polygon points="${sc.map((v,i)=>pt(i,v??0).join(',')).join(' ')}" fill="${fill}" stroke="${col}" stroke-width="2"/>`;
  CATS.forEach(([n],i)=>{const [x,y]=pt(i,118);g+=`<text x="${x}" y="${y}" text-anchor="middle" class="rl1">${n}</text><text x="${x}" y="${y+13}" text-anchor="middle" class="rl2">${series[0][0][i]??'—'}</text>`});
  for(const [sc,col] of series)sc.forEach((v,i)=>{const [x,y]=pt(i,v??0);g+=`<circle cx="${x}" cy="${y}" r="3" fill="${col}"/>`});
  return `<svg viewBox="0 0 ${size} ${size}" class="rdr">${g}${hit}</svg>`;
}
function formChart(G){
  const ch=G.slice().reverse(),pts=[];const W=5;
  ch.forEach((g,i)=>{const win=ch.slice(Math.max(0,i-W+1),i+1),o=win.reduce((t,z)=>sumO(t,z.o),zero());pts.push([g.s.date,rating(o,U.eco)??0,g,win.length])});
  if(pts.length<2)return '<p class="empty">Play at least two maps to see form.</p>';
  const w=700,h=220,pl=36,pb=24,mn=Math.min(0.6,...pts.map(p=>p[1]))-0.05,mx=Math.max(1.4,...pts.map(p=>p[1]))+0.05;
  const X=i=>pl+(w-pl-10)*i/(pts.length-1),Y=v=>10+(h-pb-10)*(1-(v-mn)/(mx-mn));
  const grid=[0.6,0.8,1,1.2,1.4,1.6,1.8].filter(v=>v>mn&&v<mx).map(v=>`<line x1="${pl}" x2="${w-10}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v===1?'#6a6363':'#332e2e'}"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end" class="fx">${v.toFixed(2)}</text>`).join('');
  const lbl=pts.map((p,i)=>i===0||i===pts.length-1||i%Math.ceil(pts.length/6)===0?`<text x="${X(i)}" y="${h-6}" text-anchor="${i===0?'start':i===pts.length-1?'end':'middle'}" class="fx">${esc(dmy(p[0]))}</text>`:'').join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="frm">${grid}<polyline fill="none" stroke="#e5484d" stroke-width="2" points="${pts.map((p,i)=>X(i)+','+Y(p[1])).join(' ')}"/>${pts.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p[1])}" r="3" fill="#e5484d" class="fpt"/>`).join('')}${pts.map((p,i)=>{const g=p[2],mr=rating(g.o,U.eco),opp2=g.x.g==='a'?g.s.B:g.s.A,[x1,y1]=mapScore(g.m),me=g.x.g==='a'?x1:y1,th=g.x.g==='a'?y1:x1,half=(w-pl-10)/Math.max(1,pts.length-1)/2;
    const tip=`${dmy(g.s.date)}${g.s.time?' '+g.s.time:''}\nForm: ${rUp(p[1]).toFixed(2)} (last ${p[3]} map${p[3]>1?'s':''})\nThis map: ${mr==null?'—':mr.toFixed(2)}\n${g.m.map} vs ${opp2}, ${me}-${th}`;
    return `<rect x="${X(i)-half}" y="0" width="${half*2}" height="${h-pb}" fill="transparent" data-tip="${esc(tip)}" data-fi="${i}"/>`}).join('')}${lbl}</svg>`;
}
function renderPlayer(sid){
  const el=$('#v-player'),p=PL.players[sid];
  U.pv=U.pv||{tab:'overview'};const f=U.pv,eco=U.eco;
  const any=D.series.some(s=>s.maps.some(m=>m.demo?.players.some(x=>x.sid===sid)));
  if(!p&&!any){el.innerHTML=waitBox('player','#players','players')||'<div class="box"><p class="empty">Unknown player. <a href="#players">Back to players</a></p></div>';return}
  const {G,o}=playerSummary(sid),nm=pName(sid,G[0]?.x.name||[...D.series].flatMap(s=>s.maps).find(m=>m.demo?.players.some(x=>x.sid===sid))?.demo.players.find(x=>x.sid===sid).name);
  const team=G[0]?(G[0].x.g==='a'?G[0].s.A:G[0].s.B):'';
  const tabs=[['overview','Overview'],['matches','Matches'],['career','Career'],['weapons','Weapons'],['utility','Utility'],['clutches','Clutches'],['multikills','Multi-kills'],['opponents','Opponents']];
  document.title=`${pName(sid,p?.name||'Player')} - ${(tabs.find(t=>t[0]===f.tab)||tabs[0])[1]}`;
  /* filter bar (same filters as the sidebar) + advanced filters */
  const gf=U.gf,af=U.af;
  const dd=(scope,k,lab,opts,cur)=>`<label>${lab}<select data-${scope}="${k}">${opts.map(([v,t])=>`<option value="${esc(v)}"${String(cur)===String(v)?' selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
  const BUY=['Pistol','Eco','Semi-eco','Semi-buy','Full buy'].map(b=>[b,b]);
  const fbar=`<div class="fbar adv"><span class="ah">Round filters <small>${G.length} map${G.length===1?'':'s'} in the sidebar filters</small></span>${dd('afs','side','Side',[['all','Both'],['T','Terrorist'],['CT','Counter-Terrorist']],af.side)}${dd('afs','own','Own buy',[['','All'],...BUY],af.own)}${dd('afs','opp','Opponent buy',[['','All'],...BUY],af.opp)}${dd('afs','rres','Round result',[['','All'],['won','Won'],['lost','Lost']],af.rres)}${dd('afs','mres','Map result',[['','All'],['won','Won'],['lost','Lost']],af.mres)}${Object.entries(af).some(([k,v])=>k==='side'?v!=='all':v)?'<button type="button" class="sm" data-act="afclr">Reset</button>':''}</div>
    ${roundMode()?'':''}`;
  /* header */
  const side=k=>{const o2=G.reduce((t,g)=>{const z=roundMode()?roundStats(g.m,g.x,k):g.x[k];return z?sumO(t,z):t},zero());return rating(o2,eco)};
  const R=rating(o,eco),sw=swingPct(o);
  const head=`<div class="ph2"><div class="pphoto">${favBtn('players',sid).replace('class="fav','class="fav pfav')}<div class="pimgw" data-act="pimg" data-id="${esc(sid)}" data-drop-img="${esc(sid)}" title="Click or drop an image to change the picture">${av(sid,150,nm)}<button type="button" class="pup" data-act="pimg" data-id="${esc(sid)}"><svg viewBox="0 0 20 20"><path d="M7 4l1.5-2h3L13 4h3a2 2 0 012 2v9a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zm3 3.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6z" fill="currentColor"/></svg>${p?.img?'Change picture':'Upload picture'}</button>${p?.img?`<button type="button" class="pdel" data-act="pimgx" data-id="${esc(sid)}" title="Remove picture" aria-label="Remove picture">×</button>`:''}</div><div class="pnm"><b class="fitn" title="${esc(nm)}">${esc(nm)}</b>${realOf(sid)?`<span class="preal">${esc(realOf(sid))}</span>`:''}</div>${CLOUD&&claimedBy(sid)?`<span class="clb" title="This player has claimed this profile">${uav(claimedBy(sid),18)}<span><small>Account</small>@${esc(claimedBy(sid).username)}</span></span>`:''}<small></small></div>
    <div class="pstats"><div class="ptop"><span class="mu">${G.length} map${G.length===1?'':'s'}</span></div>${gauge(R,side('T'),side('CT'))}
    <div class="mts">${meter('Round swing',sw,v=>(v>0?'+':'')+v.toFixed(2)+'%',-5,5,1,-1)}${meter('DPR',o.r?(eco&&ecoOK(o)?o.ed:o.d)/o.r:null,v=>v.toFixed(2),0.4,0.9,0.62,0.72,1)}${meter('KAST',o.r?o.kast/o.r*100:null,v=>v.toFixed(1)+'%',50,90,75,65)}
      ${meter('Multi-kill',o.r?(o.nmk??0)/o.r/1.277:null,v=>v.toFixed(2),0.5,1.5,1.1,0.9)}${meter('ADR',o.r&&!o.nodmg?o.dmg/o.r:null,v=>v.toFixed(1),40,110,85,65)}${meter('KPR',o.r?(eco&&ecoOK(o)?o.ek:o.k)/o.r:null,v=>v.toFixed(2),0.4,1.0,0.75,0.6)}</div></div></div>`;
  let body='';
  if(!G.length)body='<div class="box"><p class="empty">No maps with these filters.</p></div>';
  else if(f.tab==='overview'){
    const cats=CATS.map(([name,subs],ci)=>{const sc=catScores(o)[ci][1];
      return `<div class="cat${ci===0?' wide':''}"><div class="cth"><b>${name}</b><span>${sc==null?'—':sc}<small>/100</small></span></div><i class="cbar"><em style="width:${sc??0}%"></em></i>
        <div class="csub">${subs.map(([l,fn,b,dp,u,net,inv])=>{const v=fn(o),s2=subScore(v,b,net,inv);return `<div${inv?' title="Lower is better"':''}><span>${l}</span><b>${v==null?'—':(dp!=null?v.toFixed(dp):v)+(u||'')}</b><i class="sbar"><em style="width:${s2??0}%"></em></i></div>`}).join('')}</div></div>`}).join('');
    /* similar players + compare */
    const me=catScores(o).map(c=>c[1]);
    const others=[];const seen=new Set();for(const s of gl())for(const m of s.maps)for(const x of m.demo?.players||[])if(x.sid!==sid&&!seen.has(x.sid)){seen.add(x.sid);const ps=playerSummaryQuick(x.sid);if(ps)others.push(ps)}
    const sim=others.map(z=>{const d=z.sc.reduce((t,v,i)=>t+Math.abs((v??50)-(me[i]??50)),0)/z.sc.length;return {...z,simv:Math.max(0,Math.round(100-d))}}).sort((a,b)=>b.simv-a.simv).slice(0,8);
    const cmp=sim.find(z=>z.sid===U.cmp);
    const simBox=`<div class="box"><h2>Similar players</h2><div class="simw"><div class="simr">${radar([[me,'#e9e4e2','rgb(233 228 226/.18)',nm],...(cmp?[[cmp.sc,'#e5484d','rgb(229 72 77/.18)',pName(cmp.sid,cmp.name)]]:[])],330)}<div class="sleg"><span><i style="background:#e9e4e2"></i>${esc(nm)}</span>${cmp?`<span><i style="background:#e5484d"></i>${esc(pName(cmp.sid,cmp.name))}</span>`:'<span class="mu">Click a player to compare</span>'}</div></div>
      <div class="siml">${sim.map(z=>`<button type="button" class="simc${U.cmp===z.sid?' on':''}" data-act="cmp" data-id="${esc(z.sid)}">${av(z.sid,34,z.name)}<span><b>${esc(pName(z.sid,z.name))}</b><small>${esc(z.team)}</small></span><span class="sv"><b>${z.simv}%</b><small>Similar</small></span></button>`).join('')||'<p class="mu" style="padding:10px">No other players in this filter yet.</p>'}</div></div></div>`;
    /* teammates */
    const mates=new Map();for(const g of G)for(const x of g.m.demo.players)if(x.g===g.x.g&&x.sid!==sid){const z=mates.get(x.sid)||{sid:x.sid,name:x.name,o:zero()};sumO(z.o,x.all);mates.set(x.sid,z)}
    const mateBox=mates.size?`<div class="box"><h2>Teammates</h2><div class="mates">${[...mates.values()].sort((a,b)=>(rating(b.o)??0)-(rating(a.o)??0)).map(z=>`<a class="mate" href="#player/${esc(z.sid)}">${av(z.sid,64,z.name)}<span>${esc(pName(z.sid,z.name))}</span><small class="rt ${(rating(z.o)??0)>=1.1?'hi':(rating(z.o)??1)<=0.9?'lo':''}">${(rating(z.o)??0).toFixed(2)}</small></a>`).join('')}</div></div>`:'';
    const ed=`<div class="box edit-only"><div class="ed" style="padding:10px"><input id="pn" value="${esc(p?.name||'')}" placeholder="Custom name (blank uses the in-game name)" aria-label="Name"><input id="prn" value="${esc(p?.real||'')}" placeholder="Real name" aria-label="Real name" maxlength="60"><input id="pbd" type="date" value="${esc(p?.born||'')}" aria-label="Birthday" title="Birthday"><button type="button" data-act="pname" data-id="${esc(sid)}">Save</button><button type="button" data-act="pimg" data-id="${esc(sid)}">${p?.img?'Change picture':'Add picture'}</button>${p?.img?`<button type="button" data-act="pimgx" data-id="${esc(sid)}">Remove picture</button>`:''}<span class="mu" style="font-size:12px;flex-basis:100%">SteamID ${esc(sid)} &nbsp; <a href="https://steamcommunity.com/profiles/${esc(sid)}" target="_blank" rel="noopener">Steam profile</a></span></div></div>`;
    body=`<div class="cats">${cats}</div>${simBox}${mateBox}<div class="box"><h2>Form</h2><div class="frw">${formChart(G)}</div></div>${ed}`;
  }else if(f.tab==='matches'){
    let last='',sn=0;const won=G.filter(mapWon).length,r1=G.filter(g=>(rating(g.o,eco)??0)>=1).length;let best=0,cur=0;for(const g of G.slice().reverse()){if((rating(g.o,eco)??0)>=1){cur++;best=Math.max(best,cur)}else cur=0}
    const rows=G.map(g=>{const {s,m,i,x,o:z}=g,me=x.g==='a'?s.A:s.B,them=x.g==='a'?s.B:s.A,[p1,q1]=mapScore(m),my=x.g==='a'?p1:q1,th=x.g==='a'?q1:p1;
      const [sx,sy]=seriesScore(D.series.find(q=>q.id===s.id)),sw2=x.g==='a'?sx-sy:sy-sx,r=rating(z,eco),pm=(eco&&ecoOK(z)?Math.round(z.ek-z.ed):z.k-z.d),gs=last&&last!==s.id;if(last!==s.id)sn++;last=s.id;
      return `<tr data-href="#match/${esc(s.id)}" data-tab="${i}" class="${sn%2?'sg1':'sg2'}${gs?' sgs':''}" style="cursor:pointer"><td class="mu">${esc(dmy(s.date))}</td><td>${esc(me)} <span class="mu">(${my})</span></td><td>${esc(them)} <span class="mu">(${th})</span></td><td class="mu" title="${esc(m.map)}">${esc(mcode(m.map))}</td><td class="n">${eco&&ecoOK(z)?Math.round(z.ek)+' - '+Math.round(z.ed):z.k+' - '+z.d}</td><td class="n ${pm>0?'W':pm<0?'L':'mu'}">${rdS(pm)}</td><td class="n ${sw2>0?'bw':sw2<0?'bl':'bd'}"><span class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r==null?'—':r.toFixed(2)}</span></td></tr>`}).join('');
    body=`<div class="tiles">${[[R?.toFixed(2)??'—','Avg. rating'],[Math.round(won/G.length*100)+'%','Maps won'],[Math.round(r1/G.length*100)+'%','Maps with 1+ rating'],[best,'Best 1+ rating streak']].map(([v,l])=>`<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>
      <div class="box"><h2>Match history for ${esc(nm)}</h2><div class="scroll"><table class="pmh"><thead><tr><th>Date</th><th>Player team</th><th>Opponent</th><th>Map</th><th class="n">${eco?'eK - eD':'K - D'}</th><th class="n">+/-</th><th class="n">Rating</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }else if(f.tab==='career'){
    const per=new Map();for(const g of G){const k=g.s.date.slice(0,7);if(!per.has(k))per.set(k,[]);per.get(k).push(g)}
    const cut=(()=>{const d=new Date();d.setMonth(d.getMonth()-3);return ymd(d)})();
    const cell=list=>{if(!list.length)return '<td class="n mu">—</td>';const z=list.reduce((t,g)=>sumO(t,g.o),zero()),r=rating(z,eco);return `<td class="n"><b class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r.toFixed(2)}</b> <small>(${list.length})</small></td>`};
    const cols=[['All',l=>l],['Tournament',l=>l.filter(g=>evOf(g.s)==='tournament')],['Friendly',l=>l.filter(g=>evOf(g.s)==='friendly')]];
    const mon=k=>{const [y,m]=k.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('en-GB',{month:'long',year:'numeric'})};
    const keys=[...per.keys()].sort().reverse();
    const rows=keys.map(k=>`<tr><td><b>${esc(mon(k))}</b></td>${cols.map(([,fn])=>cell(fn(per.get(k)))).join('')}</tr>`).join('');
    const p3=G.filter(g=>g.s.date>=cut);
    const chartKeys=keys.slice().reverse(),C3=['#77a2ec','#4fd06a','#e8b04a'],maxR=1.6;
    const bars=chartKeys.map(k=>`<div class="cbg"><div class="cbs">${cols.map(([,fn],ci)=>{const l=fn(per.get(k));if(!l.length)return '<i style="height:0"></i>';const r=rating(l.reduce((t,g)=>sumO(t,g.o),zero()),eco)??0;return `<i style="height:${Math.min(100,r/maxR*100)}%;background:${C3[ci]}" title="${esc(cols[ci][0])}: ${r.toFixed(2)}"></i>`}).join('')}</div><span>${esc(mon(k).replace(/ (\d{4})/,' ’$1').replace('’20','’'))}</span></div>`).join('');
    body=`<div class="box"><h2>Career rating for ${esc(nm)}</h2><div class="scroll"><table><thead><tr><th>Period</th>${cols.map(c=>`<th class="n">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows}<tr class="pin"><td><b>Past 3 months</b></td>${cols.map(([,fn])=>cell(fn(p3))).join('')}</tr><tr class="gs"><td><b>Career</b></td>${cols.map(([,fn])=>cell(fn(G))).join('')}</tr></tbody></table></div></div>
      <div class="box"><h2>Career form</h2><div class="cform"><div class="cyax">${[1.6,1.2,0.8,0.4,0].map(v=>`<span>${v.toFixed(2)}</span>`).join('')}</div><div class="cplot"><em style="bottom:${1/maxR*100}%"></em>${bars}</div></div><div class="sleg" style="justify-content:center">${cols.map((c,i)=>`<span><i style="background:${C3[i]}"></i>${c[0]}</span>`).join('')}</div></div>`;
  }else if(f.tab==='weapons'){
    const wk={};for(const g of G)for(const w in g.x.wk||{}){const z=wk[w]||(wk[w]={k:0,hs:0});z.k+=g.x.wk[w].k;z.hs+=g.x.wk[w].hs}
    const list=Object.entries(wk).sort((a,b)=>b[1].k-a[1].k),tot=list.reduce((t,[,z])=>t+z.k,0);
    body=donutBox(list,tot)+`<div class="tiles">${[[o.k,'Total kills'],[o.d,'Deaths'],[o.a,'Assists'],[o.k?(o.dist/o.k).toFixed(1)+' m':'—','Avg. kill distance'],[o.wb,'Wallbang kills'],[o.sk,'Kills through smoke'],[o.ns,'No-scope kills'],[o.bk,'Kills while blind'],[o.kn,'Knife kills'],[o.tkl,'Team kills']].map(([v,l])=>`<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>
      <div class="box"><h2>Kills by weapon</h2><div class="scroll"><table><thead><tr><th>Weapon</th><th class="n">Kills</th><th class="n">Headshots</th><th class="n">HS%</th><th class="n">Share of kills</th></tr></thead><tbody>${list.map(([w,z])=>`<tr><td>${esc(wn(w))}</td><td class="n">${z.k}</td><td class="n">${z.hs}</td><td class="n">${z.k?Math.round(z.hs/z.k*100)+'%':'—'}</td>${pcell(z.k,tot,'')}</tr>`).join('')||'<tr><td colspan="5" class="mu">No weapon data.</td></tr>'}</tbody></table></div></div>`;
  }else if(f.tab==='utility'){
    const nt=x=>x.he+x.fl+x.sm+x.mo+x.de,perm=v=>G.length?(v/G.length).toFixed(1):'—';
    body=o.nodmg?'<div class="box"><p class="empty">Utility needs whole-map data. Turn off the round filters (own buy, opponent buy, round result) to see it.</p></div>':
    `<div class="tiles">${[[nt(o),'Grenades thrown'],[perm(nt(o)),'Grenades per map'],[o.ef,'Enemies flashed'],[o.fa,'Flash assists'],[o.ef?(o.bt/o.ef).toFixed(2)+' s':'—','Avg. blind time'],[o.ud,'Utility damage'],[o.r?f1(o.ud/o.r):'—','Utility damage per round']].map(([v,l])=>`<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>
      <div class="box"><h2>Grenades thrown</h2><div class="scroll"><table><thead><tr><th>Grenade</th><th class="n">Total</th><th class="n">Per map</th><th class="n">Per round</th></tr></thead><tbody>${[['he','HE grenade'],['fl','Flashbang'],['sm','Smoke'],['mo','Molotov / incendiary'],['de','Decoy']].map(([k,l])=>`<tr><td>${l}</td><td class="n">${o[k]}</td><td class="n">${perm(o[k])}</td><td class="n">${o.r?(o[k]/o.r).toFixed(2):'—'}</td></tr>`).join('')}</tbody></table></div></div>`;
  }else if(f.tab==='clutches'){
    /* every clutch, worked out from the kill feed: last one alive on the team against 1 or more */
    const CL=[];
    for(const g of G){const d=g.m.demo;if(!d?.rd?.length)continue;
      for(const c of clutchesOf(d,sid))CL.push({...c,g});}
    const has=G.some(g=>g.m.demo?.rd?.length);
    const won=CL.filter(c=>c.won).length,kills=CL.reduce((t,c)=>t+c.kills,0);
    const best=CL.filter(c=>c.won).reduce((b,c)=>Math.max(b,c.vs),0);
    const tiles=has?[[won,'Clutches won'],[CL.length,'Clutch situations'],[CL.length?Math.round(won/CL.length*100)+'%':'—','Success rate'],[best?'1v'+best:'—','Hardest clutch won'],[CL.filter(c=>!c.died).length,'Survived the round']]
      :[[o.cw,'Clutches won'],[o.ca,'Clutch situations'],[o.ca?Math.round(o.cw/o.ca*100)+'%':'—','Success rate'],[o.c1,'1on1 won'],[o.c2,'1on2 won'],[o.c3+o.c4+o.c5,'1on3+ won']];
    const pc=(w,n)=>n?Math.round(w/n*100)+'%':'—';
    const bySit=[1,2,3,4,5].map(v=>{const l=CL.filter(c=>c.vs===v);return [v,l.length,l.filter(c=>c.won).length]});
    const sitBox=`<div class="box"><h2>By situation</h2><div class="scroll"><table><thead><tr><th>Situation</th><th class="n">Times</th><th class="n">Won</th><th class="n">Win rate</th></tr></thead><tbody>${bySit.map(([v,n,w])=>`<tr class="${n?'':'mu'}"><td><b>1v${v}</b></td><td class="n">${n}</td><td class="n">${w}</td><td class="n">${pc(w,n)}</td></tr>`).join('')}</tbody></table></div></div>`;
    const sideBox=`<div class="box"><h2>By side</h2><div class="scroll"><table><thead><tr><th>Side</th><th class="n">Times</th><th class="n">Won</th><th class="n">Win rate</th></tr></thead><tbody>${[['T','Terrorist'],['CT','Counter-Terrorist']].map(([k,t])=>{const l=CL.filter(c=>c.side===k),w=l.filter(c=>c.won).length;return `<tr><td>${t}</td><td class="n">${l.length}</td><td class="n">${w}</td><td class="n">${pc(w,l.length)}</td></tr>`}).join('')}<tr class="mu"><td>Bomb was planted</td><td class="n">${CL.filter(c=>c.plant).length}</td><td class="n">${CL.filter(c=>c.plant&&c.won).length}</td><td class="n">${pc(CL.filter(c=>c.plant&&c.won).length,CL.filter(c=>c.plant).length)}</td></tr></tbody></table></div></div>`;
    const why={elim:'All enemies killed',bomb:'Bomb exploded',defuse:'Bomb defused',time:'Time ran out'};
    const MD=!!U.clMore,cols=MD?12:6;
    const list=[...CL].reverse().map(c=>{const {s,m,i,x}=c.g,them=x.g==='a'?s.B:s.A,res=`${c.won?`<span class="W">Won</span>`:`<span class="L">Lost</span>`}${MD?`<span class="mu">${c.won?(c.died?', died':', survived'):c.died?'':', saved'}</span>`:''}`;
      return MD?`<tr data-href="#match/${esc(s.id)}" data-tab="${i}" style="cursor:pointer"><td class="mu">${esc(dmy(s.date))}</td><td>${esc(m.map)}</td><td>${esc(them)}</td><td class="n">${c.ri+1}</td><td class="n mu">${c.my} - ${c.th}</td><td><span class="sd ${c.side==='T'?'t':'ct'}">${c.side}</span></td><td><b>1v${c.vs}</b></td><td class="n">${c.kills}</td><td class="mu">${esc(c.wpn.length?[...new Set(c.wpn.map(wn))].join(', '):'—')}</td><td class="mu">${c.plant?'Planted':'—'}</td><td>${res}</td><td class="mu">${esc(why[c.why]||c.why||'')}</td></tr>`
        :`<tr data-href="#match/${esc(s.id)}" data-tab="${i}" style="cursor:pointer"><td class="mu">${esc(dmy(s.date))}</td><td>${esc(m.map)}</td><td class="n">${c.ri+1}</td><td><b>1v${c.vs}</b></td><td class="n">${c.kills}</td><td>${res}</td></tr>`}).join('');
    const head=MD?'<th>Date</th><th>Map</th><th>Opponent</th><th class="n">Round</th><th class="n" title="Score before the round">Score</th><th>Side</th><th>Situation</th><th class="n">Kills</th><th>Weapons</th><th>Bomb</th><th>Result</th><th>How the round ended</th>':'<th>Date</th><th>Map</th><th class="n">Round</th><th>Situation</th><th class="n">Kills</th><th>Result</th>';
    const listBox=has?`<div class="box"><h2><span>Every clutch <small>${CL.length}</small></span><label class="dchk"><input type="checkbox" data-act="clmore"${MD?' checked':''}> More details</label></h2><div class="scroll"><table class="clt"><thead><tr>${head}</tr></thead><tbody>${list||`<tr><td colspan="${cols}" class="mu">No clutch situations with these filters.</td></tr>`}</tbody></table></div></div>`:'';
    const perMap=`<div class="box"><h2>Clutches per map</h2><div class="scroll"><table><thead><tr><th>Date</th><th>Opponent</th><th>Map</th><th class="n">Won</th><th class="n">Situations</th></tr></thead><tbody>${G.map(g=>{const l=CL.filter(c=>c.g===g),w=l.filter(c=>c.won).length,n=has?l.length:g.o.ca,ww=has?w:g.o.cw;return n?`<tr data-href="#match/${esc(g.s.id)}" data-tab="${g.i}" style="cursor:pointer"><td class="mu">${esc(dmy(g.s.date))}</td><td>${esc(g.x.g==='a'?g.s.B:g.s.A)}</td><td>${esc(g.m.map)}</td><td class="n">${ww}</td><td class="n">${n}</td></tr>`:''}).join('')||'<tr><td colspan="5" class="mu">No clutch situations.</td></tr>'}</tbody></table></div></div>`;
    body=`<div class="tiles">${tiles.map(([v,l])=>`<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>${has?`<div class="cgrid">${sitBox}${sideBox}</div>${listBox}`:''}${perMap}`;
  }else if(f.tab==='multikills'){
    const mk=o.k2+o.k3+o.k4+o.k5;
    body=`<div class="tiles">${[[o.k2,'2-kill rounds'],[o.k3,'3-kill rounds'],[o.k4,'4-kill rounds'],[o.k5,'Aces'],[o.r?Math.round(mk/o.r*100)+'%':'—','Rounds with a multi-kill']].map(([v,l])=>`<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>
      <div class="box"><h2>Multi-kills per map</h2><div class="scroll"><table><thead><tr><th>Date</th><th>Opponent</th><th>Map</th><th class="n">2k</th><th class="n">3k</th><th class="n">4k</th><th class="n">5k</th><th class="n">Rating</th></tr></thead><tbody>${G.map(({s,m,i,x,o:z})=>`<tr data-href="#match/${esc(s.id)}" data-tab="${i}" style="cursor:pointer"><td class="mu">${esc(dmy(s.date))}</td><td>${esc(x.g==='a'?s.B:s.A)}</td><td>${esc(m.map)}</td>${['k2','k3','k4','k5'].map(k=>`<td class="n ${z[k]?'':'mu'}">${z[k]}</td>`).join('')}${rcell(z)}</tr>`).join('')}</tbody></table></div></div>`;
  }else{
    const by=new Map();for(const g of G){const t=g.x.g==='a'?g.s.B:g.s.A,k=t.toLowerCase();const z=by.get(k)||{t,n:0,w:0,o:zero()};z.n++;if(mapWon(g))z.w++;sumO(z.o,g.o);by.set(k,z)}
    body=`<div class="box"><h2>Opponents</h2><div class="scroll"><table><thead><tr><th>Opponent</th><th class="n">Maps</th><th class="n">Maps won</th><th class="n">Kills</th><th class="n">Deaths</th><th class="n">+/-</th><th class="n">KAST</th><th class="n">Rating</th></tr></thead><tbody>${[...by.values()].sort((a,b)=>b.n-a.n).map(z=>`<tr><td><a href="${tlink(z.t)}">${esc(z.t)}</a></td><td class="n">${z.n}</td>${pcell(z.w,z.n,'')}<td class="n">${z.o.k}</td><td class="n">${z.o.d}</td><td class="n ${z.o.k>z.o.d?'W':z.o.k<z.o.d?'L':'mu'}">${rdS(z.o.k-z.o.d)}</td><td class="n">${Math.round(z.o.kast/z.o.r*100)}%</td>${rcell(z.o)}</tr>`).join('')}</tbody></table></div></div>`;
  }
  el.innerHTML=head+`<div class="tabs">${tabs.map(([k,l])=>`<button type="button" data-act="ptab" data-v="${k}" class="${f.tab===k?'on':''}">${l}</button>`).join('')}</div>${fbar}${body}`;
}
/* clutch situations for one player in one map: the moment they are the last one alive on their team */
function clutchesOf(d,sid){
  const P=d.players||[],me=P.findIndex(p=>p.sid===sid);if(me<0)return [];
  const g=P[me].g;if(P.filter(p=>p.g===g).length<2)return [];
  const out=[];
  (d.rd||[]).forEach((x,ri)=>{
    const alive=new Set(P.map((_,i)=>i));let cl=null;
    const ki=[...(x.ki||[])].sort((u,v)=>u[4]-v[4]);
    for(const k of ki){
      if(cl&&k[0]===me&&P[k[1]]&&P[k[1]].g!==g){cl.kills++;cl.wpn.push(k[2])}
      alive.delete(k[1]);
      if(!cl&&alive.has(me)){const mine=[...alive].filter(i=>P[i].g===g),them=[...alive].filter(i=>P[i].g!==g);if(mine.length===1&&them.length)cl={ri,vs:them.length,t:k[4],kills:0,wpn:[]}}
    }
    if(!cl)return;
    const r=d.rounds[ri]||[],sa=r[2]||'T',prev=ri?(d.rd[ri-1]?.sc||[0,0]):[0,0];
    cl.won=r[0]===g;cl.why=r[1];cl.side=g==='a'?sa:opp(sa);cl.died=ki.some(k=>k[1]===me&&k[4]>=cl.t);cl.plant=!!x.pl;
    cl.my=g==='a'?prev[0]:prev[1];cl.th=g==='a'?prev[1]:prev[0];out.push(cl);
  });
  return out;
}
/* quick category scores for other players (similar players list) */
function playerSummaryQuick(sid){
  const G=playerGames(sid).map(g=>({...g,o:g.x.all}));if(!G.length)return null;
  const o=addExtras(G.reduce((t,g)=>sumO(t,g.o),zero()),G);
  return {sid,name:G[0].x.name,team:G[0].x.g==='a'?G[0].s.A:G[0].s.B,sc:catScores(o).map(c=>c[1])};
}

const wcG=(a,b)=>a>b?'W':a<b?'L':'';
/* hover text for a two-sided comparison: who leads and by how much */
function diffTip(label,A,B,x,y,f,opt={}){
  if(x==null||y==null)return `${label}\n${A}: ${x==null?'—':f(x)}\n${B}: ${y==null?'—':f(y)}`;
  const d=x-y,lower=opt.lower,lead=d===0?null:((d>0)!==!!lower?A:B),gap=Math.abs(d);
  const fd=opt.pct?gap.toFixed(1)+' percentage points':opt.dp!=null?gap.toFixed(opt.dp):Number.isInteger(gap)?gap:gap.toFixed(2);
  const sa=x+y>0?Math.round(x/(x+y)*100):0,share=!opt.pct&&!opt.noShare&&x+y>0?`\n${A} ${sa}% / ${B} ${100-sa}%`:'';
  const rel=!opt.pct&&Math.min(x,y)>0&&d!==0?` (${Math.round(Math.abs(d)/Math.min(x,y)*100)}% more)`:'';
  return `${label}\n${A}: ${f(x)}\n${B}: ${f(y)}\n${lead?(opt.lower?`${lead}: ${fd} fewer ${label.toLowerCase()}`:`${lead} ahead by ${fd}${rel}`):'Dead even'}${share}`;
}
function renderH2H(){
  const wc=wcG;
  const el=$('#h2h-body'),T=teams();
  if(T.length<2){el.innerHTML='<div class="box"><p class="empty">Add matches between at least two teams to see a head-to-head.</p></div>';return}
  let [a,b]=U.sel;
  if(!T.some(x=>same(x,a))||!T.some(x=>same(x,b))||same(a,b)){
    const c={};for(const s of (sized(D.series).length?sized(D.series):D.series)){const k=[s.A,s.B].sort().join('\u0000');c[k]=(c[k]||0)+1}
    const best=Object.entries(c).sort((x,y)=>y[1]-x[1])[0];[a,b]=best?best[0].split('\u0000'):[T[0],T[1]];U.sel=[a,b];
  }
  a=T.find(x=>same(x,a));b=T.find(x=>same(x,b));
  const list=gl(true).filter(s=>(same(s.A,a)&&same(s.B,b))||(same(s.A,b)&&same(s.B,a))).sort(byDate);
  const A=agg(list,a),B=agg(list,b),sel=(k,v)=>`<select data-h2="${k}" aria-label="Team">${T.map(t=>`<option${t===v?' selected':''}>${esc(t)}</option>`).join('')}</select>`;
  /* per map, from a's point of view */
  const MP=[];for(const s of list)for(const m of s.maps){if(m.ff)continue;const [x,y]=mapScore(m),ia=same(s.A,a);MP.push({s,m,ma:ia?x:y,mb:ia?y:x,wa:ia?'a':'b'})}
  const rA=MP.reduce((t,z)=>t+z.ma,0),rB=MP.reduce((t,z)=>t+z.mb,0),ot=MP.filter(z=>z.m.ao||z.m.bo).length;
  let streak=0,who='';for(const z of MP){const w=z.ma>z.mb?'a':z.mb>z.ma?'b':'';if(!who&&w){who=w;streak=1}else if(w&&w===who)streak++;else if(who)break}
  const lg=(t,cls)=>`<a class="h2t ${cls}" href="${tlink(t)}">${tLogo(t,'blg')}</a>`;
  const ban=`<div class="h2b">
    <div class="h2side">${lg(a,'')}${sel(0,a)}</div>
    <div class="h2mid"><div class="h2big"><b class="${A.s.w>B.s.w?'W':''}">${A.s.w}</b><span>-</span><b class="${B.s.w>A.s.w?'W':''}">${B.s.w}</b></div><small>Series won${A.s.d?`, ${A.s.d} drawn`:''}</small>
      <button type="button" class="sm swp" data-act="swap" title="Swap teams">⇄</button></div>
    <div class="h2side r">${sel(1,b)}${lg(b,'')}</div></div>`;
  if(!list.length){el.innerHTML=ban+'<div class="box"><p class="empty">These two have no matches with the current filters.</p></div>';return}
  const facts=[[MP.length,'Maps played'],[`${A.m.w} - ${B.m.w}`,'Maps won'],[`${rA} - ${rB}`,'Rounds won'],[ot,'Overtimes'],[streak?`${streak} ${esc(who==='a'?a:b)}`:'—','Current streak'],[dmy(list[0].date),'Last met']];
  const tiles=`<div class="tiles t6">${facts.map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;
  /* team totals from demos */
  const tm=name=>{const o=zero();let n=0;for(const z of MP){const d=z.m.demo;if(!d)continue;n++;const g=(same(z.s.A,name)?'a':'b');for(const p of d.players)if(p.g===g)sumO(o,p.all)}return n?o:null};
  const oa=tm(a),ob=tm(b);
  const pc=(w,p)=>p?w/p*100:null;
  const rowsC=[
    ['Maps won',A.m.w,B.m.w,v=>v],
    ['Rounds won',rA,rB,v=>v],
    ['T rounds won',pc(A.T.w,A.T.p),pc(B.T.w,B.T.p),v=>v.toFixed(0)+'%'],
    ['CT rounds won',pc(A.CT.w,A.CT.p),pc(B.CT.w,B.CT.p),v=>v.toFixed(0)+'%'],
    ['Pistol rounds won',A.T.pw+A.CT.pw,B.T.pw+B.CT.pw,v=>v],
    ...(oa&&ob?[
      ['Team rating',rating(oa),rating(ob),v=>v.toFixed(2)],
      ['Kills',oa.k,ob.k,v=>v],
      ['Team damage per round',oa.dmg/(rA+rB||1),ob.dmg/(rA+rB||1),v=>v.toFixed(0)],
      ['First kills',oa.ok,ob.ok,v=>v],
      ['Clutches won',oa.cw,ob.cw,v=>v],
      ['Utility damage',oa.ud,ob.ud,v=>v]]:[])];
  const cmp=`<div class="box"><h2>Comparison</h2><div class="cmpw"><div class="cmph"><b>${esc(a)}</b><b>${esc(b)}</b></div>${rowsC.map(([l,x,y,f])=>{const isPct=/won$/.test(l)&&/^(T|CT) /.test(l),tip=diffTip(l,a,b,x,y,f,{pct:isPct,noShare:/rating|per round/i.test(l)||isPct,dp:/rating/i.test(l)?2:/per round/i.test(l)?0:null});if(x==null&&y==null)return '';const xv=x??0,yv=y??0,t=(xv+yv)||1,pa=xv/t*100;return `<div class="cmpr" data-tip="${esc(tip)}"><b class="${x!=null&&y!=null&&x>y?'W':''}">${x==null?'—':f(x)}</b><div class="cmpb"><span>${l}</span><i><em class="ea" style="width:${pa}%"></em><em class="eb" style="width:${100-pa}%"></em></i></div><b class="${x!=null&&y!=null&&y>x?'W':''}">${y==null?'—':f(y)}</b></div>`}).join('')}</div></div>`;
  /* maps */
  const by=new Map();for(const z of MP){const k=z.m.map;const q=by.get(k)||{n:0,wa:0,wb:0,ra:0,rb:0};q.n++;if(z.ma>z.mb)q.wa++;else if(z.mb>z.ma)q.wb++;q.ra+=z.ma;q.rb+=z.mb;by.set(k,q)}
  const maps=`<div class="box"><h2>Maps</h2><div class="h2m">${[...by].sort((x,y)=>y[1].n-x[1].n).map(([mp,q])=>`<div class="h2mc" data-tip="${esc(`${mp}\n${q.n} map${q.n>1?'s':''} played\nMaps won: ${a} ${q.wa}, ${b} ${q.wb}${q.wa!==q.wb?`\n${q.wa>q.wb?a:b} leads by ${Math.abs(q.wa-q.wb)}`:'\nEven on maps'}\nRounds: ${a} ${q.ra}, ${b} ${q.rb} (${q.ra-q.rb>0?'+':''}${q.ra-q.rb} for ${a})`)}"><div class="h2mn"><b>${esc(mp)}</b><small>${q.n} played</small></div><div class="h2mw"><b class="${q.wa>q.wb?'W':''}">${q.wa}</b><i><em class="ea" style="width:${q.wa+q.wb?q.wa/(q.wa+q.wb)*100:50}%"></em><em class="eb" style="width:${q.wa+q.wb?q.wb/(q.wa+q.wb)*100:50}%"></em></i><b class="${q.wb>q.wa?'W':''}">${q.wb}</b></div><small class="mu">Rounds ${q.ra} - ${q.rb}</small></div>`).join('')}</div></div>`;
  /* players */
  const keepT=name=>(s,m,p)=>same(p.g==='a'?s.A:s.B,name);
  const pa=pAgg(list,U.side,keepT(a)),pb=pAgg(list,U.side,keepT(b));
  const solo=MP.length&&MP.every(z=>(z.m.demo?.ts||z.m.demo?.players.length/2)<=1);
  const players=!solo&&(pa.length||pb.length)?`<div class="box"><h2>Players <span class="ctl"><span class="tg">${[['all','Both'],['T','Terrorist'],['CT','Counter-Terrorist']].map(([v,t])=>`<button type="button" data-act="side" data-v="${v}" class="${U.side===v?'on':''}">${t}</button>`).join('')}</span></span></h2><div class="h2p"><div><h3>${esc(a)}</h3>${scoreboard(pa,false,'Player',true)}</div><div><h3>${esc(b)}</h3>${scoreboard(pb,false,'Player',true)}</div></div></div>`:'';
  /* history grouped by series */
  const hist=`<div class="box"><h2>History <small>${list.length} series</small></h2><div class="scroll"><table class="h2l"><tbody>${MP.map((z,i)=>{const first=!i||MP[i-1].s.id!==z.s.id,gi=[...new Set(MP.slice(0,i+1).map(h=>h.s.id))].length-1;
    return `<tr data-href="#match/${esc(z.s.id)}" data-tab="${z.s.maps.indexOf(z.m)}" style="cursor:pointer" class="${gi%2?'g2':'g1'}"><td class="mu">${esc(dmy(z.s.date))}</td><td class="${z.ma>z.mb?'b':''}">${esc(a)}</td><td class="${z.mb>z.ma?'b':''}">${esc(b)}</td><td class="mu">${first?`${z.s.time?esc(z.s.time):'BO'+z.s.bo} ${esc(EVN[evOf(z.s)])}`:''}</td><td class="mu">${esc(z.m.map)}</td><td class="n"><span class="${wc(z.ma,z.mb)}">${z.ma}</span> - <span class="${wc(z.mb,z.ma)}">${z.mb}</span></td></tr>`}).join('')}</tbody></table></div></div>`;
  el.innerHTML=ban+(list.length?'':`<div class="box"><p class="empty">No maps between these two fit the filters.${szMore()}</p></div>`)+tiles+`<div class="h2g">${cmp}${maps}</div>`+players+hist;
}
const tlink=t=>`#team/${encodeURIComponent(t)}`;
function renderTeam(name){
  document.title=`${name} - Team`;
  const el=$('#v-team'),T=teams(),t=T.find(x=>same(x,name));
  if(!t){el.innerHTML='<div class="box"><p class="empty">No team with that name. <a href="#teams">Back to teams</a></p></div>';return}
  const list=gl(true).filter(s=>(same(s.A,t)||same(s.B,t))&&oppOK(s,t)).sort(byDate),r=agg(list,t);
  const pc=(w,p)=>p?Math.round(w/p*100)+'%':'—';
  const logo=`<div class="tlw">${tLogo(t,'blg',initials(t))}${RO()?'':`<button type="button" class="tup" data-act="timg" data-v="${esc(t)}">${timg(t)?'Change':'Upload'} picture</button>${timg(t)?`<button type="button" class="pdel" data-act="timgx" data-v="${esc(t)}" title="Remove picture" aria-label="Remove picture">×</button>`:''}`}</div>`;
  const head=`<div class="tbn" style="--ha:${hue(t)}">${logo}<div>${U.trn&&same(U.trn,t)&&!RO()?`<form class="trnf" id="trnf"><input name="t" value="${esc(t)}" maxlength="40" required><button type="submit">Save</button><button type="button" data-act="trnx">Cancel</button></form>`:`<h2>${esc(t)} ${favBtn('teams',t)}<button type="button" class="sm edit-only trnb" data-act="trn" data-v="${esc(t)}">Rename team</button></h2>`}<span class="mu">${r.s.n} series played${r.last?`, last on ${esc(fmtD(r.last))}`:''}</span></div></div>`;
  const tiles=`<div class="tiles t6">${[[`${r.s.w}-${r.s.l}${r.s.d?'-'+r.s.d:''}`,'Series won-lost'],[`${r.m.w}-${r.m.l}${r.m.d?'-'+r.m.d:''}`,'Maps won-lost'],[rdS(r.rd),'Round difference'],[pc(r.T.w,r.T.p),'T rounds won'],[pc(r.CT.w,r.CT.p),'CT rounds won'],[pc(r.T.pw+r.CT.pw,r.T.pp+r.CT.pp),'Pistol rounds won']].map(([v,l])=>`<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>`;
  const ps=pAgg(list,'all',(s,m,p)=>same(p.g==='a'?s.A:s.B,t));
  const players=ps.length?`<div class="box"><h2>Players</h2>${scoreboard(ps,false,'Player',true)}</div>`:'';
  const maps={};for(const s of list)for(const m of s.maps)maps[m.map]=(maps[m.map]||0)+1;
  const mrows=Object.entries(maps).sort((a,b)=>b[1]-a[1]).map(([mp,c])=>{const x=agg(list,t,mp);return `<tr><td>${esc(mp)}</td><td class="n">${c}</td><td class="n">${wl(x.m.w,x.m.l,x.m.d)}</td><td class="n">${rdS(x.rd)}</td>${pcell(x.T.w,x.T.p,'T')}${pcell(x.CT.w,x.CT.p,'CT')}</tr>`}).join('');
  const mapsBox=`<div class="box"><h2>Maps</h2><div class="scroll"><table><thead><tr><th>Map</th><th class="n">Played</th><th class="n">Won-lost</th><th class="n">Round diff</th><th class="n T">T rounds</th><th class="n CT">CT rounds</th></tr></thead><tbody>${mrows}</tbody></table></div></div>`;
  const recent=`<div class="box"><h2>Recent matches</h2><div class="scroll"><table><tbody>${list.slice(0,15).map(s=>{const a=same(s.A,t),[x,y]=seriesScore(s),one=s.bo===1&&s.maps[0],sc=one?mapScore(one):[x,y],me=a?sc[0]:sc[1],th=a?sc[1]:sc[0],opp_=a?s.B:s.A;
    return `<tr data-href="#match/${esc(s.id)}" style="cursor:pointer"><td class="mu">${esc(dmy(s.date))}</td><td>vs <a href="${tlink(opp_)}">${esc(opp_)}</a></td><td class="mu">${one?esc(one.map):(s.time?esc(s.time):'BO'+s.bo)}${sLab(s)?' '+esc(sLab(s)):''}</td><td class="n"><span class="${me>th?'W':me<th?'L':''}">${me} - ${th}</span></td></tr>`}).join('')}</tbody></table></div></div>`;
  const opps=new Map();for(const s of list){const o=same(s.A,t)?s.B:s.A;opps.set(o.toLowerCase(),o)}
  const orows=[...opps.values()].map(o=>{const pl=list.filter(s=>same(s.A,o)||same(s.B,o)),x=agg(pl,t);return {o,x}}).sort((a,b)=>b.x.s.n-a.x.s.n).map(({o,x})=>`<tr><td><a href="${tlink(o)}">${esc(o)}</a></td><td class="n">${x.s.n}</td><td class="n">${wl(x.s.w,x.s.l,x.s.d)}</td><td class="n">${wl(x.m.w,x.m.l,x.m.d)}</td><td class="n">${rdS(x.rd)}</td><td><a href="#h2h" data-act="h2hpair" data-a="${esc(t)}" data-b="${esc(o)}">Head-to-head</a></td></tr>`).join('');
  const oppBox=`<div class="box"><h2>Opponents</h2><div class="scroll"><table><thead><tr><th>Team</th><th class="n">Series</th><th class="n">Series won-lost</th><th class="n">Maps won-lost</th><th class="n">Round diff</th><th></th></tr></thead><tbody>${orows}</tbody></table></div></div>`;
  el.innerHTML=head+tiles+players+mapsBox+recent+oppBox;
}
function renderTeams(){
  const l=gl(true),T=teams();
  if(!T.length){$('#t-list').innerHTML='<p class="empty">No teams yet.</p>';return}
  const rows=T.map(t=>[t,agg(l.filter(s=>oppOK(s,t)),t)]).filter(x=>x[1].m.n).sort((x,y)=>(y[1].s.w/y[1].s.n)-(x[1].s.w/x[1].s.n)||y[1].s.n-x[1].s.n).sort((x,y)=>CLOUD&&ME?isFav('teams',y[0])-isFav('teams',x[0]):0).map(([t,r])=>
    `<tr${CLOUD&&isFav('teams',t)?' class="fvr"':''}><td>${CLOUD&&isFav('teams',t)?'<span class="fvm" title="Favourite">★</span>':''}<a class="tln" href="${tlink(t)}">${tLogo(t,'tl')}${esc(t)}</a></td><td class="n">${r.s.n}</td><td class="n">${wl(r.s.w,r.s.l,r.s.d)}</td><td class="n">${PC(r.s.w,r.s.n)}%</td><td class="n">${r.m.n}</td><td class="n">${wl(r.m.w,r.m.l,r.m.d)}</td><td class="n">${PC(r.m.w,r.m.n)}%</td><td class="n">${rdS(r.rd)}</td>${pcell(r.T.w,r.T.p,'T')}${pcell(r.CT.w,r.CT.p,'CT')}${pcell(r.T.pw+r.CT.pw,r.T.pp+r.CT.pp,'')}<td class="n mu">${esc(fmtD(r.last))}</td></tr>`).join('');
  $('#t-list').innerHTML=`<div class="scroll"><table><thead><tr><th>Team</th><th title="Series played" class="n">Series</th><th title="Series won – series lost" class="n">W–L</th><th title="Share of series won" class="n">Win %</th><th title="Maps played" class="n">Maps</th><th title="Maps won – maps lost" class="n">W–L</th><th title="Share of maps won" class="n">Win %</th><th title="Round difference: rounds won minus rounds lost" class="n">Rd</th><th title="Rounds won on the Terrorist side" class="n T">T rounds</th><th title="Rounds won on the Counter-Terrorist side" class="n CT">CT rounds</th><th title="Pistol rounds won" class="n">Pistols</th><th title="Date of the last match" class="n">Last played</th></tr></thead><tbody>${rows||'<tr><td colspan="12" class="empty">No matches with these filters.</td></tr>'}</tbody></table></div>`;
}

/* ================= demo import ================= */
function rosterIndex(){
  const ix=new Map();
  for(const s of D.series)for(const m of s.maps)if(m.demo)for(const p of m.demo.players){const t=p.g==='a'?s.A:s.B,k=t.toLowerCase();if(!ix.has(k))ix.set(k,{name:t,ids:new Set()});ix.get(k).ids.add(p.sid)}
  return ix;
}
function guessTeam(ids,ix){let best=null,bn=0;for(const v of ix.values()){const c=ids.filter(i=>v.ids.has(i)).length;if(c>bn){bn=c;best=v.name}}return bn>=Math.max(2,Math.ceil(ids.length/2))?best:''}
function flipRes(r){
  r.flip=!r.flip;const s=r.res;
  [s.a1,s.b1]=[s.b1,s.a1];[s.a2,s.b2]=[s.b2,s.a2];[s.ao,s.bo]=[s.bo,s.ao];s.st=opp(s.st);
  const fp=x=>x==='a'?'b':x==='b'?'a':x;s.p1=fp(s.p1);s.p2=fp(s.p2);[s.clanA,s.clanB]=[s.clanB,s.clanA];
  s.rounds=s.rounds.map(x=>[fp(x[0]),x[1],opp(x[2])]);for(const p of s.players)p.g=fp(p.g);
  if(s.rd)for(const x of s.rd){x.eq.reverse();x.sc.reverse()}
}
const ids=(r,g)=>r.res.players.filter(p=>p.g===g).map(p=>p.sid);
const overlap=(x,y)=>x.filter(i=>y.includes(i)).length;
function cleanRes(o){
  if(!o||o.app!=='h2h-demo'||!Array.isArray(o.players)||!Array.isArray(o.rounds))return null;
  const d=cleanDemo(o);if(!d||!d.players.length||!d.rounds.length)return null;
  const ab=x=>['a','b'].includes(x)?x:'';
  return {map:String(o.map||'').trim()||'Unknown',mr:Math.max(0,parseInt(o.mr,10)||0),len:Math.max(0,parseInt(o.len,10)||0),tail:Math.max(0,parseInt(o.tail,10)||0),time:/^\d\d:\d\d$/.test(o.time||'')?o.time:'',st:o.st==='CT'?'CT':'T',a1:n(o.a1),b1:n(o.b1),a2:n(o.a2),b2:n(o.b2),ao:n(o.ao),bo:n(o.bo),p1:ab(o.p1),p2:ab(o.p2),
    series:o.series&&o.series.id?{id:String(o.series.id).slice(0,40),bo:[1,3,5].includes(+o.series.bo)?+o.series.bo:1,n:Math.max(1,parseInt(o.series.n,10)||1)}:null,clanA:String(o.clanA||''),clanB:String(o.clanB||''),half:d.half,rounds:d.rounds,rd:d.rd,players:d.players,file:String(o.file||''),date:/^\d{4}-\d\d-\d\d$/.test(o.date)?o.date:''};
}
let worker=null,wbytes=null,mainDP=null,srcURL=null;
async function wasmBytes(){if(!wbytes)wbytes=await (await fetch('data:application/wasm;base64,'+$('#dp-wasm').textContent.trim())).arrayBuffer();return wbytes}
async function parseDemo(buf){
  await needParser();
  const wb=await wasmBytes();
  if(worker!==false){
    try{if(!worker)worker=new Worker(srcURL||(srcURL=URL.createObjectURL(new Blob([$('#dp-src').textContent],{type:'text/javascript'}))));
      return await new Promise((ok,no)=>{worker.onmessage=e=>e.data.ok?ok(e.data.res):no(new Error(e.data.err));worker.onerror=e=>{e.preventDefault();no(new Error('worker'))};worker.postMessage({wasm:wb.slice(0),buf:buf.slice(0)})})}
    catch(e){if(e.message!=='worker')throw e;try{worker.terminate()}catch(x){}worker=false}
  }
  if(!mainDP){(0,eval)($('#dp-src').textContent+';self.__dpRun=runDemo;');mainDP=self.__dpRun}
  return await mainDP(wb.slice(0),buf);
}
/* optional backup folder: one small match file per imported demo */
let BK=null,bkOk=false;
if('showDirectoryPicker' in window)kvGet('bk').then(async h=>{if(!h)return;BK=h;try{bkOk=(await h.queryPermission({mode:'readwrite'}))==='granted'}catch(e){}});
async function chooseBackup(){try{BK=await showDirectoryPicker({mode:'readwrite',id:'ladsastats-matches'});bkOk=true;await kvSet('bk',BK);toast('Match files will be saved to “'+BK.name+'”');render()}catch(e){if(e&&e.name!=='AbortError')toast('This browser can’t save into a folder')}}
async function backupFiles(list,s){
  if(!BK)return 0;
  if(!bkOk){try{bkOk=(await BK.requestPermission({mode:'readwrite'}))==='granted'}catch(e){}}
  if(!bkOk)return 0;let k=0;
  for(const f of list){if(!f.dem)continue;const r=f.res,p=r.a1+r.a2+r.ao,q=r.b1+r.b2+r.bo;
    const name=`${s.date} ${s.A} vs ${s.B} ${r.map} ${p}-${q}.json`.replace(/[^\p{L}\p{N} ._-]+/gu,'_').slice(0,140);
    try{const h=await BK.getFileHandle(name,{create:true}),w=await h.createWritable();await w.write(JSON.stringify({app:'h2h-demo',version:2,...r,teamA:s.A,teamB:s.B}));await w.close();k++}catch(e){bkOk=false}}
  return k;
}
const TMAP={plants:['pl','T'],defuses:['df','CT'],clutch:['cw','both']};
const TSTATS=[{id:'plants',name:'Bomb plants',side:'T'},{id:'defuses',name:'Defuses',side:'CT'},{id:'clutch',name:'Clutches won',side:'both'}];
function demoToMap(r){
  const m={map:niceMap(r.map),mr:r.mr||0,len:r.len||0,st:r.st,a1:r.a1,b1:r.b1,a2:r.a2,b2:r.b2,ao:r.ao,bo:r.bo,p1:r.p1,p2:r.p2,stats:{a:{T:{},CT:{}},b:{T:{},CT:{}}},demo:{rounds:r.rounds,rd:r.rd,half:r.half,file:r.file,players:r.players}};
  for(const st of TSTATS){const b=TMAP[st.id];
    for(const g of ['a','b'])for(const sd of ['T','CT']){if(st.side!=='both'&&st.side!==sd)continue;m.stats[g][sd][st.id]=r.players.filter(p=>p.g===g).reduce((t,p)=>t+(p[sd][b[0]]||0),0)}}
  return m;
}
for(const drop of [$('#drop'),$('#drop2')]){
  const want=drop.dataset.kind==='dem'?{test:n=>!/\.json$/i.test(n)}:/\.json$/i;
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over')});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');const fs=[...e.dataTransfer.files],bad=fs.filter(f=>!want.test(f.name));
    if(bad.length)toast(drop.dataset.kind==='dem'?'Match files go under “Import match files” in the menu':'Demos go under “Import demos” in the menu');addFiles(fs.filter(f=>want.test(f.name)))});
}
$('#dem-in').onchange=e=>{addFiles([...e.target.files]);e.target.value=''};
$('#json-in').onchange=e=>{addFiles([...e.target.files]);e.target.value=''};

/* ================= import: demos sort themselves into matches ================= */
let IMP={files:[],groups:[],busy:false,gn:0};
const fEnd=f=>f.lm+((f.res?.len||0)+(f.res?.tail||0))*1000;
const gFiles=g=>IMP.files.filter(f=>f.res&&f.g===g.id).sort((a,b)=>a.o-b.o);
const sidsOf=(fs,g)=>[...new Set(fs.flatMap(f=>f.res.players.filter(p=>p.g===g).map(p=>p.sid)))];
/* who a team is named after: the players on the first map, so substitutes who come in later are left out */
const serStarters=(s,g)=>{for(const m of s.maps){const l=m.demo?m.demo.players.filter(p=>p.g===g).map(p=>p.sid):[];if(l.length)return [...new Set(l)]}return []};
const serRoster=(s,g)=>[...new Set(s.maps.flatMap(m=>m.demo?m.demo.players.filter(p=>p.g===g).map(p=>p.sid):[]))];
const teamRoster=name=>[...(rosterIndex().get(String(name||'').toLowerCase())?.ids||[])];
const fixBo=s=>{if(s.maps.length>s.bo)s.bo=s.maps.length<=3?3:5};
function alignTo(f,refA,refB){
  if(f.manual||(!refA.length&&!refB.length))return;
  const a=ids(f,'a'),b=ids(f,'b');
  if(overlap(a,refB)+overlap(b,refA)>overlap(a,refA)+overlap(b,refB))flipRes(f);
}
function guessMR(r){
  const x=r.a1+r.a2,y=r.b1+r.b2,t=Math.max(x,y);
  if(x===y)return [8,12,15].includes(t)?t:0;
  return t===9?8:t===13?12:t===16?15:0;
}
function newGroup(f){
  const g={id:++IMP.gn,cid:f.res.series?.id||'',A:'',B:'',named:false,date:ymd(new Date(f.lm)),time:f.res.time||'',bo:0,type:U.lastType??'',event:'',link:'',target:'',picked:false,more:false};
  IMP.groups.push(g);return g;
}
function boOf(g){
  if(g.bo)return g.bo;const fs=gFiles(g).filter(f=>f.inc),k=fs.length;
  const cb=Math.max(0,...fs.map(f=>f.res.series?.bo||0));
  return Math.max(cb,k<=1?1:k<=3?3:5);
}
function setupGroup(g){
  const fs=gFiles(g);if(!fs.length)return;
  if(!g.picked&&!g.target&&g.cid){const ex=D.series.find(s=>s.cid===g.cid);if(ex)g.target=ex.id}
  const t=D.series.find(s=>s.id===g.target);
  let refA=[],refB=[];
  if(t){refA=serRoster(t,'a');refB=serRoster(t,'b');if(!refA.length&&!refB.length){refA=teamRoster(t.A);refB=teamRoster(t.B)}}
  else if(g.named){refA=teamRoster(g.A);refB=teamRoster(g.B)}
  if(!refA.length&&!refB.length){refA=sidsOf([fs[0]],'a');refB=sidsOf([fs[0]],'b')}
  for(const f of fs)alignTo(f,refA,refB);
  if(!g.named){
    const ix=rosterIndex();
    const nm=k=>{const x=(fs.find(f=>f.res.players.some(p=>p.g===k))||fs[0]).res.players.filter(p=>p.g===k),u=[...new Set(x.map(p=>p.sid))];
      const top=x.slice().sort((p,q)=>q.all.k-p.all.k)[0];
      return autoNameFor(u)||guessTeam(u,ix)||(top?pName(top.sid,top.name):'Team '+k.toUpperCase())};
    g.A=nm('a');g.B=nm('b');g.named=true;
    if(!g.picked&&!g.target){
      const ex=D.series.find(s=>s.date===g.date&&s.maps.length<s.bo&&((same(s.A,g.A)&&same(s.B,g.B))||(same(s.A,g.B)&&same(s.B,g.A))));
      if(ex){g.target=ex.id;setupGroup(g)}
    }
  }
}
function sortIntoGroups(){
  const fresh=IMP.files.filter(f=>f.res&&!f.g).sort((a,b)=>a.lm-b.lm);
  for(const f of fresh){
    let g=null;const cid=f.res.series?.id;
    if(cid)g=IMP.groups.find(x=>x.cid===cid);
    if(!g&&!cid){
      const me=[...ids(f,'a'),...ids(f,'b')];
      g=IMP.groups.find(x=>{if(x.cid)return false;const fs=gFiles(x);if(!fs.length)return false;
        const all=[...sidsOf(fs,'a'),...sidsOf(fs,'b')];if(overlap(me,all)<Math.ceil(me.length/2))return false;
        return fs.some(y=>Math.abs(f.lm-fEnd(y))<75*60e3||Math.abs(fEnd(f)-y.lm)<75*60e3)});
    }
    if(!g)g=newGroup(f);
    f.g=g.id;f.o=(f.res.series?.n||0)*1e14+f.lm;
  }
  for(const g of IMP.groups){gFiles(g).forEach((f,i)=>f.o=i);setupGroup(g)}
  IMP.groups=IMP.groups.filter(g=>IMP.files.some(f=>f.res&&f.g===g.id));
}
function afterAdd(){sortIntoGroups()}
/* ---- demos straight from Xplay: plain .dem, or packed as .zip / .gz / .bz2 ---- */
(function(){var Buffer=(function(){class B extends Uint8Array{toString(enc,s,e){s=s||0;e=e==null?this.length:e;var a=this.subarray(s,e);if(enc==="hex")return Array.from(a,function(x){return(x<16?"0":"")+x.toString(16)}).join("");return String.fromCharCode.apply(null,a)}copy(t,ts,ss,se){t.set(this.subarray(ss||0,se==null?this.length:se),ts||0)}}return function(n){return new B(n)}})();
(()=>{var g=(e,t)=>()=>{try{return t||e((t={exports:{}}).exports,t),t.exports}catch(f){throw t=0,f}};var q=g((he,L)=>{var Z=[0,1,3,7,15,31,63,127,255],z=function(e){this.stream=e,this.bitOffset=0,this.curByte=0,this.hasByte=!1};z.prototype._ensureByte=function(){this.hasByte||(this.curByte=this.stream.readByte(),this.hasByte=!0)};z.prototype.read=function(e){for(var t=0;e>0;){this._ensureByte();var f=8-this.bitOffset;if(e>=f)t<<=f,t|=Z[f]&this.curByte,this.hasByte=!1,this.bitOffset=0,e-=f;else{t<<=e;var r=f-e;t|=(this.curByte&Z[e]<<r)>>r,this.bitOffset+=e,e=0}}return t};z.prototype.seek=function(e){var t=e%8,f=(e-t)/8;this.bitOffset=t,this.stream.seek(f),this.hasByte=!1};z.prototype.pi=function(){var e=new Buffer(6),t;for(t=0;t<e.length;t++)e[t]=this.read(8);return e.toString("hex")};L.exports=z});var G=g((pe,Y)=>{var A=function(){};A.prototype.readByte=function(){throw new Error("abstract method readByte() not implemented")};A.prototype.read=function(e,t,f){for(var r=0;r<f;){var a=this.readByte();if(a<0)return r===0?-1:r;e[t++]=a,r++}return r};A.prototype.seek=function(e){throw new Error("abstract method seek() not implemented")};A.prototype.writeByte=function(e){throw new Error("abstract method readByte() not implemented")};A.prototype.write=function(e,t,f){var r;for(r=0;r<f;r++)this.writeByte(e[t++]);return f};A.prototype.flush=function(){};Y.exports=A});var H=g((ve,j)=>{j.exports=(function(){var e=new Uint32Array([0,79764919,159529838,222504665,319059676,398814059,445009330,507990021,638119352,583659535,797628118,726387553,890018660,835552979,1015980042,944750013,1276238704,1221641927,1167319070,1095957929,1595256236,1540665371,1452775106,1381403509,1780037320,1859660671,1671105958,1733955601,2031960084,2111593891,1889500026,1952343757,2552477408,2632100695,2443283854,2506133561,2334638140,2414271883,2191915858,2254759653,3190512472,3135915759,3081330742,3009969537,2905550212,2850959411,2762807018,2691435357,3560074640,3505614887,3719321342,3648080713,3342211916,3287746299,3467911202,3396681109,4063920168,4143685023,4223187782,4286162673,3779000052,3858754371,3904687514,3967668269,881225847,809987520,1023691545,969234094,662832811,591600412,771767749,717299826,311336399,374308984,453813921,533576470,25881363,88864420,134795389,214552010,2023205639,2086057648,1897238633,1976864222,1804852699,1867694188,1645340341,1724971778,1587496639,1516133128,1461550545,1406951526,1302016099,1230646740,1142491917,1087903418,2896545431,2825181984,2770861561,2716262478,3215044683,3143675388,3055782693,3001194130,2326604591,2389456536,2200899649,2280525302,2578013683,2640855108,2418763421,2498394922,3769900519,3832873040,3912640137,3992402750,4088425275,4151408268,4197601365,4277358050,3334271071,3263032808,3476998961,3422541446,3585640067,3514407732,3694837229,3640369242,1762451694,1842216281,1619975040,1682949687,2047383090,2127137669,1938468188,2001449195,1325665622,1271206113,1183200824,1111960463,1543535498,1489069629,1434599652,1363369299,622672798,568075817,748617968,677256519,907627842,853037301,1067152940,995781531,51762726,131386257,177728840,240578815,269590778,349224269,429104020,491947555,4046411278,4126034873,4172115296,4234965207,3794477266,3874110821,3953728444,4016571915,3609705398,3555108353,3735388376,3664026991,3290680682,3236090077,3449943556,3378572211,3174993278,3120533705,3032266256,2961025959,2923101090,2868635157,2813903052,2742672763,2604032198,2683796849,2461293480,2524268063,2284983834,2364738477,2175806836,2238787779,1569362073,1498123566,1409854455,1355396672,1317987909,1246755826,1192025387,1137557660,2072149281,2135122070,1912620623,1992383480,1753615357,1816598090,1627664531,1707420964,295390185,358241886,404320391,483945776,43990325,106832002,186451547,266083308,932423249,861060070,1041341759,986742920,613929101,542559546,756411363,701822548,3316196985,3244833742,3425377559,3370778784,3601682597,3530312978,3744426955,3689838204,3819031489,3881883254,3928223919,4007849240,4037393693,4100235434,4180117107,4259748804,2310601993,2373574846,2151335527,2231098320,2596047829,2659030626,2470359227,2550115596,2947551409,2876312838,2788305887,2733848168,3165939309,3094707162,3040238851,2985771188]),t=function(){var f=4294967295;this.getCRC=function(){return~f>>>0},this.updateCRC=function(r){f=f<<8^e[(f>>>24^r)&255]},this.updateCRCRun=function(r,a){for(;a-- >0;)f=f<<8^e[(f>>>24^r)&255]}};return t})()});var J=g((le,ae)=>{ae.exports={name:"seek-bzip",version:"2.0.0",contributors:["C. Scott Ananian (http://cscott.net)","Eli Skeggs","Kevin Kwok","Rob Landley (http://landley.net)"],description:"a pure-JavaScript Node.JS module for random-access decoding bzip2 data",main:"./lib/index.js",repository:{type:"git",url:"https://github.com/cscott/seek-bzip.git"},license:"MIT",bin:{"seek-bunzip":"./bin/seek-bunzip","seek-table":"./bin/seek-bzip-table"},directories:{test:"test"},dependencies:{commander:"^6.0.0"},devDependencies:{fibers:"^5.0.0",mocha:"^8.1.0"},scripts:{test:"mocha"}}});var fe=g((_e,re)=>{var ie=q(),U=G(),$=H(),ee=J(),P=20,Q=258,V=0,de=1,oe=2,xe=6,be=50,ne="314159265359",ce="177245385090",W=function(e,t){var f=e[t],r;for(r=t;r>0;r--)e[r]=e[r-1];return e[0]=f,f},o={OK:0,LAST_BLOCK:-1,NOT_BZIP_DATA:-2,UNEXPECTED_INPUT_EOF:-3,UNEXPECTED_OUTPUT_EOF:-4,DATA_ERROR:-5,OUT_OF_MEMORY:-6,OBSOLETE_INPUT:-7,END_OF_BLOCK:-8},B={};B[o.LAST_BLOCK]="Bad file checksum";B[o.NOT_BZIP_DATA]="Not bzip data";B[o.UNEXPECTED_INPUT_EOF]="Unexpected input EOF";B[o.UNEXPECTED_OUTPUT_EOF]="Unexpected output EOF";B[o.DATA_ERROR]="Data error";B[o.OUT_OF_MEMORY]="Out of memory";B[o.OBSOLETE_INPUT]="Obsolete (pre 0.9.5) bzip format not supported.";var c=function(e,t){var f=B[e]||"unknown error";t&&(f+=": "+t);var r=new TypeError(f);throw r.errorCode=e,r},u=function(e,t){this.writePos=this.writeCurrent=this.writeCount=0,this._start_bunzip(e,t)};u.prototype._init_block=function(){var e=this._get_next_block();return e?(this.blockCRC=new $,!0):(this.writeCount=-1,!1)};u.prototype._start_bunzip=function(e,t){var f=new Buffer(4);(e.read(f,0,4)!==4||String.fromCharCode(f[0],f[1],f[2])!=="BZh")&&c(o.NOT_BZIP_DATA,"bad magic");var r=f[3]-48;(r<1||r>9)&&c(o.NOT_BZIP_DATA,"level out of range"),this.reader=new ie(e),this.dbufSize=1e5*r,this.nextoutput=0,this.outputStream=t,this.streamCRC=0};u.prototype._get_next_block=function(){var e,t,f,r=this.reader,a=r.pi();if(a===ce)return!1;a!==ne&&c(o.NOT_BZIP_DATA),this.targetBlockCRC=r.read(32)>>>0,this.streamCRC=(this.targetBlockCRC^(this.streamCRC<<1|this.streamCRC>>>31))>>>0,r.read(1)&&c(o.OBSOLETE_INPUT);var d=r.read(24);d>this.dbufSize&&c(o.DATA_ERROR,"initial position out of bounds");var i=r.read(16),x=new Buffer(256),n=0;for(e=0;e<16;e++)if(i&1<<15-e){var h=e*16;for(f=r.read(16),t=0;t<16;t++)f&1<<15-t&&(x[n++]=h+t)}var s=r.read(3);(s<oe||s>xe)&&c(o.DATA_ERROR);var p=r.read(15);p===0&&c(o.DATA_ERROR);var T=new Buffer(256);for(e=0;e<s;e++)T[e]=e;var F=new Buffer(p);for(e=0;e<p;e++){for(t=0;r.read(1);t++)t>=s&&c(o.DATA_ERROR);F[e]=W(T,t)}var _=n+2,I=[],b;for(t=0;t<s;t++){var R=new Buffer(_),m=new Uint16Array(P+1);for(i=r.read(5),e=0;e<_;e++){for(;(i<1||i>P)&&c(o.DATA_ERROR),!!r.read(1);)r.read(1)?i--:i++;R[e]=i}var C,l;for(C=l=R[0],e=1;e<_;e++)R[e]>l?l=R[e]:R[e]<C&&(C=R[e]);b={},I.push(b),b.permute=new Uint16Array(Q),b.limit=new Uint32Array(P+2),b.base=new Uint32Array(P+1),b.minLen=C,b.maxLen=l;var y=0;for(e=C;e<=l;e++)for(m[e]=b.limit[e]=0,i=0;i<_;i++)R[i]===e&&(b.permute[y++]=i);for(e=0;e<_;e++)m[R[e]]++;for(y=i=0,e=C;e<l;e++)y+=m[e],b.limit[e]=y-1,y<<=1,i+=m[e],b.base[e+1]=y-i;b.limit[l+1]=Number.MAX_VALUE,b.limit[l]=y+m[l]-1,b.base[C]=0}var E=new Uint32Array(256);for(e=0;e<256;e++)T[e]=e;var O=0,w=0,M=0,v,k=this.dbuf=new Uint32Array(this.dbufSize);for(_=0;;){for(_--||(_=be-1,M>=p&&c(o.DATA_ERROR),b=I[F[M++]]),e=b.minLen,t=r.read(e);e>b.maxLen&&c(o.DATA_ERROR),!(t<=b.limit[e]);e++)t=t<<1|r.read(1);t-=b.base[e],(t<0||t>=Q)&&c(o.DATA_ERROR);var S=b.permute[t];if(S===V||S===de){O||(O=1,i=0),S===V?i+=O:i+=2*O,O<<=1;continue}if(O)for(O=0,w+i>this.dbufSize&&c(o.DATA_ERROR),v=x[T[0]],E[v]+=i;i--;)k[w++]=v;if(S>n)break;w>=this.dbufSize&&c(o.DATA_ERROR),e=S-1,v=W(T,e),v=x[v],E[v]++,k[w++]=v}for((d<0||d>=w)&&c(o.DATA_ERROR),t=0,e=0;e<256;e++)f=t+E[e],E[e]=t,t=f;for(e=0;e<w;e++)v=k[e]&255,k[E[v]]|=e<<8,E[v]++;var D=0,X=0,K=0;return w&&(D=k[d],X=D&255,D>>=8,K=-1),this.writePos=D,this.writeCurrent=X,this.writeCount=w,this.writeRun=K,!0};u.prototype._read_bunzip=function(e,t){var f,r,a;if(this.writeCount<0)return 0;for(var d=0,i=this.dbuf,x=this.writePos,n=this.writeCurrent,h=this.writeCount,s=this.outputsize,p=this.writeRun;h;){for(h--,r=n,x=i[x],n=x&255,x>>=8,p++===3?(f=n,a=r,n=-1):(f=1,a=n),this.blockCRC.updateCRCRun(a,f);f--;)this.outputStream.writeByte(a),this.nextoutput++;n!=r&&(p=0)}return this.writeCount=h,this.blockCRC.getCRC()!==this.targetBlockCRC&&c(o.DATA_ERROR,"Bad block CRC (got "+this.blockCRC.getCRC().toString(16)+" expected "+this.targetBlockCRC.toString(16)+")"),this.nextoutput};var N=function(e){if("readByte"in e)return e;var t=new U;return t.pos=0,t.readByte=function(){return e[this.pos++]},t.seek=function(f){this.pos=f},t.eof=function(){return this.pos>=e.length},t},te=function(e){var t=new U,f=!0;if(e)if(typeof e=="number")t.buffer=new Buffer(e),f=!1;else{if("writeByte"in e)return e;t.buffer=e,f=!1}else t.buffer=new Buffer(16384);return t.pos=0,t.writeByte=function(r){if(f&&this.pos>=this.buffer.length){var a=new Buffer(this.buffer.length*2);this.buffer.copy(a),this.buffer=a}this.buffer[this.pos++]=r},t.getBuffer=function(){if(this.pos!==this.buffer.length){if(!f)throw new TypeError("outputsize does not match decoded input");var r=new Buffer(this.pos);this.buffer.copy(r,0,0,this.pos),this.buffer=r}return this.buffer},t._coerced=!0,t};u.Err=o;u.decode=function(e,t,f){for(var r=N(e),a=te(t),d=new u(r,a);!("eof"in r&&r.eof());)if(d._init_block())d._read_bunzip();else{var i=d.reader.read(32)>>>0;if(i!==d.streamCRC&&c(o.DATA_ERROR,"Bad stream CRC (got "+d.streamCRC.toString(16)+" expected "+i.toString(16)+")"),f&&"eof"in r&&!r.eof())d._start_bunzip(r,a);else break}if("getBuffer"in a)return a.getBuffer()};u.decodeBlock=function(e,t,f){var r=N(e),a=te(f),d=new u(r,a);d.reader.seek(t);var i=d._get_next_block();if(i&&(d.blockCRC=new $,d.writeCopies=0,d._read_bunzip()),"getBuffer"in a)return a.getBuffer()};u.table=function(e,t,f){var r=new U;r.delegate=N(e),r.pos=0,r.readByte=function(){return this.pos++,this.delegate.readByte()},r.delegate.eof&&(r.eof=r.delegate.eof.bind(r.delegate));var a=new U;a.pos=0,a.writeByte=function(){this.pos++};for(var d=new u(r,a),i=d.dbufSize;!("eof"in r&&r.eof());){var x=r.pos*8+d.reader.bitOffset;if(d.reader.hasByte&&(x-=8),d._init_block()){var n=a.pos;d._read_bunzip(),t(x,a.pos-n)}else{var h=d.reader.read(32);if(f&&"eof"in r&&!r.eof())d._start_bunzip(r,a),console.assert(d.dbufSize===i,"shouldn't change block size within multistream file");else break}}};u.Stream=U;u.version=ee.version;u.license=ee.license;re.exports=u});var se=fe();window.LSbz2=function(e){var t=0,f={readByte:function(){return t<e.length?e[t++]:-1},read:function(x,n,h){var s=Math.min(h,e.length-t);if(s<=0)return-1;for(var p=0;p<s;p++)x[n+p]=e[t+p];return t+=s,s},eof:function(){return t>=e.length},seek:function(x){t=x},pos:function(){return t}},r=new Uint8Array(Math.max(1<<20,e.length*5)),a=0;function d(x){if(a+x>r.length){var n=new Uint8Array(Math.max(r.length*2,a+x));n.set(r.subarray(0,a)),r=n}}var i={writeByte:function(x){a>=r.length&&d(1),r[a++]=x},write:function(x,n,h){d(h);for(var s=0;s<h;s++)r[a++]=x[n+s];return h},flush:function(){}};return se.decode(f,i,!0),r.subarray(0,a)};})();})();
const demName=n=>{n=String(n||'demo').split(/[\\/]/).pop().replace(/\.(gz|bz2|zip)$/i,'');return /\.dem$/i.test(n)?n:n+'.dem'};
async function unpackDemo(file,depth=0){
  const h=new Uint8Array(await file.slice(0,8).arrayBuffer()),tx=String.fromCharCode(...h);
  const lm=file.lastModified||Date.now();
  if(tx.startsWith('PBDEMS2')||tx.startsWith('HL2DEMO'))return [{name:demName(file.name),buf:await file.arrayBuffer(),lm}];
  if(depth>2)throw new Error('Not a demo file');
  const again=async(bytes,name,t)=>unpackDemo(new File([bytes],name,{lastModified:t||lm}),depth+1);
  if(h[0]===0x1f&&h[1]===0x8b){
    if(!('DecompressionStream' in window))throw new Error('This browser can’t unpack .gz files. Update it or unpack the demo first');
    const mt=(h[4]|h[5]<<8|h[6]<<16|h[7]<<24)>>>0;
    const buf=await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return again(buf,file.name.replace(/\.gz$/i,''),mt>1e9?mt*1000:lm);
  }
  if(tx.startsWith('BZh')){await new Promise(r=>setTimeout(r,30));return again(window.LSbz2(new Uint8Array(await file.arrayBuffer())),file.name.replace(/\.bz2$/i,''))}
  if(h[0]===0x50&&h[1]===0x4b&&h[2]===3&&h[3]===4){
    const u=new Uint8Array(await file.arrayBuffer()),dv=new DataView(u.buffer);
    let e=-1;for(let i=u.length-22;i>=Math.max(0,u.length-65558);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
    if(e<0)throw new Error('This zip file looks broken');
    const n=dv.getUint16(e+10,true);let o=dv.getUint32(e+16,true);const ents=[];
    for(let k=0;k<n&&dv.getUint32(o,true)===0x02014b50;k++){
      const meth=dv.getUint16(o+10,true),tm=dv.getUint16(o+12,true),dt=dv.getUint16(o+14,true),cs=dv.getUint32(o+20,true),nl=dv.getUint16(o+28,true),xl=dv.getUint16(o+30,true),cl=dv.getUint16(o+32,true),lo=dv.getUint32(o+42,true);
      const name=new TextDecoder().decode(u.subarray(o+46,o+46+nl));o+=46+nl+xl+cl;
      if(name.endsWith('/')||/(^|\/)(__MACOSX|\.)/.test(name))continue;
      const when=new Date(1980+(dt>>9),((dt>>5)&15)-1,dt&31,tm>>11,(tm>>5)&63,(tm&31)*2).getTime();
      ents.push({name,meth,cs,lo,when})}
    let pick=ents.filter(x=>/\.dem(\.(gz|bz2))?$/i.test(x.name));if(!pick.length)pick=ents;
    const out=[];
    for(const x of pick){
      const ds=x.lo+30+dv.getUint16(x.lo+26,true)+dv.getUint16(x.lo+28,true),raw=u.subarray(ds,ds+x.cs);
      let data;if(x.meth===0)data=raw;
      else if(x.meth===8){if(!('DecompressionStream' in window))throw new Error('This browser can’t unpack .zip files. Update it or unzip the demo first');data=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()}
      else throw new Error('This zip uses a packing method that isn’t supported. Unzip it and drop the .dem');
      try{out.push(...await again(data,x.name.split('/').pop(),isFinite(x.when)?x.when:lm))}catch(err){if(pick.length===1)throw err}
    }
    if(!out.length)throw new Error('No demo inside this zip');
    return out;
  }
  if(tx.startsWith('Rar!')||(h[0]===0x37&&h[1]===0x7a&&h[2]===0xbc))throw new Error('RAR and 7z files can’t be opened here. Unpack it and drop the .dem');
  throw new Error('Not a demo file');
}
async function addFiles(list){
  for(const file of list){
    const f={name:file.name,size:file.size,lm:file.lastModified,status:'read',inc:true};IMP.files.push(f);
    if(!/\.json$/i.test(file.name)){f.status='wait';f.file=file;f.dem=true;continue}
    try{const r=cleanRes(JSON.parse(await file.text()));if(!r)throw 0;if(!r.mr)r.mr=guessMR(r);f.res=r;f.status='done';if(r.date){const [y,m,d]=r.date.split('-').map(Number);f.lm=new Date(y,m-1,d,12).getTime()}}
    catch(e){f.status='err';f.err='Not a LadsaStats match file'}
  }
  afterAdd();renderImport();
  if(IMP.busy)return;IMP.busy=true;
  for(const f of IMP.files){
    if(f.status!=='wait')continue;f.status='read';renderImport();
    try{
      const parts=await unpackDemo(f.file);
      parts.slice(1).forEach(x=>IMP.files.push({name:x.name,size:x.buf.byteLength,lm:x.lm,status:'wait',inc:true,dem:true,file:new File([x.buf],x.name,{lastModified:x.lm})}));
      f.name=parts[0].name;f.lm=parts[0].lm;f.size=parts[0].buf.byteLength;
      const r=await parseDemo(parts[0].buf);
      const est=r.len?new Date(f.lm-((r.len||0)+(r.tail||0))*1000):null;
      const c=cleanRes({...r,app:'h2h-demo',file:f.name,date:ymd(est||new Date(f.lm)),time:est?String(est.getHours()).padStart(2,'0')+':'+String(est.getMinutes()).padStart(2,'0'):''});if(!c)throw new Error('No rounds found in this demo');
      if(!c.mr)c.mr=guessMR(c);
      if(est)f.lm=est.getTime();
      f.res=c;f.status='done';
    }catch(e){f.status='err';f.err=String(e&&e.message||e).replace(/^Error:\s*/,'')}
    f.file=null;afterAdd();renderImport();
  }
  IMP.busy=false;renderImport();
}
const IC={up:'<svg viewBox="0 0 12 12"><path d="M6 10V2M2.5 5.5L6 2l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  down:'<svg viewBox="0 0 12 12"><path d="M6 2v8M2.5 6.5L6 10l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  swap:'<svg viewBox="0 0 14 12"><path d="M1 3.5h11M9 1l3 2.5L9 6M13 8.5H2M5 6L2 8.5 5 11" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  x:'<svg viewBox="0 0 12 12"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  up2:'<svg viewBox="0 0 12 12"><path d="M6 8V1.5M3 4.5L6 1.5l3 3M1.5 10.5h9" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  grip:'<svg viewBox="0 0 8 14"><g fill="currentColor"><circle cx="2" cy="2" r="1.2"/><circle cx="6" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/></g></svg>'};
const ib=(act,ic,tip,extra='')=>`<button type="button" class="ib" data-act="${act}" ${extra} title="${tip}" aria-label="${tip}">${IC[ic]}</button>`;
const scoreHTML=(p,q)=>`<span class="msc"><b class="${p>q?'W':p<q?'L':''}">${p}</b><i>–</i><b class="${q>p?'W':q<p?'L':''}">${q}</b></span>`;
const mrSel=(v,attrs)=>`<select class="mrs" ${attrs} aria-label="Rounds format" title="Rounds format">${[[0,'MR ?'],[8,'MR8'],[12,'MR12'],[15,'MR15']].map(([x,t])=>`<option value="${x}"${(+v||0)===x?' selected':''}>${t}</option>`).join('')}</select>`;
function renderImport(){
  const files=view()[0]==='files';
  $('#drop').hidden=files;$('#drop2').hidden=!files;
  const F=IMP.files,el=$('#imp');
  for(const d of [$('#drop'),$('#drop2')])d.classList.toggle('mini',F.length>0);
  if(!F.length){el.innerHTML='';return}
  const fi=f=>F.indexOf(f);
  const pend=F.filter(f=>f.status!=='done');
  const pendHTML=pend.length?`<div class="ipend">${pend.map(f=>`<div class="ipf ${f.status}">${f.status==='err'?`<span class="err">${esc(f.name)}: ${esc(f.err)}</span>`:`<span class="prog"><i></i></span><span>${esc(f.name)}</span><span class="mu">${f.status==='wait'?'Waiting':'Reading'}</span>`}${ib('irm','x','Remove',`data-f="${fi(f)}"`)}</div>`).join('')}</div>`:'';
  const G=IMP.groups.map(g=>[g,gFiles(g)]).filter(x=>x[1].length);
  const ty=typesAll(),chip=p=>`<span class="chip ${PL.players[p.sid]?'':'new'}" title="${PL.players[p.sid]?'':'New player'}">${av(p.sid,18,p.name)}${esc(pName(p.sid,p.name))}</span>`;
  const uniqP=(fs,k)=>{const seen=new Set();return fs.flatMap(f=>f.res.players.filter(p=>p.g===k)).filter(p=>!seen.has(p.sid)&&seen.add(p.sid))};
  const cards=G.map(([g,fs],k)=>{
    const t=D.series.find(s=>s.id===g.target),A=t?t.A:g.A,B=t?t.B:g.B;
    const cands=[...D.series].sort((a,b)=>{const m=s=>(same(s.A,A)||same(s.B,A)||same(s.A,B)||same(s.B,B))?0:1;return m(a)-m(b)||byDate(a,b)}).slice(0,30);
    const head=`<div class="igh"><h2>${G.length>1?`Match ${k+1}`:'Match'} <small>${fs.length} map${fs.length>1?'s':''}</small></h2>
      <label class="igt"><span>Save to</span><select data-gk="target" data-g="${g.id}"><option value="">A new match</option><optgroup label="Add to an existing match">${cands.map(s=>`<option value="${esc(s.id)}"${s.id===g.target?' selected':''}>${esc(`${s.A} vs ${s.B}, ${dmy(s.date)}, BO${s.bo} (${s.maps.map(m=>m.map).join(', ')||'no maps'})`)}</option>`).join('')}</optgroup></select></label></div>`;
    const fields=t?`<p class="igx">These maps are added after the ${t.maps.length} map${t.maps.length===1?'':'s'} already in <a href="#match/${esc(t.id)}">${esc(t.A)} vs ${esc(t.B)}</a>. You can change the order later with Edit on the match page.</p>`:
      `<div class="igf">
        <input data-gk="A" data-g="${g.id}" list="teams" value="${esc(g.A)}" aria-label="Team 1" autocomplete="off"><span class="vs">vs</span><input data-gk="B" data-g="${g.id}" list="teams" value="${esc(g.B)}" aria-label="Team 2" autocomplete="off">
        <input type="date" data-gk="date" data-g="${g.id}" value="${esc(g.date||today())}" aria-label="Date">
        <input type="time" data-gk="time" data-g="${g.id}" value="${esc(g.time)}" aria-label="Start time" title="Start time">
        <div class="seg">${BOS.map(([v,tx])=>`<label><input type="radio" name="bo${g.id}" value="${v}" data-gk="bo" data-g="${g.id}" ${boOf(g)===v?'checked':''}>${tx}</label>`).join('')}</div>
        <button type="button" class="lnk" data-act="imore" data-g="${g.id}">${g.more?'Fewer details':'More details'}</button>
      </div>${g.more?`<div class="igf"><select data-gk="event" data-g="${g.id}" aria-label="Event type">${[['','Event: from match type'],['tournament','Tournament'],['friendly','Friendly']].map(([v,tx])=>`<option value="${v}"${g.event===v?' selected':''}>${tx}</option>`).join('')}</select><input class="w2" type="url" data-gk="link" data-g="${g.id}" value="${esc(g.link)}" placeholder="Xplay link (https://…)" autocomplete="off"></div>`:''}`;
    const old=t?t.maps.map((m,i)=>{const [p,q]=mapScore(m);return `<div class="mrow lock"><span></span><span class="mno">${i+1}</span><span class="mnm">${esc(m.map)}</span>${scoreHTML(p,q)}<span class="mu">${m.mr?'MR'+m.mr:''}</span><span class="mnote mu">Already in this match</span><span></span></div>`}).join(''):'';
    const n0=t?t.maps.length:0;
    const rows=fs.map((f,i)=>{const r=f.res,p=r.a1+r.a2+r.ao,q=r.b1+r.b2+r.bo,j=fi(f);
      return `<div class="mrow${f.inc?'':' off'}" data-f="${j}"><span class="hdl" title="Drag to change the order or move to another match">${IC.grip}</span><span class="mno">${n0+i+1}</span><span class="mnm">${esc(niceMap(r.map))}</span>${scoreHTML(p,q)}${mrSel(r.mr,`data-ik="mr" data-f="${j}"`)}
        <span class="mnote"><span class="mu">${esc(f.name)}</span></span>
        <span class="macts">${i?ib('iup','up','Move up',`data-f="${j}"`):'<i class="ibx"></i>'}${i<fs.length-1?ib('idn','down','Move down',`data-f="${j}"`):'<i class="ibx"></i>'}${ib('iflip','swap','Swap the two teams on this map',`data-f="${j}"`)}${ib('irm','x','Remove this map',`data-f="${j}"`)}</span></div>`}).join('');
    const pa=uniqP(fs,'a'),pb=uniqP(fs,'b');
    return `<div class="box ig" data-g="${g.id}">${head}${fields}
      <div class="mhead"><span></span><span>#</span><span>Map</span><span class="msch"><b>${esc(A||'Team 1')}</b><i>–</i><b>${esc(B||'Team 2')}</b></span><span>Rounds</span><span></span><span></span></div>
      <div class="mlist" data-dl="${g.id}">${old}${rows}</div>
      <div class="igp"><div><span class="l">${esc(A||'Team 1')}</span><div class="chips">${pa.map(chip).join('')}</div></div><div><span class="l">${esc(B||'Team 2')}</span><div class="chips">${pb.map(chip).join('')}</div></div></div></div>`}).join('');
  const sv=G.reduce((t,[g,fs])=>t+fs.filter(f=>f.inc).length,0),sg=G.filter(([g,fs])=>fs.some(f=>f.inc)).length;
  const newZone=G.length?`<div class="mlist newm" data-dl="new">Drop a map here to make it its own match</div>`:'';
  el.innerHTML=pendHTML+cards+newZone+(G.length?`<div class="bar2"><div class="pv">${sv} map${sv===1?'':'s'}${sg>1?` in ${sg} matches`:''}</div><span class="err" id="ierr"></span><button type="button" data-act="iclear">Clear all</button><button type="button" class="pri" data-act="isave" ${IMP.busy||!sv?'disabled':''}>${IMP.busy?'Reading demos…':sg>1?`Save ${sg} matches`:'Save match'}</button></div>`:'');
}
function moveImp(f,to,pos){
  const old=f.g,og=IMP.groups.find(x=>x.id===old);let g;
  if(to==='new'){g=newGroup(f);if(og)Object.assign(g,{A:og.A,B:og.B,named:true,type:og.type,event:og.event,date:og.date})}
  else g=IMP.groups.find(x=>x.id===+to);
  if(!g)return;
  f.g=g.id;const fs=gFiles(g).filter(x=>x!==f);fs.splice(Math.max(0,Math.min(pos,fs.length)),0,f);fs.forEach((x,i)=>x.o=i);
  if(old!==g.id){if(og)gFiles(og).forEach((x,i)=>x.o=i);f.manual=false;setupGroup(g)}
  IMP.groups=IMP.groups.filter(x=>IMP.files.some(y=>y.res&&y.g===x.id));
  renderImport();
}
function saveImport(){
  const er=m=>{const e=$('#ierr');if(e)e.textContent=m};
  const canon=x=>{x=String(x||'').trim();return teams().find(t=>same(t,x))||x};
  const G=IMP.groups.map(g=>[g,gFiles(g).filter(f=>f.inc)]).filter(x=>x[1].length);
  if(!G.length)return er('No maps to save.');
  for(const [g] of G)if(!D.series.some(s=>s.id===g.target)){
    if(!g.A.trim()||!g.B.trim())return er('Enter both team names.');
    if(same(canon(g.A),canon(g.B)))return er('The two teams in a match need different names.');
  }
  let n=0,np=0,last=null;
  for(const [g,fs] of G){
    let s=D.series.find(x=>x.id===g.target);
    if(s){for(const f of fs){const m=cleanMap(demoToMap(f.res)),i=s.maps.findIndex(x=>!x.demo&&same(x.map,m.map));if(i>-1)s.maps[i]=m;else s.maps.push(m)}
      if(!s.time&&g.time)s.time=g.time;if(g.cid&&!s.cid)s.cid=g.cid;fixBo(s)}
    else{s=cleanSeries({id:uid(),cid:g.cid,event:g.event,time:g.time,date:g.date||today(),type:(()=>{const l=[...new Set(fs.map(f=>{const P=f.res.players;let a=0,b=0;for(const x of P)x.g==='a'?a++:b++;return `${Math.min(a,b)}v${Math.max(a,b)}`}))];return l.length===1&&D.settings.types.some(t=>t.replace(/\s+/g,'').toLowerCase()===l[0])?D.settings.types.find(t=>t.replace(/\s+/g,'').toLowerCase()===l[0]):''})(),bo:boOf(g),A:canon(g.A),B:canon(g.B),An:!!g.An,Bn:!!g.Bn,link:safeUrl((g.link||'').trim()),notes:'',maps:fs.map(f=>demoToMap(f.res))});
      fixBo(s);D.series.push(s);U.lastType=s.type;U.sel=[s.A,s.B]}
    n+=fs.length;np+=notePlayers(fs.flatMap(f=>f.res.players),s.date);last=s;
    backupFiles(fs,s).then(k=>{if(k)toast(`Backed up ${k} match file${k>1?'s':''}`)});
  }
  commit();saveUI();IMP={files:[],groups:[],busy:false,gn:0};
  toast(`Saved ${n} map${n>1?'s':''}${G.length>1?` in ${G.length} matches`:''}${np?` and ${np} new player${np>1?'s':''}`:''}`);
  go(G.length===1?'match/'+last.id:'results');
}
/* drag rows by their handle, inside a list or onto another list */
function dragRows(root,onDrop){
  let drag=null,at=null;
  const clear=()=>{$$('.dropb',root).forEach(x=>x.classList.remove('dropb'));$$('.dropend',root).forEach(x=>x.classList.remove('dropend'))};
  root.addEventListener('pointerdown',e=>{const h=e.target.closest('.hdl');if(h){const r=h.closest('.mrow');if(r)r.draggable=true}});
  root.addEventListener('dragstart',e=>{const r=e.target.closest&&e.target.closest('.mrow[draggable=true]');if(!r)return;drag=r;r.classList.add('dragging');document.body.classList.add('mdrag');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain','map')}catch(x){}});
  root.addEventListener('dragend',()=>{if(drag){drag.classList.remove('dragging');drag.draggable=false}drag=null;clear();document.body.classList.remove('mdrag')});
  root.addEventListener('dragover',e=>{if(!drag)return;const l=e.target.closest('[data-dl]');if(!l)return;e.preventDefault();clear();
    const rows=[...l.querySelectorAll('.mrow[data-f],.mrow[data-i]')].filter(x=>x!==drag);let pos=rows.length;
    for(let i=0;i<rows.length;i++){const b=rows[i].getBoundingClientRect();if(e.clientY<b.top+b.height/2){pos=i;rows[i].classList.add('dropb');break}}
    if(pos===rows.length)l.classList.add('dropend');at=[l.dataset.dl,pos]});
  root.addEventListener('drop',e=>{if(!drag||!at)return;e.preventDefault();const r=drag;clear();onDrop(r,at[0],at[1])});
}
dragRows($('#imp'),(r,to,pos)=>{const f=IMP.files[+r.dataset.f];if(f)moveImp(f,to,pos)});
$('#imp').addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,f=IMP.files[+b.dataset.f],g=IMP.groups.find(x=>x.id===+b.dataset.g);
  if(a==='imore'&&g){g.more=!g.more;renderImport()}
  if(a==='iup'&&f){const fs=gFiles(IMP.groups.find(x=>x.id===f.g));moveImp(f,f.g,fs.indexOf(f)-1)}
  if(a==='idn'&&f){const fs=gFiles(IMP.groups.find(x=>x.id===f.g));moveImp(f,f.g,fs.indexOf(f)+1)}
  if(a==='iflip'&&f&&f.res){flipRes(f);f.manual=true;renderImport()}
  if(a==='irm'&&f){const i=IMP.files.indexOf(f);IMP.files.splice(i,1);IMP.groups=IMP.groups.filter(x=>IMP.files.some(y=>y.res&&y.g===x.id));renderImport();
    if(f.res)toast(`Removed ${niceMap(f.res.map)}`,()=>{IMP.files.splice(i,0,f);if(!IMP.groups.some(x=>x.id===f.g)){f.g=0;sortIntoGroups()}renderImport()})}
  if(a==='iclear'&&!IMP.busy){IMP={files:[],groups:[],busy:false,gn:0};renderImport()}
  if(a==='isave')saveImport();
});
$('#imp').addEventListener('input',e=>{const t=e.target;
  if(t.dataset.ik==='mr'){const f=IMP.files[+t.dataset.f];if(f&&f.res)f.res.mr=+t.value;return}
  const k=t.dataset.gk,g=IMP.groups.find(x=>x.id===+t.dataset.g);if(!k||!g)return;
  if(k==='target'){g.target=t.value;g.picked=true;for(const f of gFiles(g))f.manual=false;setupGroup(g);renderImport();return}
  g[k]=k==='bo'?+t.value:t.value;if(k==='A'||k==='B')g[k+'n']=!!t.value.trim();
  if(k==='A'||k==='B'){const card=t.closest('.ig');const nm=[g.A||'Team 1',g.B||'Team 2'];card.querySelectorAll('.msch b').forEach((x,i)=>x.textContent=nm[i]);card.querySelectorAll('.igp .l').forEach((x,i)=>x.textContent=nm[i])}
});

/* ================= edit a match ================= */
let draft=null,editing=null,ED={pend:[],undo:null};
function startEdit(id){const s=D.series.find(x=>x.id===id);if(!s)return;editing=id;draft=JSON.parse(JSON.stringify(s));draft.moves=[];draft.newp=[];ED={pend:[],undo:null,more:!!s.event};go('add')}
function flipMap(m){
  const fp=x=>x==='a'?'b':x==='b'?'a':x;
  [m.a1,m.b1]=[m.b1,m.a1];[m.a2,m.b2]=[m.b2,m.a2];[m.ao,m.bo]=[m.bo,m.ao];m.st=opp(m.st);m.p1=fp(m.p1);m.p2=fp(m.p2);
  if(m.stats)[m.stats.a,m.stats.b]=[m.stats.b,m.stats.a];
  const d=m.demo;if(d){d.rounds=d.rounds.map(x=>[fp(x[0]),x[1],opp(x[2])]);for(const p of d.players)p.g=fp(p.g);if(d.rd)for(const x of d.rd){x.eq.reverse();x.sc.reverse()}}
}
const draftRoster=g=>[...new Set(draft.maps.flatMap(m=>m.demo?m.demo.players.filter(p=>p.g===g).map(p=>p.sid):[]))];
function renderAdd(){
  const s=D.series.find(x=>x.id===editing);
  if(!s||!draft){$('#af').innerHTML='<div class="box"><p class="empty">Pick a match and press Edit to change it. New matches come from <a href="#import">importing demos</a>.</p></div>';return}
  const d=draft,ty=typesAll();if(d.type&&!ty.includes(d.type))ty.push(d.type);
  const others=[...D.series].filter(x=>x.id!==s.id).sort((a,b)=>{const m=x=>(same(x.A,d.A)||same(x.B,d.A)||same(x.A,d.B)||same(x.B,d.B))?0:1;return m(a)-m(b)||byDate(a,b)}).slice(0,25);
  const mapOpts=m=>{const l=MAPS.includes(m.map)||!m.map?MAPS:[m.map,...MAPS];return `<option value=""${m.map?'':' selected'}>Pick a map</option>`+l.map(x=>`<option${x===m.map?' selected':''}>${esc(x)}</option>`).join('')};
  const rows=d.maps.map((m,i)=>{const [p,q]=mapScore(m);
    if(m.ff)return `<div class="mrow ffrow" data-i="${i}"><span class="hdl" title="Drag to change the order">${IC.grip}</span><span class="mno">${i+1}</span>
      <select class="mmap" data-mk="map" data-i="${i}" aria-label="Map">${mapOpts(m).replace('>Pick a map<','>No map picked<')}</select>
      <span class="msc ffw"><select data-mk="ff" data-i="${i}" aria-label="Who won by forfeit"><option value="a"${m.ff==='a'?' selected':''}>${esc(d.A||'Team 1')} wins</option><option value="b"${m.ff==='b'?' selected':''}>${esc(d.B||'Team 2')} wins</option></select></span>
      <span></span><span class="mnote"><span class="ffk">Forfeit</span></span>
      <span class="macts">${i?ib('eup','up','Move up',`data-i="${i}"`):'<i class="ibx"></i>'}${i<d.maps.length-1?ib('edn','down','Move down',`data-i="${i}"`):'<i class="ibx"></i>'}${ib('erm','x','Remove this map',`data-i="${i}"`)}</span></div>`;
    return `<div class="mrow" data-i="${i}"><span class="hdl" title="Drag to change the order">${IC.grip}</span><span class="mno">${i+1}</span>
      <select class="mmap" data-mk="map" data-i="${i}" aria-label="Map">${mapOpts(m)}</select>
      ${m.demo?scoreHTML(p,q):`<span class="msc in"><input type="number" min="0" max="99" inputmode="numeric" data-mk="sa" data-i="${i}" value="${p}" aria-label="${esc(d.A)} rounds"><i>–</i><input type="number" min="0" max="99" inputmode="numeric" data-mk="sb" data-i="${i}" value="${q}" aria-label="${esc(d.B)} rounds"></span>`}
      ${mrSel(m.mr,`data-mk="mr" data-i="${i}"`)}
      <span class="mnote">${m.demo?`<span class="dmk">Demo</span>`:'<span class="mu" title="No demo, so only the score is saved">Score only</span>'}</span>
      <span class="macts">${i?ib('eup','up','Move up',`data-i="${i}"`):'<i class="ibx"></i>'}${i<d.maps.length-1?ib('edn','down','Move down',`data-i="${i}"`):'<i class="ibx"></i>'}${ib('eflip','swap','Swap the two teams on this map',`data-i="${i}"`)}${ib('erep','up2',m.demo?'Replace the demo':'Upload the demo for this map',`data-i="${i}"`)}
        <select class="mmv" data-mk="move" data-i="${i}" aria-label="Move to another match" title="Move to another match"><option value="">Move…</option><option value="new">To a new match</option>${others.map(x=>`<option value="${esc(x.id)}">To ${esc(`${x.A} vs ${x.B}, ${dmy(x.date)}`)}</option>`).join('')}</select>
        ${ib('erm','x','Remove this map',`data-i="${i}"`)}</span>${m.demo?`<span class="dfl" title="${esc(m.demo.file||'')}">${m.demo.file?esc(m.demo.file):'Demo file name wasn’t saved for this map'}</span>`:''}<span class="mlr"><input class="mtm" type="time" data-mk="t" data-i="${i}" value="${esc(m.t||'')}" aria-label="Map start time" data-tip="When this map started"><input class="mlk" type="url" data-mk="link" data-i="${i}" value="${esc(m.link||'')}" placeholder="Xplay link for ${esc(m.map||'this map')}" autocomplete="off" aria-label="Xplay link for this map"></span></div>`}).join('');
  const pend=ED.pend.map(p=>`<div class="mrow lock"><span></span><span></span><span class="mnm">${esc(p.name)}</span><span></span><span></span><span class="mnote">${p.err?`<span class="err">${esc(p.err)}</span>`:'<span class="prog"><i></i></span> <span class="mu">Reading</span>'}</span><span class="macts">${p.err?ib('epx','x','Hide',`data-p="${ED.pend.indexOf(p)}"`):''}</span></div>`).join('');
  const nM=d.maps.length,bo=+d.bo;
  $('#af').innerHTML=`<div class="box"><h2>Edit match <small><a href="#match/${esc(s.id)}">Back to the match</a></small></h2><div class="fg">
    <div><label class="l" for="a-A">Team 1${d.An?' <button type="button" class="lnk" data-act="eauto" data-k="A">Use automatic name</button>':''}</label><input id="a-A" list="teams" data-h="A" value="${esc(d.A)}" autocomplete="off"></div>
    <div><label class="l" for="a-B">Team 2${d.Bn?' <button type="button" class="lnk" data-act="eauto" data-k="B">Use automatic name</button>':''}</label><input id="a-B" list="teams" data-h="B" value="${esc(d.B)}" autocomplete="off"></div>
    <div><label class="l" for="a-date">Date</label><input id="a-date" type="date" data-h="date" value="${esc(d.date)}"></div>
    <div><label class="l" for="a-time">Start time</label><input id="a-time" type="time" data-h="time" value="${esc(d.time||'')}"></div>
    <div><label class="l" for="a-type">Game size</label><select id="a-type" data-h="type"><option value="">From the demos${(()=>{const l=sLab({...d,type:''});return l?' ('+esc(l)+')':''})()}</option>${D.settings.types.map(t=>`<option${t===d.type?' selected':''}>${esc(t)}</option>`).join('')}${d.type&&!D.settings.types.includes(d.type)?`<option selected>${esc(d.type)}</option>`:''}</select></div>
    <div><span class="l">Format</span><div class="seg" role="radiogroup">${BOS.map(([v,t])=>`<label><input type="radio" name="bo" value="${v}" data-h="bo"${d.bo==v?' checked':''}>${t}</label>`).join('')}</div></div>
    <div class="w2"><label class="l" for="a-notes">Information</label><textarea id="a-notes" data-h="notes" data-mention rows="3" placeholder="For example: Played on LAN at Henry’s place. Tias had a broken mouse in map 2.">${esc(d.notes)}</textarea></div>
    <div class="w2"><label class="l" for="a-link">Xplay link for the whole series</label><input id="a-link" type="url" data-h="link" value="${esc(d.link)}" placeholder="https://xplay.com/…" autocomplete="off"></div>
    ${ED.more?`<div><label class="l" for="a-ev">Event type</label><select id="a-ev" data-h="event">${[['','From match type'],['tournament','Tournament'],['friendly','Friendly']].map(([v,t])=>`<option value="${v}"${(d.event||'')===v?' selected':''}>${t}</option>`).join('')}</select></div>`:`<div class="w2"><button type="button" class="lnk" data-act="emore">Event type</button></div>`}
  </div></div>
  <div class="box"><h2>Maps <small>${nM} map${nM===1?'':'s'}</small></h2>
    <div class="mhead"><span></span><span>#</span><span>Map</span><span class="msch"><b>${esc(d.A||'Team 1')}</b><i>–</i><b>${esc(d.B||'Team 2')}</b></span><span>Rounds</span><span></span><span></span></div>
    <div class="mlist" data-dl="ed">${rows}${pend}${nM?'':'<p class="empty">No maps. Add one below, or delete the match.</p>'}</div>
    <div class="eadd"><label class="drop mini" id="ed-drop" for="ed-in"><b>Add maps from demos</b><span class="mu">Drop demos or Xplay downloads here, or click to choose</span></label><button type="button" data-act="eadd">Add a map without a demo</button><button type="button" data-act="eaddff">Add a forfeit map</button></div>
    ${ED.undo?`<div class="undo">${esc(ED.undo.msg)} <button type="button" class="lnk" data-act="eundo">Undo</button></div>`:''}
    ${d.moves.length?`<div class="undo mu">When you save: ${d.moves.map(x=>`${esc(x.m.map)} moves ${x.to==='new'?'to a new match':`to ${esc((D.series.find(y=>y.id===x.to)||{}).A||'')} vs ${esc((D.series.find(y=>y.id===x.to)||{}).B||'')}`}`).join(', ')}</div>`:''}
  </div>
  <div class="bar2"><button type="button" class="dang" data-act="del" data-id="${esc(s.id)}">Delete match</button><div class="pv">${esc(d.A||'Team 1')} vs ${esc(d.B||'Team 2')}</div><span class="err" id="err"></span><button type="button" data-act="cancel">Cancel</button><button type="submit" class="pri"${ED.pend.some(p=>!p.err)?' disabled':''}>Save changes</button></div>`;
}
async function edFiles(list,rep){
  const ex=[];
  for(const file of list){if(/\.json$/i.test(file.name)){ex.push(file);continue}
    const p={name:file.name,err:''};ED.pend.push(p);renderAdd();
    try{for(const x of await unpackDemo(file))ex.push(new File([x.buf],x.name,{lastModified:x.lm}))}catch(e){p.err=String(e&&e.message||e).replace(/^Error:\s*/,'');renderAdd();continue}
    ED.pend.splice(ED.pend.indexOf(p),1)}
  list=rep!=null?ex.slice(0,1):ex;
  for(const file of list){
    const p={name:file.name,err:''};ED.pend.push(p);renderAdd();
    try{
      let r;
      if(/\.json$/i.test(file.name)){r=cleanRes(JSON.parse(await file.text()));if(!r)throw new Error('Not a LadsaStats match file')}
      else if(/\.dem$/i.test(file.name)){const x=await parseDemo(await file.arrayBuffer());r=cleanRes({...x,app:'h2h-demo',file:file.name});if(!r)throw new Error('No rounds found in this demo')}
      else throw new Error('Not a .dem file');
      if(!draft)return;
      if(!r.mr)r.mr=guessMR(r);
      const f={res:r};let refA=draftRoster('a'),refB=draftRoster('b');
      if(!refA.length&&!refB.length){refA=teamRoster(draft.A);refB=teamRoster(draft.B)}
      alignTo(f,refA,refB);
      const m=cleanMap(demoToMap(r));draft.newp.push(...r.players);
      if(rep!=null&&draft.maps[rep]){m.mr=m.mr||draft.maps[rep].mr;draft.maps[rep]=m}
      else{const i=draft.maps.findIndex(x=>!x.demo&&same(x.map,m.map));if(i>-1)draft.maps[i]=m;else draft.maps.push(m)}
      ED.pend.splice(ED.pend.indexOf(p),1);
    }catch(e){p.err=file.name.endsWith('.dem')||file.name.endsWith('.json')?String(e&&e.message||e).replace(/^Error:\s*/,''):'Not a .dem file'}
    renderAdd();
  }
}
let edRep=null;
$('#ed-in').onchange=e=>{const fs=[...e.target.files];e.target.value='';const r=edRep;edRep=null;edFiles(r!=null?fs.slice(0,1):fs,r)};
dragRows($('#af'),(r,to,pos)=>{if(!draft||to!=='ed')return;const i=+r.dataset.i,[m]=draft.maps.splice(i,1);draft.maps.splice(pos,0,m);renderAdd()});
$('#af').addEventListener('dragover',e=>{const z=e.target.closest('#ed-drop');if(z&&e.dataTransfer.types.includes('Files')){e.preventDefault();z.classList.add('over')}});
$('#af').addEventListener('dragleave',e=>{const z=e.target.closest('#ed-drop');if(z)z.classList.remove('over')});
$('#af').addEventListener('drop',e=>{const z=e.target.closest('#ed-drop');if(!z||!e.dataTransfer.files.length)return;e.preventDefault();z.classList.remove('over');edFiles([...e.dataTransfer.files])});
$('#af').addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b||!draft)return;const a=b.dataset.act,i=+b.dataset.i,M=draft.maps;
  const mv=(j)=>{const [m]=M.splice(i,1);M.splice(j,0,m);renderAdd()};
  if(a==='eup')mv(i-1);
  if(a==='edn')mv(i+1);
  if(a==='eauto'){const k=b.dataset.k;draft[k+'n']=false;draft[k]=autoNameFor(serStarters(draft,k==='A'?'a':'b'))||draft[k];renderAdd();return}
  if(a==='eflip'){flipMap(M[i]);renderAdd()}
  if(a==='erep'){edRep=i;$('#ed-in').click()}
  if(a==='erm'){const [m]=M.splice(i,1);ED.undo={msg:`Removed ${m.map||'a map'}.`,fn:()=>M.splice(i,0,m)};renderAdd()}
  if(a==='eundo'&&ED.undo){ED.undo.fn();ED.undo=null;renderAdd()}
  if(a==='eaddff'){const [x,y]=seriesScore({maps:M});M.push({map:'',mr:0,len:0,st:'T',a1:0,b1:0,a2:0,b2:0,ao:0,bo:0,p1:'',p2:'',ff:x>=y?'a':'b',stats:{a:{T:{},CT:{}},b:{T:{},CT:{}}}});renderAdd();return}
  if(a==='eadd'){M.push({map:'',mr:M[0]?.mr||0,len:0,st:'T',a1:0,b1:0,a2:0,b2:0,ao:0,bo:0,p1:'',p2:'',stats:{a:{T:{},CT:{}},b:{T:{},CT:{}}}});renderAdd();const l=$$('#af .mmap');l[l.length-1]?.focus()}
  if(a==='emore'){ED.more=true;renderAdd()}
  if(a==='epx'){ED.pend.splice(+b.dataset.p,1);renderAdd()}
});
$('#af').addEventListener('input',e=>{
  const t=e.target,d=draft;if(!d)return;
  if(t.dataset.h){d[t.dataset.h]=t.dataset.h==='bo'?+t.value:t.value;if(t.dataset.h==='A'||t.dataset.h==='B')d[t.dataset.h+'n']=!!t.value.trim();if(t.dataset.h==='bo')renderAdd();else if(t.dataset.h==='A'||t.dataset.h==='B'){const nm=$$('#af .msch b');if(nm.length)nm[t.dataset.h==='A'?0:1].textContent=t.value||(t.dataset.h==='A'?'Team 1':'Team 2')}}
  else if(t.dataset.mk){const i=+t.dataset.i,m=d.maps[i],k=t.dataset.mk;if(!m)return;
    if(k==='map')m.map=t.value;
    if(k==='ff')m.ff=t.value==='b'?'b':'a';
    if(k==='link')m.link=t.value.trim();
    if(k==='t'){if(/^\d\d:\d\d$/.test(t.value))m.t=t.value;else delete m.t}
    if(k==='mr')m.mr=+t.value;
    if(k==='sa'||k==='sb'){const v=Math.max(0,parseInt(t.value,10)||0);if(k==='sa'){m.a1=v;m.a2=0;m.ao=0}else{m.b1=v;m.b2=0;m.bo=0}}
    if(k==='move'&&t.value){const to=t.value,[mm]=d.maps.splice(i,1);d.moves.push({m:mm,to});ED.undo={msg:`${mm.map||'The map'} will move when you save.`,fn:()=>{const j=d.moves.findIndex(x=>x.m===mm);if(j>-1)d.moves.splice(j,1);d.maps.splice(i,0,mm)}};renderAdd()}
  }
  const er=$('#err');if(er)er.textContent='';
});
$('#af').addEventListener('submit',e=>{
  e.preventDefault();const d=draft;if(!d)return;
  const canon=x=>{x=String(x).trim();return teams().find(t=>same(t,x))||x};
  const cur=D.series.find(x=>x.id===editing),A=d.An?canon(d.A):(String(d.A||'').trim()||cur?.A||''),B=d.Bn?canon(d.B):(String(d.B||'').trim()||cur?.B||''),ms=d.maps;
  let er='';const nameless=ms.findIndex(m=>!m.map&&!m.ff);
  if(!A||!B)er='Enter both teams.';else if(same(A,B))er='Pick two different teams.';
  else if(!d.date)er='Enter the date.';else if(!ms.length)er='A match needs at least one map. Use Delete match to remove the whole match.';
  else if(nameless>-1)er=`Pick the map for map ${nameless+1}.`;
  else if(String(d.link||'').trim()&&!safeUrl(String(d.link).trim()))er='The series link should start with https://';
  else if(ms.some(m=>m.link&&!safeUrl(m.link))){const k=ms.findIndex(m=>m.link&&!safeUrl(m.link));er=`The Xplay link for map ${k+1} should start with https://`}
  if(er){$('#err').textContent=er;return}
  const s=cleanSeries({...d,A,B,link:String(d.link||'').trim(),notes:String(d.notes||'').trim(),maps:ms});fixBo(s);if(s.maps[0]?.t)s.time=s.maps[0].t;
  const i=D.series.findIndex(x=>x.id===editing);if(i>-1)D.series[i]=s;
  const nw=d.moves.filter(x=>x.to==='new').map(x=>x.m);
  if(nw.length){const ns=cleanSeries({...s,id:uid(),cid:'',link:'',notes:'',bo:nw.length>3?5:nw.length>1?3:1,maps:nw});D.series.push(ns)}
  for(const x of d.moves){if(x.to==='new')continue;const t=D.series.find(y=>y.id===x.to);if(!t)continue;
    if(same(t.A,s.B)&&same(t.B,s.A))flipMap(x.m);t.maps.push(cleanMap(x.m));fixBo(t)}
  if(d.newp.length)notePlayers(d.newp,s.date);
  U.sel=[A,B];saveUI();commit();toast(d.moves.length?`Match updated, ${d.moves.length} map${d.moves.length>1?'s':''} moved`:'Match updated');editing=null;draft=null;go('match/'+s.id);
});

/* ================= settings ================= */
function typesBox(){
  const T=D.settings.types;
  return `<div class="box tybox"><h2>Game sizes</h2>
    <div class="rows">${T.map((t,i)=>`<div class="row"><span class="tyn">${i+1}</span><input value="${esc(t)}" data-type="${i}" aria-label="Game size"><button type="button" class="ib" data-act="typeup" data-i="${i}" title="Move up"${i?'':' disabled'}>${IC.up}</button><button type="button" class="ib" data-act="typedn" data-i="${i}" title="Move down"${i<T.length-1?'':' disabled'}>${IC.down}</button><button type="button" class="sm" data-act="rmtype" data-i="${i}">Remove</button></div>`).join('')}
    <div class="row"><span class="tyn"></span><input id="nt" aria-label="New game size"><button type="button" class="sm" data-act="addtype">Add</button></div></div></div>`;
}
function renderSettings(){
  const st=D.settings;
  const fileRow=(S,what)=>FS?`<div style="padding:8px 10px 0"><b>${what}</b> <small>${S.fh?`saving to ${esc(S.fh.name)}${S.st==='need'?' (needs reconnecting)':''}`:'not saved to a file yet'}</small></div>
    <div class="btns" style="padding-top:6px">${S.fh&&S.st==='need'?`<button type="button" class="pri" data-act="rec" data-s="${S.key}">Reconnect</button>`:''}<button type="button" ${S.fh?'':'class="pri"'} data-act="choose" data-s="${S.key}">${S.fh?'Save to a new file':'Choose '+esc(S.name)}</button><button type="button" data-act="open" data-s="${S.key}">Open file</button></div>`:'';
  $('#set').innerHTML=typesBox()+`
  <div class="box"><h2>Save files</h2>${FS?'<p>Matches and players are saved to two files. Keep them together, for example next to this page or in a synced Google Drive folder. Every change is written straight away.</p>':'<p>This browser can’t save straight to files, so data is kept in this browser. Use the export buttons as backups. Chrome or Edge can save to files.</p>'}
    ${fileRow(SD,'Matches')}${fileRow(SP,'Players')}
    <p style="padding-top:4px">Backups: export makes a copy; import adds what’s missing without removing anything.</p>
    <div class="btns"><button type="button" data-act="exp" data-s="fh">Export matches</button><button type="button" data-act="exp" data-s="ph">Export players</button><button type="button" data-act="impj">Import a backup</button><button type="button" data-act="wipe">Delete all matches</button></div></div>
  <div class="box"><h2>Match file backups</h2><p>${'showDirectoryPicker' in window?(BK?`Every imported demo is also saved as a small match file in “${esc(BK.name)}”. If you ever lose your save file, use Import match files in the menu to rebuild everything.`:'Pick a folder and every imported demo is also saved there as a small match file (about 15 KB), so you can delete the demo and still rebuild everything later.'):'This browser can’t save into a folder. Chrome or Edge can.'}</p>${'showDirectoryPicker' in window?`<div class="btns"><button type="button" ${BK?'':'class="pri"'} data-act="bkdir">${BK?'Change folder':'Choose backup folder'}</button>${BK?'<button type="button" data-act="bkoff">Stop backing up</button>':''}</div>`:''}</div>
`;
}
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.type!=null){const i=+t.dataset.type,old=D.settings.types[i],nw=t.value.trim();
    if(!nw||(nw!==old&&D.settings.types.includes(nw))){t.value=old;return}
    D.settings.types[i]=nw;for(const s of D.series)if(s.type===old)s.type=nw;if(U.lastType===old)U.lastType=nw;commit();toast('Type renamed')}
});
$('#imp-json').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const o=JSON.parse(await f.text());
    if(o&&o.app==='h2h-players'){const p=normP(o);let add=0;for(const sid in p.players){const x=PL.players[sid],y=p.players[sid];if(!x){PL.players[sid]=y;add++}else{if(!x.name&&y.name)x.name=y.name;if(!x.img&&y.img)x.img=y.img}}commitP();render();toast(add?`Imported ${add} players`:'Players merged');return}
    const d=normD(o),old=JSON.stringify(D);let add=0;
    for(const s of d.series)if(!D.series.some(x=>x.id===s.id)){D.series.push(s);add++}
    for(const t of d.settings.types)if(!D.settings.types.includes(t))D.settings.types.push(t);
    for(const s of d.settings.stats)if(!D.settings.stats.some(x=>x.id===s.id))D.settings.stats.push(s);
    commit();render();toast(add?`Imported ${add} series`:'Nothing new to import',add?()=>{D=normD(JSON.parse(old));commit();render()}:null);
  }catch(err){toast('That file isn’t tracker data')}
};

/* ================= toast + actions ================= */
let tt;
function toast(msg,undo){
  const t=$('#toast');t.innerHTML=`<span>${esc(msg)}</span>${undo?'<button type="button" id="undo">Undo</button>':''}`;t.hidden=false;
  if(undo)$('#undo').onclick=()=>{undo();t.hidden=true};
  clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,undo?6000:2600);
}
function arm(b){if(b.dataset.arm==='1')return true;b.dataset.arm='1';const o=b.textContent;b.textContent='Click again';setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent=o}},3000);return false}
const SS=k=>k==='ph'?SP:SD;
document.addEventListener('click',e=>{
  const tr=e.target.closest('tr[data-href]');if(tr&&!e.target.closest('a,button')){if(tr.dataset.tab!=null){const id=tr.dataset.href.split('/')[1];U.mapTab={...(U.mapTab||{}),[id]:+tr.dataset.tab}}location.hash=tr.dataset.href;return}
  const th=e.target.closest('th[data-sort]');if(th){const k=th.dataset.sort;if(U.p.sort===k)U.p.dir*=-1;else{U.p.sort=k;U.p.dir=k==='name'?1:-1}saveUI();renderPlayers();return}
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
  if(CLOUD&&CLOUDACTS.has(a)){if(b.tagName==='A')e.preventDefault();cloudAction(a,b,e);return}
  if(RO()&&['pimg','pimgx','pname','edit','del','addtype','rmtype','bkdir','bkoff','choose','open','wipe','isave','impj','iclear','rmf','mgone','exp','pex','rec','publish','trn','trnok','timg','timgx'].includes(a))return;
  if(a==='edit')startEdit(b.dataset.id);
  if(a==='ptab'){U.pv.tab=b.dataset.v;saveUI();render()}
  if(a==='swap'){U.sel=[U.sel[1],U.sel[0]];saveUI();render()}
  if(RO()&&['pimg','pimgx','pname','edit','del','addtype','rmtype','bkdir','bkoff','choose','open','wipe','isave','impj','iclear','rmf','mgone','exp','rec','publish'].includes(a))return;
  if(a==='publish'){publishSite();return}
  if(a==='ddt'){const d=b.closest('.dd');const o=!d.classList.contains('open');$$('#nav .dd.open').forEach(x=>x.classList.remove('open'));d.classList.toggle('open',o);return}
  if(a==='drawer'){document.body.classList.toggle('dopen');return}
  if(a==='timg'){const t=b.dataset.v;pickFile('image/*').then(async([f])=>{if(!f)return;try{const url=await smallImage(f,256);D.settings.timg={...(D.settings.timg||{}),[t.trim().toLowerCase()]:url};commit();render();toast('Team picture saved')}catch(x){toast('Couldn’t read that image')}});return}
  if(a==='timgx'){const t=b.dataset.v,k=t.trim().toLowerCase(),old=(D.settings.timg||{})[k];if(D.settings.timg)delete D.settings.timg[k];commit();render();toast('Team picture removed',()=>{D.settings.timg={...(D.settings.timg||{}),[k]:old};commit();render()});return}
  if(a==='trn'){U.trn=b.dataset.v;render();setTimeout(()=>$('#trnf input')?.select(),20);return}
  if(a==='trnx'){U.trn='';render();return}
  if(a==='potw'){e.preventDefault();U.gf.from=b.dataset.from;U.gf.to=b.dataset.to;U.gf.time='';U.lbWk={from:b.dataset.from,to:b.dataset.to,sid:b.dataset.sid};U.lbMin='1';saveUI();if(location.hash==='#leaders')render();else location.hash='#leaders';return}
  if(a==='wkx'){U.gf.from='';U.gf.to='';U.lbWk=null;saveUI();render()}
  if(a==='mpage'){U.mpage=b.dataset.v;saveUI();render()}
  if(a==='swp'){U.swp=b.dataset.v;saveUI();render()}
  if(a==='swe'){U.swe=U.swe===b.dataset.v?'':b.dataset.v;TIP.hidden=true;saveUI();render()}
  if(a==='swr'){U.swr=b.dataset.v;U.swrId=view()[1];U.swe='';TIP.hidden=true;saveUI();render();if(U.swr){const el=document.querySelector('.swdet');if(el&&el.getBoundingClientRect().top<60)el.scrollIntoView({block:'start'})}}
  if(a==='kmx'){U.kmx=b.dataset.v;saveUI();render()}
  if(a==='cmp'){U.cmp=U.cmp===b.dataset.id?'':b.dataset.id;saveUI();render()}
  if(a==='afclr'){U.af={side:'all',own:'',opp:'',rres:'',mres:''};saveUI();render()}
  if(a==='del'&&arm(b)){const i=D.series.findIndex(s=>s.id===b.dataset.id);if(i>-1){const [s]=D.series.splice(i,1);commit();go('results');toast('Match deleted',()=>{D.series.splice(i,0,s);commit();render()})}}
  if(['tmp','tmclr','tmgo','tmsw','tmcopy','tmmode','tmby'].includes(a)){tmAct(a,b);return}
  if(a==='tab'){const id=view()[1];U.mapTab={...(U.mapTab||{}),[id]:b.dataset.v==='all'?'all':+b.dataset.v};saveUI();render()}
  if(a==='side'){U.side=b.dataset.v;saveUI();render()}
  if(a==='eco'){U.eco=!U.eco;saveUI();render()}
  if(a==='pex'&&!RO()){const s=D.series.find(x=>x.id===view()[1]),m=s&&s.maps[+b.dataset.m],sid=b.dataset.v;if(m){const l=(m.ex||[]).filter(x=>x!==sid);if(!isEx(m,sid))l.push(sid);if(l.length)m.ex=l;else delete m.ex;commit();TIP.hidden=true;render()}}
  if(a==='gfo'){U.gfo=U.gfo===b.dataset.v?'':b.dataset.v;saveUI();renderFilters()}
  if(a==='gtog'){const k=b.dataset.k,v=b.dataset.v;let l=Array.isArray(U.gf[k])?[...U.gf[k]]:U.gf[k]?[String(U.gf[k])]:[];l=l.includes(v)?l.filter(x=>x!==v):[...l,v];U.gf[k]=l.length?l:'';saveUI();render();return}
  if(a==='gsz'){const l=b.dataset.v,cur=Array.isArray(U.gf.sizes)?[...U.gf.sizes]:szDef();const nx=cur.includes(l)?cur.filter(x=>x!==l):[...cur,l];const d=szDef();U.gf.sizes=nx.length===d.length&&nx.every(x=>d.includes(x))?null:nx;saveUI();render();return}
  if(a==='gszall'){U.gf.sizes=sizesAll().map(x=>x[0]);saveUI();render();return}
  if(a==='gsznone'){U.gf.sizes=[];saveUI();render();return}
  if(a==='gszdef'){U.gf.sizes=null;saveUI();render();return}
  if(a==='gf'){U.gf[b.dataset.k]=b.dataset.v;if(b.dataset.k==='time'){U.gf.from='';U.gf.to=''}saveUI();render()}
  if(a==='opin'||a==='opex'){const t=b.dataset.t,f=U.gf,k=a==='opin'?'opIn':'opEx',o=a==='opin'?'opEx':'opIn';f[o]=(f[o]||[]).filter(x=>!same(x,t));f[k]=inL(f[k],t)?f[k].filter(x=>!same(x,t)):[...(f[k]||[]),t];saveUI();render()}
  if(a==='plin'||a==='plex'){const t=b.dataset.t,f=U.gf,k=a==='plin'?'plIn':'plEx',o=a==='plin'?'plEx':'plIn';f[o]=(f[o]||[]).filter(x=>x!==t);f[k]=(f[k]||[]).includes(t)?f[k].filter(x=>x!==t):[...(f[k]||[]),t];saveUI();render();return}
  if(a==='plx'){const t=b.dataset.t;U.gf.plIn=(U.gf.plIn||[]).filter(x=>x!==t);U.gf.plEx=(U.gf.plEx||[]).filter(x=>x!==t);saveUI();render();return}
  if(a==='opx'){const t=b.dataset.t;U.gf.opIn=(U.gf.opIn||[]).filter(x=>!same(x,t));U.gf.opEx=(U.gf.opEx||[]).filter(x=>!same(x,t));saveUI();render()}
  if(a==='clmore'){U.clMore=!U.clMore;saveUI();render();return}
  if(a==='openmap'){e.preventDefault();U.mapTab={...(U.mapTab||{}),[b.dataset.id]:+b.dataset.i};saveUI();location.hash='#match/'+b.dataset.id;return}
  if(a==='mpick'){U.mapsPick=U.mapsPick===b.dataset.v?'':b.dataset.v;U.mapsN=40;saveUI();render();return}
  if(a==='mapsmore'){U.mapsN=(U.mapsN||40)+60;render();return}
  if(a==='actref'){loadActivity();return}
  if(a==='gfdates'){if(b.dataset.v==='1'){if(e.detail<2)return;U.gfCustom=true;U.gf.time=''}else{U.gfCustom=false;U.gf.from='';U.gf.to='';if(!U.gf.time)U.gf.time='30'}saveUI();render();return}
  if(a==='gfclr'){U.gf={event:'',time:'30',from:'',to:'',bo:'',type:'',map:'',sizes:null,opIn:[],opEx:[],plIn:[],plEx:[]};U.gfCustom=false;U.opq='';U.plq='';saveUI();render()}
  if(a==='pside'){U.p.side=b.dataset.v;saveUI();renderPlayers()}
  if(a==='h2hpair'){U.sel=[b.dataset.a,b.dataset.b];U.h={type:'',bo:'',map:''};saveUI()}
  if(a==='team'){const t=b.dataset.team,c={};for(const s of D.series){const o=same(s.A,t)?s.B:same(s.B,t)?s.A:null;if(o)c[o]=(c[o]||0)+1}U.sel=[t,Object.entries(c).sort((x,y)=>y[1]-x[1])[0]?.[0]];U.h={type:'',bo:'',map:''};saveUI()}
  if(a==='cancel'){editing=null;draft=null;history.length>1?history.back():go('results')}
  if(a==='pname'){const sid=b.dataset.id,v=$('#pn').value.trim(),rn=($('#prn')?.value||'').trim().slice(0,60);const o=PL.players[sid]||(PL.players[sid]={name:'',dn:'',img:'',note:'',seen:''});o.name=v;o.real=rn;o.born=/^\d{4}-\d\d-\d\d$/.test($('#pbd')?.value||'')?$('#pbd').value:'';MENTIX=null;commitP();render();toast('Saved')}
  if(a==='pimg')pickImage(b.dataset.id);
  if(a==='pimgx'){const p=PL.players[b.dataset.id];if(p){const old=p.img;p.img='';commitP();render();toast('Picture removed',()=>{p.img=old;commitP();render()})}}
  if(a==='choose')SS(b.dataset.s).choose();
  if(a==='open')SS(b.dataset.s).open();
  if(a==='rec')SS(b.dataset.s).reconnect();
  if(a==='exp')b.dataset.s==='ph'?download(PL,'ladsastats-players-backup-'+today()+'.json'):download(D,'ladsastats-matches-backup-'+today()+'.json');
  if(a==='impj')$('#imp-json').click();
  if(a==='wipe'&&arm(b)){const old=D.series;D.series=[];commit();render();toast('All matches deleted',()=>{D.series=old;commit();render()})}
  if(a==='bkdir')chooseBackup();
  if(a==='bkoff'){BK=null;bkOk=false;kvSet('bk',null);render();toast('Match file backups turned off')}
  if(a==='addtype'){const nm=$('#nt').value.trim();if(!nm||D.settings.types.includes(nm))return;D.settings.types.push(nm);commit();render()}
  if(a==='rmtype'){D.settings.types.splice(+b.dataset.i,1);commit();render()}
  if(a==='typeup'||a==='typedn'){const T=D.settings.types,i=+b.dataset.i,j=a==='typeup'?i-1:i+1;if(j<0||j>=T.length)return;[T[i],T[j]]=[T[j],T[i]];commit();render()}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.pf){U.pv[t.dataset.pf]=t.value;saveUI();render()}
  if(t.dataset.h2!=null){U.sel[+t.dataset.h2]=t.value;saveUI();render()}
  if(t.dataset&&'lbstat' in t.dataset){location.hash='#leaders/'+t.value;return}
  if(t.dataset.lb){U[t.dataset.lb]=t.value;saveUI();render()}
  if(t.dataset.gfd){U.gf[t.dataset.gfd]=t.value;if(t.value)U.gf.time='';saveUI();render()}
  if(t.dataset.gfs){U.gf[t.dataset.gfs]=t.value;saveUI();render()}
  if(t.dataset.gft!=null){if(t.value==='custom'){U.gfCustom=true;U.gf.time=''}else{U.gfCustom=false;U.gf.time=t.value;U.gf.from='';U.gf.to=''}saveUI();render()}
  if(t.dataset.act2==='days'){ACT.days=+t.value;loadActivity()}
  if(t.dataset.act2==='hours'){ACT.hours=+t.value;loadActivity()}
  if(t.dataset.act2==='audays'){AU.days=+t.value;AU.data=null;loadAU(AU.id)}
  if(t.dataset.afs){U.af[t.dataset.afs]=t.value;saveUI();render()}
  if(t.dataset.act==='det'){U.det=t.checked;saveUI();render()}
});

for(const [id,o,k] of [['p-min','p','min']])
  $('#'+id).onchange=e=>{U[o][k]=e.target.value;saveUI();render()};
$('#p-det').onchange=e=>{U.p.det=e.target.checked;saveUI();renderPlayers()};
document.addEventListener('keydown',e=>{
  if(e.target.closest('input,textarea,select')||e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(k==='i'&&view()[0]!=='import'){e.preventDefault();go('import')}
});

/* ================= routing ================= */
/* ================= game size: 1v1s are hidden unless asked for ================= */
const mLabel=(m,s)=>{{const t=/^\s*(\d)\s*v\s*(\d)\s*$/i.exec(s?.type||'');if(t){const x=+t[1],y=+t[2];return `${Math.min(x,y)}v${Math.max(x,y)}`}}const d=m.demo;if(d&&d.players?.length){let a=0,b=0;for(const p of d.players)p.g==='a'?a++:b++;return `${Math.min(a,b)}v${Math.max(a,b)}`}
  const t=/(\d)\s*v\s*(\d)/i.exec(s?.type||'');if(t){const x=+t[1],y=+t[2];return `${Math.min(x,y)}v${Math.max(x,y)}`}return 'Other'};
const is1v1=(m,s)=>mLabel(m,s)==='1v1';
const sLab=s=>[...new Set(s.maps.map(m=>mLabel(m,s)))].filter(l=>l!=='Other').join(' / ');
function sizesAll(){const c=new Map();for(const s of D.series)for(const m of s.maps){const l=mLabel(m,s);c.set(l,(c.get(l)||0)+1)}
  const ord=D.settings.types.map(t=>t.replace(/\s+/g,'').toLowerCase()),k=l=>{const i=ord.indexOf(l.toLowerCase());return i>-1?i:l==='Other'?999:100+l.split('v').reduce((t,x)=>t+ +x,0)};
  return [...c.keys()].sort((a,b)=>k(a)-k(b)||a.localeCompare(b)).map(l=>[l,c.get(l)])}
/* game sizes that are off until someone turns them on */
const SZOFF=['1v1','1v2'];
const szDef=()=>sizesAll().map(x=>x[0]).filter(l=>!SZOFF.includes(l));
const szOK=(m,s,f)=>{const z=(f||U.gf).sizes,l=mLabel(m,s);return Array.isArray(z)?z.includes(l):!SZOFF.includes(l)};
const sized=l=>l.map(s=>{const ms=s.maps.filter(m=>szOK(m,s));return ms.length===s.maps.length?s:{...s,maps:ms}}).filter(s=>s.maps.length);
function szMore(){
  if(Array.isArray(U.gf.sizes))return '';
  const n=D.series.reduce((t,s)=>t+s.maps.filter(m=>SZOFF.includes(mLabel(m,s))).length,0);
  return n?` <button type="button" class="sm" data-act="gszall">Show 1v1s and 1v2s too (${n} map${n===1?'':'s'})</button>`:'';
}

/* ================= maps page: every map result, plus win streaks ================= */
function mapRows(list){
  const out=[];
  for(const s of list){const o=D.series.find(z=>z.id===s.id)||s;for(const m of s.maps){if(m.ff)continue;const [p,q]=mapScore(m);out.push({s,m,i:o.maps.indexOf(m),n:o.maps.length,p,q})}}
  return out.sort((x,y)=>(x.s.date+(x.s.time||'')).localeCompare(y.s.date+(y.s.time||''))||String(x.s.id).localeCompare(String(y.s.id))||x.i-y.i);
}
function streaks(L){
  const T=new Map(),P=new Map();
  const bump=(M,key,name,win,x)=>{let r=M.get(key);if(!r){r={name,cur:0,from:null,best:0,bFrom:null,bTo:null,last:null};M.set(key,r)}
    r.name=name||r.name;if(win){if(!r.cur)r.from=x;r.cur++;if(r.cur>r.best){r.best=r.cur;r.bFrom=r.from;r.bTo=x}}else{r.cur=0;r.from=null}r.last=x};
  for(const x of L){if(x.p===x.q)continue;const aw=x.p>x.q;
    bump(T,x.s.A.toLowerCase(),x.s.A,aw,x);bump(T,x.s.B.toLowerCase(),x.s.B,!aw,x);
    if(x.m.demo)for(const pl of x.m.demo.players)bump(P,pl.sid,pl.name,(pl.g==='a')===aw,x);}
  return {T:[...T.values()],P:[...P.entries()].map(([sid,r])=>({...r,sid}))};
}
function renderMaps(){
  const el=$('#v-maps'),list=gl(),L=mapRows(list);
  if(!L.length){el.innerHTML=`<h2 class="pgh">Maps</h2><div class="box"><p class="empty">No maps fit these filters.${szMore()}</p></div>`;return}
  const sm=d=>{const [y,m,dd]=d.split('-');return `${+dd} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m-1]}`};
  /* per map numbers */
  const pool=new Map();
  for(const x of L){const k=x.m.map||'Unknown';const r=pool.get(k)||{n:0,r:0,ot:0,last:'',t:0,ct:0,dr:0};r.n++;r.r+=x.p+x.q;if(x.m.ao||x.m.bo)r.ot++;if(x.s.date>r.last)r.last=x.s.date;
    for(const rr of x.m.demo?.rounds||[]){const ws=rr[0]==='a'?rr[2]:rr[0]==='b'?opp(rr[2]):null;if(ws==='T')r.t++;else if(ws==='CT')r.ct++;if(ws)r.dr++}
    pool.set(k,r)}
  const PM=[...pool.entries()].sort((a,b)=>b[1].n-a[1].n||a[0].localeCompare(b[0]));
  const pick=U.mapsPick&&pool.has(U.mapsPick)?U.mapsPick:'';
  const totR=L.reduce((t,x)=>t+x.p+x.q,0),ots=L.filter(x=>x.m.ao||x.m.bo).length;
  const {P}=streaks(L);
  const top=`<div class="hstats mapnums">${[[L.length,'Maps played'],[PM.length,'Different maps'],[(totR/L.length).toFixed(1),'Rounds per map'],[ots,'Went to overtime']].map(([v,l])=>`<div class="hst"><b>${esc(String(v))}</b><span>${l}</span></div>`).join('')}</div>`;
  const pc=(a,b)=>b?Math.round(a/b*100)+'%':'—';
  const poolBox=`<div class="box"><h2>Map stats</h2><div class="scroll"><table class="mstat"><thead><tr><th>Map</th><th class="n" title="Maps played">Played</th><th class="bcol" title="Share of all maps played"></th><th class="n" title="Average rounds per map">Rounds</th><th class="n T" title="Share of rounds won by the Terrorist side">T rounds</th><th class="n CT" title="Share of rounds won by the Counter-Terrorist side">CT rounds</th><th class="n" title="Maps that went to overtime">Overtime</th><th class="n">Last played</th></tr></thead><tbody>${PM.map(([k,r])=>`<tr data-act="mpick" data-v="${esc(k)}" class="${pick===k?'sel':''}" title="${pick===k?'Show every map again':'Only show '+esc(k)+' results'}"><td><b>${esc(k)}</b></td><td class="n">${r.n}</td><td class="bcol"><span class="mbar"><i style="width:${Math.round(r.n/PM[0][1].n*100)}%"></i></span><small>${pc(r.n,L.length)}</small></td><td class="n">${(r.r/r.n).toFixed(1)}</td><td class="n T">${pc(r.t,r.dr)}</td><td class="n CT">${pc(r.ct,r.dr)}</td><td class="n">${r.ot||'—'}</td><td class="n mu">${esc(sm(r.last))}</td></tr>`).join('')}</tbody></table></div></div>`;
  /* win streaks */
  const tRow=(r,n,sub)=>`<a class="str" href="#team/${encodeURIComponent(r.name)}">${tLogo(r.name,'tl')}<span><b>${esc(r.name)}</b><small>${sub}</small></span><strong>${n}</strong></a>`;
  const pRow=(r,n,sub)=>`<a class="str" href="#player/${esc(r.sid)}">${av(r.sid,26,r.name)}<span><b>${esc(pName(r.sid,r.name))}</b><small>${sub}</small></span><strong>${n}</strong></a>`;
  const col=(t,rows)=>`<div class="stc"><h3>${t}</h3>${rows||'<p class="mu stn">Nobody yet</p>'}</div>`;
  const cur=(A,row)=>A.filter(r=>r.cur>=2).sort((a,b)=>b.cur-a.cur||b.last.s.date.localeCompare(a.last.s.date)).slice(0,5).map(r=>row(r,r.cur,`Since ${sm(r.from.s.date)}`)).join('');
  const best=(A,row)=>A.filter(r=>r.best>=2).sort((a,b)=>b.best-a.best).slice(0,5).map(r=>row(r,r.best,r.bFrom.s.date===r.bTo.s.date?sm(r.bTo.s.date):`${sm(r.bFrom.s.date)} to ${sm(r.bTo.s.date)}`)).join('');
  const sRow=(r,big,txt)=>`<a class="str" href="#player/${esc(r.sid)}">${av(r.sid,30,r.name)}<span><b>${esc(pName(r.sid,r.name))}</b><small>${txt}</small></span><strong>${big}</strong></a>`;
  const nowL=P.filter(r=>r.cur>=2).sort((a,b)=>b.cur-a.cur||b.last.s.date.localeCompare(a.last.s.date)).slice(0,5).map(r=>sRow(r,r.cur,`Has won the last ${r.cur} maps in a row`)).join('');
  const bestL=P.filter(r=>r.best>=2).sort((a,b)=>b.best-a.best).slice(0,5).map(r=>sRow(r,r.best,`Won ${r.best} maps in a row, ${r.bFrom.s.date===r.bTo.s.date?sm(r.bTo.s.date):`${sm(r.bFrom.s.date)} to ${sm(r.bTo.s.date)}`}`)).join('');
  const strk=`<div class="stg"><div class="box"><h2>On a win streak</h2><div class="stl">${nowL||'<p class="mu stn">Nobody has won their last 2 maps.</p>'}</div></div><div class="box"><h2>Longest win streaks</h2><div class="stl">${bestL||'<p class="mu stn">Nobody has won 2 maps in a row yet.</p>'}</div></div></div>`;
  /* results */
  const LL=pick?L.filter(x=>(x.m.map||'Unknown')===pick):L;
  const side=(x,g)=>{const ps=(x.m.demo?.players||[]).filter(p=>p.g===g);if(!ps.length)return `<span class="pn">${esc(g==='a'?x.s.A:x.s.B)}</span>`;
    const nm=ps.map(p=>pName(p.sid,p.name));return `<span class="avs">${ps.slice(0,5).map(p=>av(p.sid,22,p.name)).join('')}</span><span class="pn" title="${esc(nm.join(', '))}">${esc(nm.join(', '))}</span>`};
  const N=U.mapsN||40,R=[...LL].reverse().slice(0,N);let day='',rows='';
  for(const x of R){
    if(x.s.date!==day){day=x.s.date;rows+=`<div class="day">${esc(fmtDay(day))}</div>`}
    const w=x.p>x.q?'a':x.q>x.p?'b':'';
    rows+=`<a class="mres" href="#match/${esc(x.s.id)}" data-act="openmap" data-id="${esc(x.s.id)}" data-i="${x.i}">
      <span class="mrm"><b>${esc(x.m.map||'Unknown')}</b><small>${x.n>1?`Map ${x.i+1} of BO${x.s.bo}`:'BO1'}</small></span>
      <span class="ta${w==='a'?' won':''}">${side(x,'a')}</span>
      <span class="sc"><span class="${x.p>x.q?'W':x.p<x.q?'L':''}">${x.p}</span><i>:</i><span class="${x.q>x.p?'W':x.q<x.p?'L':''}">${x.q}</span></span>
      <span class="tb${w==='b'?' won':''}">${side(x,'b')}</span>
      <span class="mrx">${esc(mLabel(x.m,x.s))}${x.m.ao||x.m.bo?' <span class="tg">OT</span>':''}</span></a>`;
  }
  const more=LL.length>N?`<button type="button" class="more" data-act="mapsmore">Show more maps (${LL.length-N} left)</button>`:'';
  const res=`<div class="box"><h2><span>${pick?`${esc(pick)} results`:'Recent map results'}</span>${pick?`<button type="button" class="sm" data-act="mpick" data-v="${esc(pick)}">Show all maps</button>`:''}</h2><div id="m-list">${rows}${more}</div></div>`;
  el.innerHTML=`<h2 class="pgh">Maps</h2>${top}${poolBox}${strk}${res}`;
}

/* ================= live updates: new matches show up without reloading ================= */
let RT=null,RTq={s:new Set(),p:new Set(),set:false},RTt=0,HIDDEN_AT=0;
function cloudDirty(){
  if(SAVEST==='saving')return true;
  if(SNAP.s.size!==D.series.length||SNAP.p.size!==Object.keys(PL.players).length)return true;
  return D.series.some(s=>SNAP.s.get(s.id)!==JSON.stringify(s))||Object.entries(PL.players).some(([k,v])=>SNAP.p.get(k)!==JSON.stringify(v));
}
function cloudLive(){
  if(RT||!SB)return;
  try{
    RT=SB.channel('ls-live')
      .on('postgres_changes',{event:'*',schema:'public',table:'series'},e=>{RTq.s.add(e.new?.id||e.old?.id);liveSoon()})
      .on('postgres_changes',{event:'*',schema:'public',table:'players'},e=>{RTq.p.add(e.new?.sid||e.old?.sid);liveSoon()})
      .on('postgres_changes',{event:'*',schema:'public',table:'settings'},()=>{RTq.set=true;liveSoon()})
      .subscribe();
  }catch(e){RT=null}
}
window.lsLive=ids=>{for(const i of ids)RTq.s.add(i);return liveApply()};
function liveSoon(ms){clearTimeout(RTt);RTt=setTimeout(liveApply,ms||700)}
function busyTyping(){const a=document.activeElement;return a&&a.matches&&a.matches('main input:not([type=radio]):not([type=checkbox]),main textarea,main select,#gfil input')}
async function liveApply(){
  if(isAdmin()&&cloudDirty()){liveSoon(1500);return}
  if(busyTyping()){liveSoon(2500);return}
  const sids=[...RTq.s].filter(Boolean),pids=[...RTq.p].filter(Boolean),st=RTq.set;RTq={s:new Set(),p:new Set(),set:false};
  if(!sids.length&&!pids.length&&!st)return;
  try{
    if(sids.length){const {data,error}=await SB.from('series').select('id,data').in('id',sids);if(error)throw error;const got=new Map(data.map(r=>[r.id,r.data]));
      for(const id of sids){const i=D.series.findIndex(s=>s.id===id),nd=got.get(id);
        if(nd){const c=normD({app:'h2h-tracker',version:3,settings:D.settings,series:[nd]}).series[0];if(!c)continue;if(i>-1)D.series[i]=c;else D.series.push(c);SNAP.s.set(c.id,JSON.stringify(c))}
        else if(i>-1){D.series.splice(i,1);SNAP.s.delete(id)}}}
    if(pids.length){const {data,error}=await SB.from('players').select('sid,data').in('sid',pids);if(error)throw error;const got=new Map(data.map(r=>[r.sid,r.data]));
      for(const sid of pids){const nd=got.get(sid);if(nd){const c=normP({app:'h2h-players',players:{[sid]:nd}}).players[sid];if(c){PL.players[sid]=c;SNAP.p.set(sid,JSON.stringify(c))}}else{delete PL.players[sid];SNAP.p.delete(sid)}}}
    if(st){const {data}=await SB.from('settings').select('key,value');const set=(data||[]).find(x=>x.key==='settings')?.value;if(set){D.settings=normD({app:'h2h-tracker',version:3,settings:set,series:[]}).settings;SNAP.set=JSON.stringify(D.settings)}}
    render();
  }catch(e){}
}
document.addEventListener('visibilitychange',async()=>{
  if(!CLOUD||!SB)return;
  if(document.visibilityState==='hidden'){HIDDEN_AT=Date.now();return}
  if(HIDDEN_AT&&Date.now()-HIDDEN_AT>90e3&&!(isAdmin()&&cloudDirty())&&!busyTyping()){try{await cloudLoad();render()}catch(e){}}
  HIDDEN_AT=0;trkPing(true);
});

/* ================= visit counting, for the admin activity page ================= */
const TRK={sid:null,vid:null,last:''};
function trkIds(){
  const now=Date.now(),old=TRK.sid;
  try{let v=localStorage.getItem('ls-vid');if(!v){v=crypto.randomUUID();localStorage.setItem('ls-vid',v)}TRK.vid=v;
    let s=JSON.parse(sessionStorage.getItem('ls-sess')||'null');if(!s||now-s.t>30*60e3)s={id:crypto.randomUUID(),t:now};s.t=now;sessionStorage.setItem('ls-sess',JSON.stringify(s));TRK.sid=s.id}
  catch(e){if(!TRK.sid)TRK.sid=crypto.randomUUID()}
  return old&&old!==TRK.sid;
}
const trkDev=()=>matchMedia('(max-width:760px)').matches||/Android|iPhone|Mobile/i.test(navigator.userAgent)?'phone':'computer';
function trackView(force){
  if(!CLOUD||!SB||!window.crypto?.randomUUID)return;
  const [v,arg]=view(),key=v+'/'+(arg||'');if(key===TRK.last&&!force)return;TRK.last=key;trkIds();
  SB.rpc('track_view',{p_session:TRK.sid,p_visitor:TRK.vid,p_view:v,p_arg:String(arg||''),p_device:trkDev()}).then(()=>{},()=>{});
}
function trkPing(back){
  if(!CLOUD||!SB||!TRK.sid||document.visibilityState!=='visible')return;
  if(trkIds()||back&&!TRK.sid)return trackView(true);
  SB.rpc('track_ping',{p_session:TRK.sid}).then(()=>{},()=>{});
}
setInterval(()=>trkPing(false),30000);

/* ================= admin: activity ================= */
let ACT={days:30,hours:24,data:null,busy:false,err:''};
async function loadActivity(){
  if(!SB||ACT.busy)return;ACT.busy=true;ACT.err='';if(view()[0]==='admin')renderAdmin();
  const [a,b,c]=await Promise.all([SB.rpc('admin_activity',{p_days:ACT.days}),SB.rpc('admin_activity_extra',{p_days:ACT.days}),SB.rpc('admin_hourly',{p_hours:ACT.hours})]);
  ACT.busy=false;if(a.error)ACT.err=a.error.message||'Could not load activity';else{ACT.data={...a.data,x:b.error?null:b.data,hourly:c.error?null:c.data};ACT.at=Date.now()}
  if(view()[0]==='admin')renderAdmin();
}
const exactT=t=>{if(!t)return '';const d=new Date(t);return d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+', '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})};
const ago=t=>{if(!t)return 'Never';const s=(Date.now()-new Date(t).getTime())/1000;if(s<120)return 'Online now';if(s<3600)return `${Math.round(s/60)} min ago`;if(s<86400)return `${Math.round(s/3600)} h ago`;const d=Math.round(s/86400);return d===1?'Yesterday':d<14?`${d} days ago`:dmy(ymd(new Date(t)))};
const dur=s=>{s=Math.round(s||0);if(s<60)return `${s}s`;const m=Math.round(s/60);if(m<60)return `${m} min`;const h=Math.floor(m/60);return `${h}h ${m%60}m`};
const hr=h=>h==null?'–':`${String(h).padStart(2,'0')}:00`;
function bars(pairs,labels,tipf){
  const mx=Math.max(1,...pairs.map(x=>x[1]));
  return `<div class="abars">${labels.map((l,i)=>{const v=pairs.find(x=>x[0]===l[0])?.[1]||0;return `<div class="ab" data-tip="${esc(tipf(l[1],v))}"><i style="height:${Math.max(v?3:0,Math.round(v/mx*100))}%"></i><span>${esc(l[2]??'')}</span></div>`}).join('')}</div>`;
}
/* ---- one user, for admins ---- */
let AU={id:'',days:30,data:null,busy:false,err:''};
async function loadAU(id){
  if(!SB)return;AU={...AU,id,busy:true,err:''};
  const {data,error}=await SB.rpc('admin_user_activity',{p_user:id,p_days:AU.days});
  AU.busy=false;if(error)AU.err=error.message||'Could not load';else AU.data=data;
  if(view()[0]==='admin'&&view()[1]===id)renderAdmin();
}
function renderAdminUser(id){
  const el=$('#v-admin'),u=PROF.get(id);
  if(!u){el.innerHTML='<p><a href="#admin">‹ Admin</a></p><div class="box"><p class="empty">No user with that id.</p></div>';return}
  if(AU.id!==id||(!AU.data&&!AU.busy&&!AU.err)){AU={id,days:AU.days,data:null,busy:false,err:''};setTimeout(()=>loadAU(id),0)}
  const X=AU.id===id?AU.data:null,cs=u.claimed_sid;
  const PN={results:'Results',match:'Match',players:'Players',player:'Player',leaders:'Leaderboards',h2h:'Head-to-head',teams:'Teams',team:'Team',maps:'Maps',me:'My profile',admin:'Admin',import:'Import demos',files:'Import match files',add:'Edit match',settings:'Settings'};
  const what=(v,a)=>{if(v==='player')return `${PN[v]}: ${plink(a,pName(a,a))}`;if(v==='match'){const s=D.series.find(x=>x.id===a);return s?`${PN[v]}: <a href="#match/${esc(a)}">${esc(s.A)} vs ${esc(s.B)}</a>`:`${PN[v]}`}if(v==='team')return `${PN[v]}: ${esc(a)}`;return esc(PN[v]||v)};
  const tm=t=>{const d=new Date(t);return `${dmy(ymd(d))} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
  const head=`<p class="aback"><a href="#admin">‹ Admin</a></p><div class="box auh">${uav(u,64)}<div><h2 class="pgh">${esc(nameOf(u))}</h2><div class="mu">@${esc(u.username)}${u.role==='admin'?' <span class="tg">ADMIN</span>':''}</div><div class="aum"><label class="aupl">Player <select data-adm="sid" data-id="${u.id}"><option value="">Not linked</option>${(()=>{const seen=new Set(),L=[];for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])if(!seen.has(p.sid)){seen.add(p.sid);L.push([p.sid,pName(p.sid,p.name)])}return L.sort((a,b)=>a[1].localeCompare(b[1]))})().map(([sid,n])=>`<option value="${esc(sid)}"${cs===sid?' selected':''}>${esc(n)}</option>`).join('')}</select></label>${cs?plink(cs,'Open profile'):''}<span data-tip="${esc(exactT(u.created_at))}">Joined ${esc(dmy(ymd(new Date(u.created_at))))}</span>${X?`<span${X.last?` data-tip="${esc(exactT(X.last))}"`:''}>${ago(X.last)==='Online now'?'<b class="W">Online now</b>':'Last online '+ago(X.last)}</span>`:''}</div></div>
    <div class="aua"><button type="button" class="sm" data-act="admimg" data-id="${u.id}">Change picture</button>${u.avatar?`<button type="button" class="sm" data-act="admimgx" data-id="${u.id}">Remove picture</button>`:''}</div></div>`;
  if(!X){el.innerHTML=head+`<div class="box"><p class="empty">${AU.err?esc(AU.err):'Loading…'}</p></div>`;return}
  const tiles=[[X.visits_all,'Visits'],[dur(X.secs_all),'Time on the site'],[X.views_all,'Page views'],[X.visits_all?dur(X.secs_all/X.visits_all):'–','Average visit'],[X.first?dmy(ymd(new Date(X.first))):'–','First visit']];
  const sel=`<div class="ahr"><select data-act2="audays">${[[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 3 months'],[365,'Last year']].map(([v,t])=>`<option value="${v}"${AU.days===v?' selected':''}>${t}</option>`).join('')}</select></div>`;
  const ses=(X.sessions||[]).map(([a,b,v,dv])=>`<tr><td>${esc(tm(a))}</td><td class="n">${dur((new Date(b)-new Date(a))/1000+15)}</td><td class="n">${v}</td><td>${dv==='phone'?'Phone':'Computer'}</td></tr>`).join('');
  const rec=(X.recent||[]).map(([v,a,t])=>`<tr><td class="mu nw">${esc(tm(t))}</td><td>${what(v,a)}</td></tr>`).join('');
  el.innerHTML=head+`<div class="atiles aut5">${tiles.map(([v,l])=>`<div class="hst"><b>${esc(String(v))}</b><span>${l}</span></div>`).join('')}</div>
    <div class="box"><h2>Activity</h2>${sel}<div class="cbox"><h3 class="ah">Visits and page views per day</h3>${lineChart(X.daily||[],['Visits','Page views','visit','page view'])}</div>
    <div class="cbox"><h3 class="ah">When ${esc(nameOf(u))} visits </h3>${heatMap(X.heat||[])}</div>
    <div class="cgrid2"><div class="cbox"><h3 class="ah">Player profiles looked at</h3>${hbars((X.players||[]).map(([sid,n])=>[plink(sid,pName(sid,sid)),n,`${n} view${n===1?'':'s'}`]))}</div>
    <div class="cbox"><h3 class="ah">Pages used</h3>${hbars((X.pages||[]).map(([v,n])=>[esc(PN[v]||v),n,`${n} view${n===1?'':'s'}`]))}</div>
    <div class="cbox"><h3 class="ah">Matches looked at</h3>${hbars((X.matches||[]).map(([mid,n])=>{const s=D.series.find(x=>x.id===mid);return [s?`<a href="#match/${esc(mid)}">${esc(s.A)} vs ${esc(s.B)}</a>`:'A deleted match',n,`${n} view${n===1?'':'s'}`]}))}</div></div></div>
    <div class="agrid2"><div class="box"><h2>Visits</h2><div class="scroll"><table><thead><tr><th>Started</th><th class="n">Length</th><th class="n">Pages</th><th>Device</th></tr></thead><tbody>${ses||'<tr><td colspan="4" class="mu">No visits in this period.</td></tr>'}</tbody></table></div></div>
    <div class="box"><h2>Recent pages</h2><div class="scroll arec"><table><tbody>${rec||'<tr><td class="mu">Nothing in this period.</td></tr>'}</tbody></table></div></div></div>`;
}
/* ---- admin charts ---- */
function lineChart(rows,names,lab,tipd){names=names||['Visitors','Page views','visitor','page view'];lab=lab||(d=>`${d.slice(8,10)}.${d.slice(5,7)}`);tipd=tipd||(d=>fmtD(d)); /* rows: [date, visitors, views] */
  if(!rows.length)return '<p class="empty">No visits yet.</p>';
  const W=760,H=190,pl=34,pr=34,pt=12,pb=26,n=rows.length,mv=Math.max(1,...rows.map(r=>r[1])),mp=Math.max(1,...rows.map(r=>r[2]));
  const X=i=>pl+(n===1?(W-pl-pr)/2:i*(W-pl-pr)/(n-1)),Yv=v=>pt+(H-pt-pb)*(1-v/mv),Yp=v=>pt+(H-pt-pb)*(1-v/mp),bw=Math.max(2,Math.min(18,(W-pl-pr)/n*0.6));
  const grid=[0,.5,1].map(f=>`<line x1="${pl}" x2="${W-pr}" y1="${pt+(H-pt-pb)*f}" y2="${pt+(H-pt-pb)*f}" class="cg"/><text x="${pl-6}" y="${pt+(H-pt-pb)*f+4}" text-anchor="end" class="ct cv">${Math.round(mv*(1-f))}</text><text x="${W-pr+6}" y="${pt+(H-pt-pb)*f+4}" class="ct cp">${Math.round(mp*(1-f))}</text>`).join('');
  const bars=rows.map((r,i)=>`<rect x="${X(i)-bw/2}" y="${Yp(r[2])}" width="${bw}" height="${H-pb-Yp(r[2])}" class="cbp"/>`).join('');
  const line=rows.map((r,i)=>`${i?'L':'M'}${X(i).toFixed(1)} ${Yv(r[1]).toFixed(1)}`).join(' ');
  const area=line+` L${X(n-1).toFixed(1)} ${H-pb} L${X(0).toFixed(1)} ${H-pb}Z`;
  const step=Math.ceil(n/8),labs=rows.map((r,i)=>(i%step===0&&(n-1-i>=step/2||i===n-1))||(i===n-1)?`<text x="${X(i)}" y="${H-8}" text-anchor="middle" class="ct">${lab(r[0])}</text>`:'').join('');
  const hit=rows.map((r,i)=>`<rect x="${X(i)-(W-pl-pr)/n/2}" y="${pt}" width="${(W-pl-pr)/n}" height="${H-pt-pb}" fill="transparent" data-tip="${esc(tipd(r[0]))}&#10;${r[1]} ${names[2]}${r[1]===1?'':'s'}, ${r[2]} ${names[3]}${r[2]===1?'':'s'}"/>`).join('');
  const dots=rows.map((r,i)=>r[1]?`<circle cx="${X(i)}" cy="${Yv(r[1])}" r="2.5" class="cdv"/>`:'').join('');
  return `<div class="clg"><span><i class="lv"></i>${names[0]}</span><span><i class="lp"></i>${names[1]}</span></div><svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${bars}<path d="${area}" class="cav"/><path d="${line}" class="clv"/>${dots}${labs}${hit}</svg>`;
}
function heatMap(cells){
  const M=new Map(cells.map(([d,h,n])=>[d+'-'+h,n])),mx=Math.max(1,...cells.map(c=>c[2]));
  const DN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],DL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  return `<div class="heat"><span></span>${Array.from({length:24},(_,h)=>`<span class="hh">${h%3===0?String(h).padStart(2,'0'):''}</span>`).join('')}${DN.map((d,k)=>`<span class="hd">${d}</span>${Array.from({length:24},(_,h)=>{const n=M.get((k+1)+'-'+h)||0;return `<span class="hc" style="--a:${n?0.15+0.85*n/mx:0}" data-tip="${DL[k]} ${hr(h)} to ${hr((h+1)%24)}&#10;${n} page view${n===1?'':'s'}"></span>`}).join('')}`).join('')}</div>`;
}
function pie(parts,title){ /* parts: [label, value, colour] */
  const tot=parts.reduce((t,p)=>t+p[1],0),C2=2*Math.PI*30;let acc=0;
  const segs=tot?parts.filter(p=>p[1]>0).map(p=>{const l=p[1]/tot*C2,el=`<circle cx="40" cy="40" r="30" fill="none" stroke="${p[2]}" stroke-width="14"${parts.filter(q=>q[1]>0).length>1?` stroke-dasharray="${l.toFixed(2)} ${(C2-l).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"`:''} data-tip="${esc(p[0])}: ${p[1]} (${Math.round(p[1]/tot*100)}%)"/>`;acc+=l;return el}).join(''):'';
  return `<div class="pie"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="30" fill="none" stroke="#2a2626" stroke-width="14"/><g transform="rotate(-90 40 40)">${segs}</g><text x="40" y="44" text-anchor="middle" class="pt">${tot?Math.round(parts[0][1]/tot*100)+'%':'–'}</text></svg><div><b>${esc(title)}</b>${parts.map(p=>`<span><i style="background:${p[2]}"></i>${esc(p[0])} <em>${p[1]}</em></span>`).join('')}</div></div>`;
}
function hbars(rows,fmt){ /* rows: [label html, value, tip] */
  const mx=Math.max(1,...rows.map(r=>r[1]));
  return `<div class="hbars">${rows.map(([l,v,t])=>`<div class="hb" data-tip="${esc(t||'')}"><span class="hbl">${l}</span><span class="hbt"><i style="width:${Math.round(v/mx*100)}%"></i></span><span class="hbv">${fmt?fmt(v):v}</span></div>`).join('')||'<p class="mu">Nothing yet.</p>'}</div>`;
}
function activityBox(){
  const A=ACT.data;
  const head=`<div class="box"><h2 class="acth">Activity<span class="ahr"><select data-act2="days">${[[1,'Today'],[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 3 months'],[365,'Last year']].map(([v,t])=>`<option value="${v}"${ACT.days===v?' selected':''}>${t}</option>`).join('')}</select><button type="button" class="sm" data-act="actref"${A?` data-tip="Updated ${new Date(ACT.at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}"`:''}>${ACT.busy?'Loading…':'Refresh'}</button></span></h2>`;
  if(!A)return head+`<p class="empty">${ACT.err?esc(ACT.err):ACT.busy?'Loading activity…':'No activity loaded yet.'}</p></div>`;
  const pct=(a,b)=>b?Math.round(a/b*100)+'%':'–';
  const tiles=[[A.online,'Online now'],[A.today,'Visitors today'],[A.visitors,'Visitors'],[A.sessions,'Visits'],[A.views,'Page views'],[dur(A.avg_secs),'Average visit'],[pct(A.phone,A.sessions),'Visits on phones'],[pct(A.returning,A.visitors),'Came back again']];
  const H=Array.from({length:24},(_,h)=>[h,`${hr(h)} to ${hr((h+1)%24)}`,h%3===0?String(h).padStart(2,'0'):'']);
  const W=[[1,'Monday','Mon'],[2,'Tuesday','Tue'],[3,'Wednesday','Wed'],[4,'Thursday','Thu'],[5,'Friday','Fri'],[6,'Saturday','Sat'],[7,'Sunday','Sun']];
  const days=A.days||[],DL=days.map(([d])=>[d,fmtD(d),d.slice(8)]);
  const users=(A.users||[]).map(u=>({...u,p:PROF.get(u.id)})).filter(u=>u.p);
  const uRows=users.map(u=>`<tr><td><a class="aul" href="#admin/${u.id}">${uav(u.p,24)} <b>${esc(nameOf(u.p))}</b> <span class="mu">@${esc(u.p.username)}</span></a></td><td class="${u.last&&Date.now()-new Date(u.last)<120e3?'W':''}"${u.last?` data-tip="${esc(exactT(u.last))}"`:''} data-v="${u.last?new Date(u.last).getTime():''}">${ago(u.last)}</td><td class="n">${u.visits}</td><td class="n">${u.visits?dur(u.secs/u.visits):'–'}</td><td class="n">${dur(u.secs)}</td><td class="n">${u.views}</td><td>${hr(u.hour)}</td><td>${u.visits?(u.phone>=u.visits/2?'Phone':'Computer'):'–'}</td><td>${(u.top||[]).map(([sid,n])=>`${plink(sid,pName(sid,''))} <span class="mu">${n}</span>`).join(', ')||'<span class="mu">–</span>'}</td></tr>`).join('');
  const g=A.guests||{visits:0,secs:0};
  const seen=new Set(),allP=[];for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])if(!seen.has(p.sid)){seen.add(p.sid);allP.push([p.sid,p.name])}
  for(const sid of Object.keys(PL.players))if(!seen.has(sid)){seen.add(sid);allP.push([sid,''])}
  const pv=new Map((A.players||[]).map(([sid,n,u,lu])=>[sid,{n,u,lu}])),pm=Math.max(1,...[...pv.values()].map(x=>x.n));
  const pRows=allP.map(([sid,nm])=>[sid,nm,pv.get(sid)||{n:0,u:0,lu:0}]).sort((a,b)=>b[2].n-a[2].n||pName(a[0],a[1]).localeCompare(pName(b[0],b[1]))).map(([sid,nm,x])=>`<tr><td>${plink(sid,nm)}</td><td class="n">${x.n}</td><td class="n">${x.u}</td><td class="n">${x.lu}</td><td class="abarc"><span class="bar"><i style="width:${Math.round(x.n/pm*100)}%"></i></span></td></tr>`).join('');
  const PN={results:'Results (home)',match:'Match pages',players:'Players',player:'Player profiles',leaders:'Leaderboards',h2h:'Head-to-head',teams:'Teams',team:'Team pages',maps:'Maps',me:'My profile',admin:'Admin',import:'Import demos',files:'Import match files',add:'Edit match',settings:'Settings'};
  const mRows=(A.matches||[]).map(([id,n,u])=>{const s=D.series.find(x=>x.id===id);return s?`<tr><td><a href="#match/${esc(id)}">${esc(s.A)} vs ${esc(s.B)}</a> <span class="mu">${esc(dmy(s.date))}</span></td><td class="n">${n}</td><td class="n">${u}</td></tr>`:''}).join('');
  return head+`<div class="atiles">${tiles.map(([v,l])=>`<div class="hst"><b>${esc(String(v))}</b><span>${l}</span></div>`).join('')}</div>
    ${(()=>{const X=A.x;if(!X)return '';
      const PN2={results:'Results',match:'Match pages',players:'Players',player:'Player profiles',leaders:'Leaderboards',h2h:'Head-to-head',teams:'Teams',team:'Team pages',maps:'Maps',me:'My profile',admin:'Admin',import:'Import demos',files:'Import match files',add:'Edit match',settings:'Settings'};
      const L=X.lengths||[0,0,0,0,0,0],LN=['Under 1 min','1 to 5 min','5 to 15 min','15 to 30 min','30 to 60 min','Over 1 hour'];
      const userT=(A.users||[]).map(u=>({...u,p:PROF.get(u.id)})).filter(u=>u.p&&u.secs>0).sort((a,b)=>b.secs-a.secs).slice(0,10);
      const HR=A.hourly||[],hl=t=>t.slice(11,13)+':00',ht=t=>{const d=t.slice(0,10),h=+t.slice(11,13);return `${d===ymd(new Date())?'Today':fmtD(d)}, ${hr(h)} to ${hr((h+1)%24)}`};
      const nowH=HR.length?HR[HR.length-1]:null,peak=HR.reduce((b,r)=>r[2]>(b?.[2]||0)?r:b,null);
      const hourly=HR.length?`<div class="cbox"><h3 class="ah">Hour by hour <span class="ahr2"><select data-act2="hours">${[[24,'Last 24 hours'],[48,'Last 48 hours'],[168,'Last 7 days']].map(([v,t])=>`<option value="${v}"${ACT.hours===v?' selected':''}>${t}</option>`).join('')}</select></span></h3>
        <div class="hrsum"><span><b>${nowH?nowH[1]:0}</b> visitor${nowH&&nowH[1]===1?'':'s'} this hour</span><span><b>${HR.reduce((t,r)=>t+r[2],0)}</b> page views</span>${peak&&peak[2]?`<span>Busiest: <b>${esc(ht(peak[0]))}</b></span>`:''}</div>
        ${lineChart(HR,['Visitors','Page views','visitor','page view'],hl,ht)}</div>
        <div class="cbox"><h3 class="ah">By hour of the day </h3>${bars(A.hours||[],Array.from({length:24},(_,h)=>[h,`${hr(h)} to ${hr((h+1)%24)}`,h%3===0?String(h).padStart(2,'0'):'']),(l,v)=>`${l}: ${v} page view${v===1?'':'s'}`)}</div>`:'';
      return hourly+`<div class="cbox"><h3 class="ah">Visitors and page views per day</h3>${lineChart(X.daily||[])}</div>
      <div class="cgrid3">${pie([['Phone',A.phone,'#e5484d'],['Computer',Math.max(0,A.sessions-A.phone),'#6f6866']],'Device')}${pie([['Logged in',X.members||0,'#4fd06a'],['Guests',Math.max(0,A.sessions-(X.members||0)),'#6f6866']],'Visits')}${pie([['Came back',A.returning,'#7ab8f0'],['Only once',Math.max(0,A.visitors-A.returning),'#6f6866']],'Visitors')}<div class="pie pnum"><div><b>Pages per visit</b><strong>${X.per_visit}</strong></div></div></div>
      <div class="cbox"><h3 class="ah">When people visit </h3>${heatMap(X.heat||[])}</div>
      <div class="cgrid2"><div class="cbox"><h3 class="ah">How long visits last</h3>${hbars(L.map((v,k)=>[LN[k],v,`${LN[k]}: ${v} visit${v===1?'':'s'}`]))}</div>
      <div class="cbox"><h3 class="ah">Time on the site per user</h3>${hbars(userT.map(u=>[`<a href="#admin/${u.id}">${uav(u.p,18)} ${esc(nameOf(u.p))}</a>`,u.secs,`${nameOf(u.p)}: ${dur(u.secs)} over ${u.visits} visit${u.visits===1?'':'s'}`]),dur)}</div>
      <div class="cbox"><h3 class="ah">First page of a visit</h3>${hbars((X.entries||[]).map(([v,n])=>[esc(PN2[v]||v),n,`${n} visit${n===1?'':'s'} started here`]))}</div>
      <div class="cbox"><h3 class="ah">New visitors per day</h3>${hbars((X.new_days||[]).slice(-10).reverse().map(([d,n])=>[esc(dmy(d)),n,`${fmtD(d)}: ${n} new visitor${n===1?'':'s'}`]))}</div></div>`})()}
  </div>
  <div class="box"><h2>Users</h2><div class="scroll"><table class="aut"><thead><tr><th>User</th><th>Last online</th><th class="n">Visits</th><th class="n">Avg. visit</th><th class="n">Total time</th><th class="n">Pages</th><th>Most active</th><th>Uses</th><th>Looks at most</th></tr></thead><tbody>${uRows}<tr class="mu"><td>Guests (not logged in)</td><td></td><td class="n">${g.visits}</td><td class="n">${g.visits?dur(g.secs/g.visits):'–'}</td><td class="n">${dur(g.secs)}</td><td></td><td></td><td></td><td></td></tr></tbody></table></div></div>
  <div class="agrid2"><div class="box"><h2>Most visited player profiles </h2><div class="scroll"><table class="apt"><thead><tr><th>Player</th><th class="n" title="Page views">Views</th><th class="n" title="Different visits">Visits</th><th class="n" title="Logged-in users who looked">Users</th><th></th></tr></thead><tbody>${pRows}</tbody></table></div></div>
  <div><div class="box"><h2>Most viewed matches</h2>${mRows?`<div class="scroll"><table><thead><tr><th>Match</th><th class="n">Views</th><th class="n">Visits</th></tr></thead><tbody>${mRows}</tbody></table></div>`:'<p class="empty">No match views yet.</p>'}</div>
  <div class="box"><h2>Pages people use</h2><div class="scroll"><table><tbody>${(A.pages||[]).map(([v,n])=>`<tr><td>${esc(PN[v]||v)}</td><td class="n">${n}</td></tr>`).join('')||'<tr><td class="mu">Nothing yet</td></tr>'}</tbody></table></div></div></div></div>`;
}

const VIEWS=['results','maps','match','players','player','leaders','me','admin','h2h','teams','team','import','files','add','settings','teammaker'];
{const a=document.getElementById('v-admin');if(a&&!document.getElementById('v-teammaker'))a.insertAdjacentHTML('afterend','<section id="v-teammaker" hidden></section>')}
function view(){const h=decodeURIComponent(location.hash.slice(1)),i=h.indexOf('/'),v=i<0?h:h.slice(0,i),arg=i<0?'':h.slice(i+1);return VIEWS.includes(v)?[v,arg]:['results','']}
function go(v){if(location.hash==='#'+v)route();else location.hash='#'+v}
/* ===== results list (right sidebar), HLTV style ===== */
function resultsBox(){
  const rec=[...D.series].sort(byDate).slice(0,10);
  if(!rec.length)return `<div class="rbx empty-r"><span class="mu">No matches yet</span></div>`;
  const today=ymd(new Date());let tH=0,eH=0;
  return rec.map(s=>{const one=s.bo===1&&s.maps[0],[x,y]=one?mapScore(one):seriesScore(s);
    const lab=s.time?s.time+(one?' '+one.map:' '+(sLab(s)||EVN[evOf(s)])):(sLab(s)||EVN[evOf(s)])+(s.bo>1?' BO'+s.bo:one?' '+one.map:'');
    const row=(t,v,o)=>`<div class="rbt">${tLogo(t,'tl')}<span class="tn">${esc(t)}</span><b class="${v>o?'W':v<o?'L':''}">${v}</b></div>`;
    const hd=s.date===today?'':`<div class="rbd">${esc(dmy(s.date))}</div>`;
    return `${s.date===today&&!tH++?'<div class="rsh">Today</div>':''}${s.date!==today&&!eH++?`<div class="rsh">${tH?'Earlier':'Previous matches'}</div>`:''}<a class="rbx" href="#match/${esc(s.id)}" title="${esc(fmtD(s.date))}"><div class="rbh">${esc(lab)}${hd}</div>${row(s.A,x,y)}${row(s.B,y,x)}</a>`}).join('');
}
/* ===== player of the week ===== */
let POTW_SEED=null;
function potw(){
  const SZW=sized(D.series);
  if(!SZW.some(s=>s.maps.some(m=>m.demo)))return '';
  const today=ymd(new Date()),wk=d=>{const x=new Date(d+'T12:00');x.setDate(x.getDate()-6);return ymd(x)};
  let end=today,start=wk(today),list=SZW.filter(s=>s.date>=start&&s.date<=end);
  let label='Player of the week';
  if(!list.some(s=>s.maps.some(m=>m.demo))){const last=[...SZW].filter(s=>s.maps.some(m=>m.demo)).sort(byDate)[0];end=last.date;start=wk(end);list=SZW.filter(s=>s.date>=start&&s.date<=end);label='Player of the last active week'}
  let P=pAgg(list,'all');const mx=Math.max(...P.map(x=>x.maps));P=P.filter(x=>x.maps>=Math.min(2,mx));if(!P.length)return '';
  P.sort((a,b)=>(rating(b.o)??0)-(rating(a.o)??0));const w=P[0];
  /* AWP kills for this week, needed by two of the stats */
  w.awp=0;for(const s2 of list)for(const m of s2.maps)for(const p of m.demo?.players||[])if(p.sid===w.sid)w.awp+=p.wk?.awp?.k||0;
  /* a random stat from the leaderboard list, picked once per visit */
  /* every week player's agg, with AWP kills, to find the stats this player leads */
  for(const z of P){if(z===w)continue;z.awp=0;for(const s2 of list)for(const m of s2.maps)for(const p of m.demo?.players||[])if(p.sid===z.sid)z.awp+=p.wk?.awp?.k||0}
  /* the best player in every stat this week, so everyone gets some credit */
  const leaders=[];
  for(const st of LB){if(st[0]==='Rating 3.0')continue;let best=null,bv=null;
    for(const z of P){const v=st[1](z);if(v==null||!isFinite(v)||!(st[3]||st[4]||v>0))continue;if(bv==null||(st[4]?v<bv:v>bv)){bv=v;best=z}}
    if(best)leaders.push([st[0],best,st[2](bv)]);}
  /* a random stat, shown with whoever was best in it this week */
  if(POTW_SEED==null)POTW_SEED=Math.random();
  const [sn,z,sv]=leaders.length?leaders[Math.floor(POTW_SEED*leaders.length)]:['Rating',w,rating(w.o).toFixed(2)];
  return `<a class="potw" href="#leaders" data-act="potw" data-from="${start}" data-to="${end}" data-sid="${esc(z.sid)}" title="${esc(fmtD(start))} to ${esc(fmtD(end))}"><div class="pw-top">${av(z.sid,46,z.lastName)}<div class="pw-nm"><b>${esc(pName(z.sid,z.lastName))}</b><small>${label}</small></div></div><div class="pw-st"><strong>${esc(sv)}</strong><span>${esc(sn)}</span></div><div class="pw-r"><span>Rating</span><b>${rating(z.o)==null?'—':rating(z.o).toFixed(2)}</b><span>${z.maps} map${z.maps>1?'s':''}</span></div></a>`;
}
/* ===== search in the top bar ===== */
function searchHits(q){
  q=q.trim().toLowerCase();if(!q)return [];
  const out=[],seen=new Set();
  for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])if(!seen.has(p.sid)){const n=pName(p.sid,p.name);if(n.toLowerCase().includes(q)||p.name.toLowerCase().includes(q)||p.sid.includes(q)){seen.add(p.sid);out.push({k:'Players',h:'#player/'+p.sid,t:n,sub:p.g==='a'?s.A:s.B,ic:av(p.sid,22,p.name)})}}
  const P=out.slice(0,6);
  const T=teams().filter(t=>t.toLowerCase().includes(q)).slice(0,5).map(t=>({k:'Teams',h:tlink(t),t,sub:'',ic:tLogo(t,'tl')}));
  const M=[...D.series].sort(byDate).filter(s=>[s.A,s.B,s.type,...s.maps.map(m=>m.map),...s.maps.map(m=>m.demo?.file||'')].join(' ').toLowerCase().includes(q)).slice(0,5).map(s=>{const [x,y]=s.bo===1&&s.maps[0]?mapScore(s.maps[0]):seriesScore(s);return {k:'Matches',h:'#match/'+s.id,t:`${s.A} vs ${s.B}`,sub:`${x}-${y}  ${dmy(s.date)}`,ic:''}});
  return [...P,...T,...M];
}
let SQI=0;
function drawSearch(){
  const q=$('#gq').value,box=$('#gres'),H=searchHits(q);
  if(!q.trim()){box.hidden=true;return}
  SQI=Math.min(SQI,Math.max(0,H.length-1));let last='';
  box.innerHTML=H.length?H.map((h,i)=>{const g=h.k!==last?`<div class="sgh">${h.k}</div>`:'';last=h.k;return g+`<a href="${esc(h.h)}" class="${i===SQI?'on':''}" data-i="${i}">${h.ic}<span>${esc(h.t)}</span>${h.sub?`<small>${esc(h.sub)}</small>`:''}</a>`}).join(''):'<div class="sgh">Nothing found</div>';
  box.hidden=false;
}
function initSearch(){
  {const q0=$('#gq'),full=q0.placeholder,mq=matchMedia('(max-width:1100px)'),set=()=>{q0.placeholder=mq.matches?'Search':full};set();mq.addEventListener?.('change',set)}
  const q=$('#gq'),box=$('#gres');
  q.addEventListener('input',()=>{SQI=0;drawSearch()});
  q.addEventListener('focus',drawSearch);
  q.addEventListener('keydown',e=>{const n=box.querySelectorAll('a').length;
    if(e.key==='ArrowDown'){SQI=(SQI+1)%Math.max(1,n);drawSearch();e.preventDefault()}
    else if(e.key==='ArrowUp'){SQI=(SQI-1+n)%Math.max(1,n);drawSearch();e.preventDefault()}
    else if(e.key==='Enter'){const a=box.querySelectorAll('a')[SQI];if(a){location.hash=a.getAttribute('href');q.value='';box.hidden=true;q.blur()}}
    else if(e.key==='Escape'){q.value='';box.hidden=true;q.blur()}});
  box.addEventListener('pointerdown',e=>{const a=e.target.closest('a');if(a){e.preventDefault();location.hash=a.getAttribute('href');q.value='';box.hidden=true;q.blur()}});
  q.addEventListener('blur',()=>setTimeout(()=>box.hidden=true,120));
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();q.focus()}});
}
/* ===== leaderboards ===== */
function lbAgg(){
  const M=new Map();
  for(const s of gl(true))for(const m of s.maps){if(!m.demo)continue;for(const p of m.demo.players){if(isEx(m,p.sid)||!pOpp(s,m,p))continue;const side=U.lbSide||'all',o=p[side];if(!o||!o.r)continue;
    const x=M.get(p.sid)||{sid:p.sid,name:p.name,maps:0,o:zero(),awp:0,team:{},last:''};x.maps++;sumO(x.o,o);if(side==='all')x.awp+=p.wk?.awp?.k||0;
    const tm=p.g==='a'?s.A:s.B;x.team[tm]=(x.team[tm]||0)+1;if(s.date>=x.last){x.last=s.date;x.name=p.name}M.set(p.sid,x)}}
  for(const x of M.values())x.tm=Object.entries(x.team).sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
  return [...M.values()];
}
const LB=[
  ['Rating 3.0',x=>rating(x.o),v=>v.toFixed(2)],['K-D diff',x=>x.o.k-x.o.d,v=>(v>0?'+':'')+v,1],
  ['Damage per round',x=>x.o.nodmg?null:x.o.dmg/x.o.r,v=>v.toFixed(1)],['Round swing',x=>swingPct(x.o),v=>(v>0?'+':'')+v.toFixed(2)+'%',1],
  ['Total kills',x=>x.o.k,v=>v],['Kills per round',x=>x.o.k/x.o.r,v=>v.toFixed(2)],
  ['Deaths per round',x=>x.o.d/x.o.r,v=>v.toFixed(2),0,1],['KAST',x=>x.o.kast/x.o.r*100,v=>v.toFixed(1)+'%'],
  ['Total assists',x=>x.o.a,v=>v],['Assists per round',x=>x.o.a/x.o.r,v=>v.toFixed(2)],
  ['Clutches (1vsX) won',x=>x.o.cw,v=>v],['Total headshots',x=>x.o.hs,v=>v],
  ['Headshots per round',x=>x.o.hs/x.o.r,v=>v.toFixed(2)],['Headshot percentage',x=>x.o.k>=5?x.o.hs/x.o.k*100:null,v=>v.toFixed(1)+'%'],
  ['Total AWP kills',x=>(U.lbSide||'all')==='all'?x.awp:null,v=>v],['AWP kills per round',x=>(U.lbSide||'all')==='all'?x.awp/x.o.r:null,v=>v.toFixed(2)],
  ['Total opening kills',x=>x.o.ok,v=>v],['Opening kills per round',x=>x.o.ok/x.o.r,v=>v.toFixed(2)],
  ['Success in opening duels',x=>x.o.ok+x.o.od>=3?x.o.ok/(x.o.ok+x.o.od)*100:null,v=>v.toFixed(1)+'%'],['Multi-kill rating',x=>(x.o.nmk??0)/x.o.r/1.277,v=>v.toFixed(2)],
  ['Trade kills',x=>x.o.tk,v=>v],['Flash assists',x=>x.o.fa,v=>v],
  ['Utility damage per round',x=>x.o.nodmg?null:x.o.ud/x.o.r,v=>v.toFixed(1)],['Enemies flashed per round',x=>x.o.ef/x.o.r,v=>v.toFixed(2)]
];
/* full ranking for one stat */
function renderStat(i){
  const el=$('#v-leaders'),[t,fn,fmt,signed,asc]=LB[i],min=+U.lbMin;
  const A=lbAgg(),rows=A.filter(x=>x.maps>=min).map(x=>[x,fn(x)]).filter(z=>z[1]!=null&&isFinite(z[1])).sort((a,b)=>asc?a[1]-b[1]:b[1]-a[1]);
  const pick=`<select data-lbstat aria-label="Stat">${LB.map((s2,j)=>`<option value="${j}"${j===i?' selected':''}>${esc(s2[0])}</option>`).join('')}</select>`;
  const bar=`<div class="fbar"><label>Stat${pick}</label><label>Side<select data-lb="lbSide">${[['all','Both'],['T','Terrorist'],['CT','Counter-Terrorist']].map(([v,t2])=>`<option value="${v}"${U.lbSide===v?' selected':''}>${t2}</option>`).join('')}</select></label><label>Min. maps per player<select data-lb="lbMin">${[1,2,3,5,10,20].map(v=>`<option${min===v?' selected':''}>${v}</option>`).join('')}</select></label><span class="fct">${rows.length} player${rows.length===1?'':'s'}</span></div>`;
  const cls=v=>signed?(v>0?'W':v<0?'L':''):'';
  const best=rows.length?rows[0][1]:0,worst=rows.length?rows[rows.length-1][1]:0;
  const w=v=>{if(rows.length<2||best===worst)return 100;return Math.max(4,(asc?(worst-v)/(worst-best):(v-worst)/(best-worst))*100)};
  let rk=0,prev=null;
  const body=rows.map(([x,v],n)=>{if(v!==prev){rk=n+1;prev=v}const r=rating(x.o);
    return `<tr data-href="#player/${esc(x.sid)}" class="${rk===1?'top1':''}${lbHL()===x.sid?' me':''}" style="cursor:pointer"><td class="n rk">${rk}</td><td><span class="pc">${av(x.sid,22,x.name)}<span><b>${esc(pName(x.sid,x.name))}</b></span></span></td><td><a href="${tlink(x.tm)}">${esc(x.tm)}</a></td><td class="n">${x.maps}</td><td class="n">${x.o.r}</td><td class="n"><span class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r==null?'—':r.toFixed(2)}</span></td><td class="sbarc"><i><em style="width:${w(v)}%"></em></i></td><td class="n big ${cls(v)}">${fmt(v)}</td></tr>`}).join('');
  el.innerHTML=`<div class="sth"><a href="#leaders">‹ Leaderboards</a><h2>${esc(t)}</h2>${asc?'<small>Lower is better</small>':''}</div>${bar}
    <div class="box"><div class="scroll"><table class="strk"><thead><tr><th class="n">#</th><th>Player</th><th>Team</th><th class="n">Maps</th><th class="n">Rounds</th><th class="n">Rating</th><th></th><th class="n">${esc(t)}</th></tr></thead><tbody>${body||'<tr><td colspan="8" class="empty">No players with these filters.</td></tr>'}</tbody></table></div></div>`;
}
const lbHL=()=>U.lbWk&&U.gf.from===U.lbWk.from&&U.gf.to===U.lbWk.to?U.lbWk.sid:null;
function renderLeaders(arg){
  const el=$('#v-leaders');if(arg!=null&&arg!==''&&LB[+arg])return renderStat(+arg);U.lbMin=U.lbMin||'1';U.lbSide=U.lbSide||'all';
  const A=lbAgg(),min=+U.lbMin,P=A.filter(x=>x.maps>=min),maps=gl().reduce((t,s)=>t+s.maps.filter(m=>m.demo).length,0);
  const bar=`<div class="fbar"><label>Side<select data-lb="lbSide">${[['all','Both'],['T','Terrorist'],['CT','Counter-Terrorist']].map(([v,t])=>`<option value="${v}"${U.lbSide===v?' selected':''}>${t}</option>`).join('')}</select></label><label>Min. maps per player<select data-lb="lbMin">${[1,2,3,5,10,20].map(v=>`<option${+U.lbMin===v?' selected':''}>${v}</option>`).join('')}</select></label><span class="fct">${maps} map${maps===1?'':'s'}, ${P.length} player${P.length===1?'':'s'}</span></div>`;
  if(!P.length){el.innerHTML=`${bar}<div class="box"><p class="empty">No players with these filters. <a href="#import">Import demos</a> or loosen the filters in the sidebar.${szMore()}</p></div>`;return}
  const boxes=LB.map(([t,fn,fmt,signed,asc],bi)=>{const l=P.map(x=>[x,fn(x)]).filter(z=>z[1]!=null&&isFinite(z[1])&&(signed||asc||z[1]>0)).sort((a,b)=>asc?a[1]-b[1]:b[1]-a[1]).slice(0,5);if(!l.length)return '';
    const cls=v=>signed?(v>0?'W':v<0?'L':''):'';const [f0,v0]=l[0];
    const hl=lbHL();
    return `<div class="lb"><h4><a href="#leaders/${bi}">${t}</a><a class="lbm" href="#leaders/${bi}">See all</a></h4><a class="lb1${hl===f0.sid?' me':''}" href="#player/${esc(f0.sid)}">${av(f0.sid,56,f0.name)}<span><b>${esc(pName(f0.sid,f0.name))}</b><small>${esc(f0.tm)}</small></span><strong class="${cls(v0)}">${fmt(v0)}</strong></a>${l.slice(1).map(([x,v])=>`<a class="lbr${hl===x.sid?' me':''}" href="#player/${esc(x.sid)}">${av(x.sid,18,x.name)}<span>${esc(pName(x.sid,x.name))} <small>(${esc(x.tm)})</small></span><b class="${cls(v)}">${fmt(v)}</b></a>`).join('')}</div>`}).join('');
  const wk=lbHL()?`<div class="wkb">${av(U.lbWk.sid,34)}<span><b>Player of the week: ${esc(pName(U.lbWk.sid,A.find(x=>x.sid===U.lbWk.sid)?.name||''))}</b><small>Leaderboards for ${esc(fmtD(U.lbWk.from))} to ${esc(fmtD(U.lbWk.to))}.</small></span><button type="button" class="sm" data-act="wkx">Show all time</button></div>`:'';
  el.innerHTML=`${wk}${bar}<div class="lbg">${boxes}</div>`;
}

function renderFilters(){
  const f=U.gf,chev=o=>`<svg viewBox="0 0 10 6" class="chv${o?' up':''}"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
  const seg=(k,opts)=>`<div class="fseg" role="group">${opts.map(([v,t,tip])=>`<button type="button" data-act="gf" data-k="${k}" data-v="${esc(v)}" class="${String(f[k]||'')===String(v)?'on':''}"${tip?` title="${esc(tip)}"`:''}>${esc(t)}</button>`).join('')}</div>`;
  const sel=(k,all,opts)=>`<select class="fsel${f[k]?' set':''}" data-gfs="${k}" aria-label="${esc(all)}"><option value="">${esc(all)}</option>${opts}</select>`;
  const opts=(k,l)=>l.map(([v,t])=>`<option value="${esc(v)}"${String(f[k])===String(v)?' selected':''}>${esc(t)}</option>`).join('');
  const custom=U.gfCustom||f.from||f.to,tv=custom?'custom':String(f.time||'all');
  const time=`${custom?'':`<select class="fsel${tv!=='30'?' set':''}" data-gft aria-label="Time">${[['all','All time'],['7','Last week'],['30','Last month'],['90','Last 3 months'],['180','Last 6 months'],['365','Last year']].map(([v,t])=>`<option value="${v}"${tv===v?' selected':''}>${t}</option>`).join('')}</select>`}${custom?`<div class="fdates"><label>From<input type="date" data-gfd="from" value="${esc(f.from)}"></label><label>To<input type="date" data-gfd="to" value="${esc(f.to)}"></label></div>`:''}`;
  const pick=k=>Array.isArray(f[k])?f[k]:f[k]?[String(f[k])]:[];
  const chipB=(k,v,t)=>{const l=pick(k),on=l.includes(v);return `<button type="button" data-act="gtog" data-k="${k}" data-v="${esc(v)}" class="${on?'on':''}" aria-pressed="${on}" title="${l.length&&!on?'Add '+esc(t):on?'Remove '+esc(t):'Only '+esc(t)}">${esc(t)}</button>`};
  const maps=`<select class="fsel${f.map?' set':''}" data-gfs="map" aria-label="Map"><option value="">All maps</option>${mapGroups().map(([g,l])=>`${g?`<optgroup label="${esc(g)}">`:''}${l.map(m=>`<option${f.map===m?' selected':''}>${esc(m)}</option>`).join('')}${g?'</optgroup>':''}`).join('')}</select>`;
  /* opponents */
  const inc=f.opIn||[],exc=f.opEx||[],open=U.gfo==='opp',cnt=inc.length+exc.length;
  const chips=[...inc.map(t=>`<span class="chip in" title="Only matches against ${esc(t)}">+ ${esc(t)}<button type="button" data-act="opx" data-t="${esc(t)}" aria-label="Remove">×</button></span>`),...exc.map(t=>`<span class="chip ex" title="Matches against ${esc(t)} are left out">− ${esc(t)}<button type="button" data-act="opx" data-t="${esc(t)}" aria-label="Remove">×</button></span>`)].join('');
  const opp=`<div class="frow"><button type="button" class="fopb${cnt?' set':''}" data-act="gfo" data-v="opp"><span>${cnt?[inc.length?'Only '+inc.length:'',exc.length?'Not '+exc.length:''].filter(Boolean).join(', ')+' team'+(cnt>1?'s':''):'All teams'}</span>${chev(open)}</button>${chips&&!open?`<div class="chips">${chips}</div>`:''}${open?`<div class="fo fop">${chips?`<div class="chips">${chips}</div>`:''}<input type="search" data-opq placeholder="Search team" value="${esc(U.opq||'')}"><div id="opl">${oppList()}</div></div>`:''}</div>`;
  const pin=f.plIn||[],pex=f.plEx||[],popen=U.gfo==='pl',pcnt=pin.length+pex.length,pnm=sid=>pName(sid,lastSeenName(sid));
  const pchips=[...pin.map(x=>`<span class="chip in" title="Only maps with ${esc(pnm(x))}">+ ${esc(pnm(x))}<button type="button" data-act="plx" data-t="${esc(x)}" aria-label="Remove">×</button></span>`),...pex.map(x=>`<span class="chip ex" title="Maps with ${esc(pnm(x))} are left out">− ${esc(pnm(x))}<button type="button" data-act="plx" data-t="${esc(x)}" aria-label="Remove">×</button></span>`)].join('');
  const plw=`<div class="frow"><button type="button" class="fopb${pcnt?' set':''}" data-act="gfo" data-v="pl"><span>${pcnt?[pin.length?'Only '+pin.length:'',pex.length?'Not '+pex.length:''].filter(Boolean).join(', ')+' player'+(pcnt>1?'s':''):'All players'}</span>${chev(popen)}</button>${pchips&&!popen?`<div class="chips">${pchips}</div>`:''}${popen?`<div class="fo fop">${pchips?`<div class="chips">${pchips}</div>`:''}<input type="search" data-plq placeholder="Search player" value="${esc(U.plq||'')}"><div id="pll">${plList()}</div></div>`:''}</div>`;
  const n=gl().reduce((t,s)=>t+s.maps.length,0),on=gfOn();
  $('#gfil').innerHTML=`<div class="fhd"><h3>Filters</h3>${on?'<button type="button" class="fclr2" data-act="gfclr">Clear all</button>':''}</div><div class="fbody">
    <div class="frow"><span class="fl">Game size <span class="flk">${Array.isArray(f.sizes)?'<button type="button" data-act="gszdef">Reset</button>':''}</span></span><div class="fchips">${sizesAll().map(([l,n])=>{const on=Array.isArray(f.sizes)?f.sizes.includes(l):!SZOFF.includes(l);return `<button type="button" data-act="gsz" data-v="${esc(l)}" class="${on?'on':''}" aria-pressed="${on}" title="${n} map${n===1?'':'s'}">${esc(l)}</button>`}).join('')||'<span class="fhint">No games yet</span>'}</div></div>
    <div class="frow"><span class="fl">Time <span class="flk">${U.gfCustom||f.from||f.to?'<button type="button" data-act="gfdates" data-v="0">Back to presets</button>':'<button type="button" data-act="gfdates" data-v="1" title="Double-click to pick dates">Pick dates</button>'}</span></span>${time}</div>
    <div class="frow"><span class="fl">Format ${pick('bo').length?'<span class="flk"><button type="button" data-act="gf" data-k="bo" data-v="">All</button></span>':''}</span><div class="fchips">${BOS.map(([v,t])=>chipB('bo',String(v),t)).join('')}</div></div>
    <div class="frow"><span class="fl">Maps ${pick('map').length?'<span class="flk"><button type="button" data-act="gf" data-k="map" data-v="">All</button></span>':''}</span><div class="fchips">${[...new Set(mapsAll().map(niceMap))].filter(Boolean).sort((a,b)=>a.localeCompare(b)).map(m=>chipB('map',m,m)).join('')||'<span class="fhint">No maps yet</span>'}</div></div>
    <div class="frow"><span class="fl">Event</span>${sel('event','All events',opts('event',[['tournament','Tournaments'],['friendly','Friendlies']]))}</div>
        <div class="frow"><span class="fl">Teams</span>${opp}</div>
        <div class="frow"><span class="fl">Players</span>${plw}</div></div>
    <div class="fcount"><span>${n} map${n===1?'':'s'} match these filters</span></div>`;
}
let LSN=null,LSNAT='';
function lastSeenName(sid){const k=D.series.length;if(!LSN||LSNAT!==k){LSN=new Map();for(const s of D.series)for(const m of s.maps)for(const p of m.demo?.players||[])LSN.set(p.sid,p.name);LSNAT=k}return LSN.get(sid)||sid}
function plList(){
  lastSeenName('');const q=(U.plq||'').trim().toLowerCase(),f=U.gf,L=[...LSN.keys()].map(sid=>[sid,pName(sid,LSN.get(sid))]).filter(([sid,n])=>!q||n.toLowerCase().includes(q)||realOf(sid).toLowerCase().includes(q)).sort((a,b)=>a[1].localeCompare(b[1],'en',{sensitivity:'base'}));
  return L.slice(0,40).map(([sid,n])=>{const i=(f.plIn||[]).includes(sid),x=(f.plEx||[]).includes(sid);return `<div class="opr"><span>${esc(n)}</span><button type="button" class="${i?'on in':''}" data-act="plin" data-t="${esc(sid)}" title="Only maps with ${esc(n)}">+</button><button type="button" class="${x?'on ex':''}" data-act="plex" data-t="${esc(sid)}" title="Leave out maps with ${esc(n)}">−</button></div>`}).join('')||'<p class="fhint">No player matches.</p>';
}
function oppList(){
  const q=(U.opq||'').trim().toLowerCase(),f=U.gf,T=teams().filter(t=>!q||t.toLowerCase().includes(q));
  return T.slice(0,30).map(t=>{const i=inL(f.opIn,t),x=inL(f.opEx,t);return `<div class="opr"><span>${esc(t)}</span><button type="button" class="${i?'on in':''}" data-act="opin" data-t="${esc(t)}" title="Only matches against ${esc(t)}">+</button><button type="button" class="${x?'on ex':''}" data-act="opex" data-t="${esc(t)}" title="Leave out matches against ${esc(t)}">−</button></div>`}).join('')||'<p class="fhint">No team matches.</p>';
}
function renderSide(){
  renderFilters();
  $('#recent').innerHTML=resultsBox();$('#potw').innerHTML=potw();
  const SZ=sized(D.series),rank=x=>((rating(x.o)??1)*x.maps+2)/(x.maps+2);
  let top=pAgg(SZ,'all').sort((a,b)=>rank(b)-rank(a)).slice(0,8);
  $('#toprated').innerHTML=top.map(x=>{const r=rating(x.o);return `<a class="tp" href="#player/${esc(x.sid)}" title="${x.maps} map${x.maps===1?'':'s'}">${av(x.sid,20,x.lastName)}<span>${esc(pName(x.sid,x.lastName))}</span><span class="rt ${r>=1.1?'hi':r<=0.9?'lo':''}">${r.toFixed(2)}</span></a>`}).join('')||`<div class="tp mu">${D.series.length?'No players in this game size yet':'Import demos to see players'}</div>`;
  const [v,arg]=view(),ctx=$('#ctx');
  if(false){const g=null;ctx.hidden=false;ctx.innerHTML=`<h3>Player context</h3><div class="ctxp">${av(arg,140,g?.lastName)}<b>${esc(pName(arg,g?.lastName))}</b>${g?`<small>${esc(g.tm)}</small>`:''}</div>`}
  else ctx.hidden=true;
  const fr=(S,lab)=>FS?`<div><b>${lab}</b><br>${S.fh?esc(S.fh.name)+(S.st==='need'?' (reconnect)':S.st==='err'?' (error)':''):'not saved to a file'}</div>${S.fh&&S.st==='need'?`<button type="button" class="pri" data-act="rec" data-s="${S.key}">Reconnect</button>`:S.fh?'':`<button type="button" class="pri" data-act="choose" data-s="${S.key}">Choose file</button>`}`:'';
  $('#sbk').innerHTML='showDirectoryPicker' in window?(BK?`Backups: <b>${esc(BK.name)}</b>`:'Backups are off. <a href="#settings">Turn on</a>'):'';
  if(PUB&&$('#pubat'))$('#pubat').innerHTML=`Stats from ${D.series.length} match${D.series.length===1?'':'es'}.${PUBAT?`<br>Last updated ${esc(fmtD(ymd(new Date(PUBAT))))}.`:''}`;
  $('#sfiles').innerHTML=FS?fr(SD,'Matches')+fr(SP,'Players'):'Saved in this browser. Use Settings to export backups.';
}
function fitNames(){for(const b of $$('.fitn')){b.style.fontSize='';const max=parseFloat(getComputedStyle(b).fontSize);let f=max;while(b.scrollWidth>b.clientWidth+1&&f>12){f-=0.5;b.style.fontSize=f+'px'}}}
addEventListener('resize',()=>{clearTimeout(fitNames.t);fitNames.t=setTimeout(fitNames,120)});
function render(){
  autoTeams();
  renderSide();renderAcct();
  {const n=Object.entries(U.gf||{}).filter(([k,v])=>Array.isArray(v)?v.length:v).length,c=$('#mfc');if(c){c.hidden=!n;c.textContent=n}}
  $('#teams').innerHTML=teams().map(t=>`<option value="${esc(t)}">`).join('');
  $('#maps').innerHTML=[...new Set([...MAPS,...mapsAll()])].map(t=>`<option value="${esc(t)}">`).join('');
  status();
  const [v,arg]=view();
  const TT={results:'Results',maps:'Maps',players:'Players',leaders:'Leaderboards',me:'My profile',admin:'Admin',h2h:'Head-to-head',teams:'Teams',teammaker:'Team maker',import:'Import demos',files:'Import match files',add:'Edit match',settings:'Settings'};
  document.title=(TT[v]?TT[v]+' - ':'')+'LadsaStats';
  ({results:renderResults,maps:renderMaps,match:()=>renderMatch(arg),players:renderPlayers,player:()=>renderPlayer(arg),leaders:()=>renderLeaders(arg),me:renderMe,admin:renderAdmin,h2h:renderH2H,teams:renderTeams,teammaker:renderTeamMaker,import:renderImport,files:renderImport,team:()=>renderTeam(arg),add:renderAdd,settings:renderSettings})[v]();
  requestAnimationFrame(fitNames);
}
/* build the view-only copy: same page, no demo reader, data built in */
async function publishSite(){
  if(!D.series.length){toast('Add some matches first');return}
  const doc=new DOMParser().parseFromString(SRC0,'text/html');
  for(const id of ['dp-src','dp-wasm','pub-data'])doc.getElementById(id)?.remove();
  const sc=doc.createElement('script');sc.type='application/json';sc.id='pub-data';
  sc.textContent=JSON.stringify({D,PL,at:Date.now()}).replace(/</g,'\\u003c');
  const all=doc.body.querySelectorAll('script');doc.body.insertBefore(sc,all[all.length-1]);
  const html='<!DOCTYPE html>\n'+doc.documentElement.outerHTML.replace(/^<!DOCTYPE html>\n?/i,'');
  const blob=new Blob([html],{type:'text/html'}),mb=(blob.size/1048576).toFixed(1);
  if('showSaveFilePicker' in window){try{const h=await showSaveFilePicker({suggestedName:'index.html',types:[{description:'Web page',accept:{'text/html':['.html']}}]});const w=await h.createWritable();await w.write(blob);await w.close();toast(`Saved ${h.name} (${mb} MB). Upload it to GitHub to update the site.`);return}catch(e){if(e&&e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='index.html';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast(`Downloaded index.html (${mb} MB)`);
}
function route(){
  document.body.classList.remove('dopen');
  if(RO()&&['import','files','add','settings','admin'].includes(view()[0])){
    if(CLOUDWAIT){const w=view()[0]==='files'?'import':view()[0];for(const x of VIEWS)if(x!=='files')$('#v-'+x).hidden=x!==w;$('#v-'+w).innerHTML='<div class="box ldbox"><span class="ldsp" aria-hidden="true"></span><p>Loading…</p></div>';return}
    location.replace('#results');return}
  const [v]=view();document.body.dataset.view=v;
  if(CLOUD&&v==='settings'){location.replace(isAdmin()?'#admin':'#results');return}
  if(v==='teammaker'&&!canTM()&&!CLOUDWAIT){location.replace('#results');return}
  for(const x of VIEWS)if(x!=='files')$('#v-'+x).hidden=x!==(v==='files'?'import':v);
  const navv=v==='match'?'results':v==='player'?'players':v==='team'?'teams':v==='admin'?(['players','access','activity','site'].includes(view()[1])?'admin/'+view()[1]:'admin'):v;
  for(const a of $$('#nav a, .lnav a'))a.toggleAttribute('aria-current',a.getAttribute('href')==='#'+navv);
  for(const d of $$('#nav .dd'))d.classList.toggle('cur',!!d.querySelector('a[aria-current]'));
  for(const d of $$('#nav .dd.open'))d.classList.remove('open');
  if(document.activeElement&&document.activeElement.closest&&document.activeElement.closest('#nav .dd'))document.activeElement.blur();
  for(const a of $$('#mnav a'))a.classList.toggle('on',a.dataset.m===navv||(navv==='team'||navv==='teams')&&false);

  if(v==='results')CU=true;
  render();scrollTo(0,0);trackView();
}
addEventListener('hashchange',route);
initSearch();
route();
cloudInit();
}
