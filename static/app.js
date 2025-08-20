
// ===== Helpers =====
function saveToken(t){ localStorage.setItem('token', t); }
function token(){ return localStorage.getItem('token'); }
function clearToken(){ localStorage.removeItem('token'); }
function authHeaders(){
  const h={'Content-Type':'application/json'};
  const t=token(); if(t) h['Authorization']='Bearer '+t;
  return h;
}
async function api(path, opts={}){
  const res = await fetch(path, Object.assign({headers: authHeaders()}, opts));
  if(res.status===401){ clearToken(); location.href='/'; return; }
  if(!res.ok){ throw new Error(await res.text().catch(()=>res.statusText)); }
  return res.json();
}
function formatTs(ts){ if(!ts) return ''; return ts.slice(0,19).replace('T',' '); }
function escapeHtml(t){ return t.replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m])); }

// ===== Login =====
async function tryLogin(){
  const u=document.getElementById('username').value.trim();
  const p=document.getElementById('password').value;
  const out=document.getElementById('loginMsg');
  out.textContent='Duke u futur...';
  try{
    const data=await api('/api/login',{method:'POST',body:JSON.stringify({username:u,password:p})});
    saveToken(data.token); location.href='/chat';
  }catch(e){ out.textContent='Gabim hyrjeje: '+e.message; }
}
async function trySignup(){
  const u=document.getElementById('username').value.trim();
  const p=document.getElementById('password').value;
  const n=document.getElementById('display_name').value.trim()||u;
  const out=document.getElementById('loginMsg');
  out.textContent='Duke krijuar llogari...';
  try{
    const data=await api('/api/signup',{method:'POST',body:JSON.stringify({username:u,password:p,display_name:n})});
    saveToken(data.token); location.href='/chat';
  }catch(e){ out.textContent='Gabim regjistrimi: '+e.message; }
}

// ===== Chat State =====
const state = {
  me:null, users:[], thread:'global', ws:null, unread:{}, titleBase: document.title, isAdmin:false, displayMap:{},
};

function setTitleBadge(n){ document.title = n>0 ? `(${n}) ${state.titleBase}` : state.titleBase; }
function renderUsers(){
  const list=document.getElementById('userList');
  const q=(document.getElementById('searchUser')?.value||'').toLowerCase();
  list.innerHTML='';
  for(const u of state.users){
    if(u.username===state.me.username) continue;
    if(q && !u.display_name.toLowerCase().includes(q) && !u.username.toLowerCase().includes(q)) continue;
    const div=document.createElement('div');
    const badgeCount = state.unread[u.username]||0;
    div.className='user'; div.dataset.user=u.username;
    div.innerHTML=`<div class="name"><div class="dot ${u.online?'online':''}"></div><div>${escapeHtml(u.display_name)}</div></div>
                   <div>${badgeCount?`<span class="badge">${badgeCount}</span>`:''}</div>`;
    div.onclick=()=>switchThread(u.username, u.display_name);
    list.appendChild(div);
    state.displayMap[u.username]=u.display_name;
  }
}
function setThreadHeader(name, count){
  document.getElementById('threadName').textContent = name;
  const b=document.getElementById('threadBadge');
  if(count>0){ b.style.display='inline-block'; b.textContent=count; } else { b.style.display='none'; }
}

function renderMessages(msgs){
  const box=document.getElementById('messages');
  box.innerHTML='';
  for(const m of msgs){
    const div=document.createElement('div');
    const mine = m.sender===state.me.username;
    div.className='msg'+(mine?' mine':'');
    div.innerHTML = `<div class="meta">${escapeHtml(m.sender)} • ${formatTs(m.created_at)} ${m.read_at? '' : ''}</div>${escapeHtml(m.content)}
    ${state.isAdmin?`<div style="margin-top:6px"><button class="danger" data-del="${m.id}">Fshi</button></div>`:''}`;
    box.appendChild(div);
  }
  if(state.isAdmin){
    box.querySelectorAll('button[data-del]').forEach(btn=>{
      btn.onclick = async ()=>{ 
        const id = btn.getAttribute('data-del'); 
        try{ await api('/api/admin/message/'+id, {method:'DELETE'}); await loadThread(); }catch(e){ alert(e.message); }
      };
    });
  }
  box.scrollTop = box.scrollHeight;
}

async function loadMe(){ const me=await api('/api/me'); state.me=me; document.getElementById('meBox').textContent = `${me.display_name} (@${me.username})`; }
async function loadUsers(){ const data=await api('/api/users'); state.users=data.users; renderUsers(); }
async function loadUnread(){ const data=await api('/api/unread_counts'); state.unread=data.counts||{};
  const globalCount = state.unread['global']||0;
  const g=document.getElementById('globalBadge');
  if(globalCount>0){ g.style.display='inline-block'; g.textContent=globalCount; } else { g.style.display='none'; }
  const total = Object.values(state.unread).reduce((a,b)=>a+(typeof b==='number'?b:0),0);
  setTitleBadge(total);
  renderUsers();
}
async function loadThread(){
  let data;
  if(state.thread==='global'){ data = await api('/api/messages/global'); }
  else{ data = await api('/api/messages/thread?with_user='+encodeURIComponent(state.thread)); }
  renderMessages(data.messages);
  await loadUnread();
}
async function sendMsg(){
  const input=document.getElementById('msgInput');
  const txt=input.value.trim(); if(!txt) return;
  const receiver = state.thread==='global' ? 'global' : state.thread;
  await api('/api/messages', {method:'POST', body: JSON.stringify({receiver, content: txt})});
  input.value='';
}

function switchThread(thread, displayName){
  state.thread = thread;
  setThreadHeader(thread==='global' ? 'Global' : displayName || thread, state.unread[thread]||0);
  loadThread().catch(console.error);
}

function setupWS(){
  if(state.ws){ try{ state.ws.close(); }catch(e){} }
  const proto = location.protocol==='https:'?'wss':'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(token())}`);
  state.ws = ws;
  ws.onopen = ()=>{ /* connected */ };
  ws.onclose = ()=>{ setTimeout(setupWS, 1500); };
  ws.onmessage = async (ev)=>{
    try{
      const msg = JSON.parse(ev.data);
      if(msg.type==='message'){ 
        if((state.thread==='global' && msg.payload.receiver==='global') ||
           (state.thread!=='global' && ((msg.payload.sender===state.thread && msg.payload.receiver===state.me.username) || (msg.payload.sender===state.me.username && msg.payload.receiver===state.thread)))){
          await loadThread();
        }else{
          await loadUnread();
        }
        // Notification sound (optional)
        if("Notification" in window && Notification.permission==="granted"){
          new Notification('Mesazh i ri nga '+msg.payload.sender, { body: msg.payload.content });
        }
      }else if(msg.type==='presence'){ await loadUsers(); }
      else if(msg.type==='admin'){ await loadThread(); await loadUnread(); }
    }catch(e){ console.error(e); }
  };
}

function setupAdmin(){
  // show admin bar only if server says you are admin
  api('/api/admin/is_admin').then(d=>{
    state.isAdmin = !!d.is_admin;
    if(state.isAdmin){ document.getElementById('adminBar').style.display='flex'; }
  }).catch(()=>{});

  const modal=document.getElementById('adminModal');
  document.getElementById('btnAdminPanel').onclick=async ()=>{
    modal.style.display='flex';
    try{ const data=await api('/api/admin/overview'); document.getElementById('adminOverview').textContent = JSON.stringify(data,null,2); }catch(e){ alert(e.message); }
  };
  document.getElementById('closeAdmin').onclick=()=> modal.style.display='none';
  document.getElementById('createUser').onclick=async ()=>{
    const u=document.getElementById('newUser').value.trim();
    const p=document.getElementById('newPass').value.trim();
    try{ await api('/api/admin/create_user',{method:'POST', body: JSON.stringify({username:u,password:p})}); alert('Krijuar'); }catch(e){ alert(e.message); }
  };
  document.getElementById('blockUser').onclick=async ()=>{
    const u=document.getElementById('blockUserName').value.trim();
    try{ await api('/api/admin/block_user',{method:'POST', body: JSON.stringify({username:u, block:true})}); alert('Bllokuar'); }catch(e){ alert(e.message); }
  };
  document.getElementById('unblockUser').onclick=async ()=>{
    const u=document.getElementById('blockUserName').value.trim();
    try{ await api('/api/admin/block_user',{method:'POST', body: JSON.stringify({username:u, block:false})}); alert('Zhbllokuar'); }catch(e){ alert(e.message); }
  };
}

function setupChatPage(){
  document.getElementById('logoutBtn').onclick = ()=>{ clearToken(); location.href='/'; };
  document.getElementById('sendBtn').onclick = sendMsg;
  document.getElementById('searchUser').oninput = renderUsers;
  document.getElementById('btnGlobal').onclick = ()=>switchThread('global');
  document.getElementById('btnRefresh').onclick = ()=>loadThread();
  if("Notification" in window && Notification.permission==="default"){ Notification.requestPermission(); }
  loadMe().then(()=>Promise.all([loadUsers(), loadUnread(), loadThread()])).then(()=>{ setupWS(); setupAdmin(); });
}

document.addEventListener('DOMContentLoaded', ()=>{
  if(location.pathname.includes('chat')){ setupChatPage(); }
  else {
    document.getElementById('btnLogin')?.addEventListener('click', tryLogin);
    document.getElementById('btnRegister')?.addEventListener('click', trySignup);
  }
});
