// Connected Mind: explicit merge, no hidden upload, no audio/image or DB transfer.
const MAX=80, CATS=['preference','project','goal','fact','instruction'];
const $=id=>document.getElementById(id);
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),b=>b.toString(16).padStart(2,'0')).join('');
const stripId=({id,...data})=>data;
export function chooseMemories(memories,text){
 const counts=new Map();for(const m of memories)counts.set(m.key,(counts.get(m.key)||0)+1);
 const words=new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>1));
 return memories.filter(m=>counts.get(m.key)===1).map(m=>({m,score:[...new Set((m.key+' '+m.value).toLowerCase().split(/[^\p{L}\p{N}]+/u))].filter(w=>words.has(w)).length+(m.category==='preference'?1:0)})).sort((a,b)=>b.score-a.score).slice(0,4).map(({m})=>`${m.key}: ${m.value}`.slice(0,400));
}
export function boundedPayload(p){
 const bytes=()=>new TextEncoder().encode(JSON.stringify(p)).length;
 while(bytes()>11000&&p.history.length)p.history.splice(0,2);
 while(bytes()>11000&&p.memory?.length)p.memory.pop();
 if(bytes()>11000)delete p.profile;
 return p;
}
export function createConnected(ctx){
 let shared=[],memories=[],profile=null,selected='',loaded=false,epoch=0,older={};
 const cloudDevice=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 const local=location.origin==='http://127.0.0.1:8780';
 $('localSync').hidden=!local;$('webSyncHint').hidden=local;
 const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const scope=()=>{const x=ctx.scope();if(!x.user)throw Error('Đăng nhập trước.');return {...x,uid:x.user.uid,epoch};};
 const current=x=>{if(x.epoch!==epoch||!ctx.isCurrent(x.user))throw Error('Phiên đã thay đổi; hủy đồng bộ.');};
 const col=(x,name)=>x.F.collection(x.db,'users',x.uid,name);
 const doc=(x,name,id)=>x.F.doc(x.db,'users',x.uid,name,id);
 const read=async(x,name,field)=>{const q=x.F.query(col(x,name),x.F.orderBy(field,'desc'),x.F.limit(MAX));const snap=await x.F.getDocsFromServer(q);current(x);return snap.docs.map(d=>({id:d.id,...d.data()}));};
 async function bridge(x,path,p){current(x);const code=$('pairCode').value.trim();if(!local||!/^[a-f0-9]{32}$/.test(code))throw Error('Nhập mã ghép nối từ CMD AURA Local.');const r=await fetch('/connected/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Aura-Connect':code},body:JSON.stringify({...p,uid:x.uid}),credentials:'omit',cache:'no-store'});const d=await r.json();current(x);if(!r.ok)throw Error(d.error||'Local bridge error');return d;}
 async function refresh(){const x=scope();await ctx.quota();const [t,m,p]=await Promise.all([read(x,'connected_turns','created'),read(x,'connected_memories','key'),x.F.getDocFromServer(doc(x,'connected_profile','default'))]);current(x);shared=t;memories=m;profile=p.exists()?p.data():null;loaded=true;render();}
 function render(){
  $('connectedCounts').textContent=`${shared.length} lượt Local đã chia sẻ · ${memories.length} bộ nhớ · ${profile?'Có':'Chưa có'} hồ sơ (tối đa ${MAX} mục mỗi danh sách).`;
  const groups=new Map();for(const t of shared){if(!groups.has(t.chat))groups.set(t.chat,[]);groups.get(t.chat).push(t);}
  const list=$('sharedChats');list.replaceChildren();
  for(const [id,ts] of groups){const box=element('details',undefined,'connected-record'),sum=element('summary',`${ts[0].title} · ${ts.length} lượt`);box.append(sum);const b=element('button','Tiếp tục hội thoại này','secondary');b.onclick=()=>{if(ctx.isBusy())return;selected=id;$('contextLabel').textContent='Ngữ cảnh Local: '+ts[0].title;$('clearContext').hidden=false;ctx.view('chat');ctx.render();};box.append(b);for(const t of [...ts].reverse()){const a=element('div',undefined,'connected-turn');a.append(element('strong','Bạn · '+t.created),element('p',t.text),element('strong','Aura'),element('p',t.answer));const del=element('button','Xóa bản chia sẻ','danger');del.onclick=()=>ctx.action(async()=>{if(!confirm('Chỉ xóa bản Cloud; không xóa lịch sử Local. Tiếp tục?'))return;const x=scope();await ctx.quota();current(x);await x.F.deleteDoc(doc(x,'connected_turns',t.id));await refresh();ctx.render();});a.append(del);box.append(a);}list.append(box);}
  if(!groups.size)list.append(element('p','Chưa có lịch sử Local được chia sẻ.','muted'));
  const mem=$('sharedMemories');mem.replaceChildren();const counts=new Map();for(const m of memories)counts.set(m.key,(counts.get(m.key)||0)+1);
  for(const m of memories){const box=element('div',undefined,'connected-record');box.append(element('strong',m.key+' · '+m.category+(counts.get(m.key)>1?' · XUNG ĐỘT':'')),element('p',m.value));const del=element('button','Xóa bản chia sẻ','danger');del.onclick=()=>ctx.action(async()=>{if(!confirm('Xóa bộ nhớ Cloud này? Bản Local không bị xóa.'))return;const x=scope();await ctx.quota();current(x);await x.F.deleteDoc(doc(x,'connected_memories',m.id));await refresh();});box.append(del);mem.append(box);}if(!memories.length)mem.append(element('p','Chưa có bộ nhớ đã chia sẻ.','muted'));
  $('sharedProfile').textContent=profile?`${profile.name} · ${profile.language}\n${profile.personality}`:'Chưa xuất bản hồ sơ dùng chung.';
  if(profile){$('sharedName').value=profile.name;$('sharedPersonality').value=profile.personality;$('sharedLanguage').value=profile.language;}
 }
 async function upload(){const x=scope();await ctx.quota();const history=$('syncHistory').checked,memory=$('syncMemory').checked;if(!history&&!memory)throw Error('Chọn phạm vi đồng bộ.');if(!confirm('Đưa dữ liệu văn bản đã chọn lên Firestore? Có thể chứa thông tin cá nhân. Không gửi ảnh/audio.'))return;
  const s=await bridge(x,'export',{history,memory});current(x);
  const batch=x.F.writeBatch(x.db);for(const [name,items] of [['connected_turns',s.turns],['connected_memories',s.memories]])for(const item of items)batch.set(doc(x,name,item.id),stripId(item));
  if(s.turns.length+s.memories.length){await batch.commit();current(x);await bridge(x,'ack',{turns:s.turns.map(t=>t.id),memories:s.memories.map(m=>m.id)});}
  await refresh();ctx.status(`Đã xuất ${s.turns.length} lượt Local, ${s.memories.length} bộ nhớ. Bỏ qua mục quá dài/không hợp lệ: ${s.skipped}.${s.more?' Còn dữ liệu, bấm đồng bộ tiếp.':''}`,'ok');
 }
 async function download(useOlder=false){const x=scope();await ctx.quota();const history=$('syncHistory').checked,memory=$('syncMemory').checked;if(!history&&!memory)throw Error('Chọn phạm vi đồng bộ.');if(!confirm('Nhập bản sao từ Firestore vào SQLite? Bộ nhớ mới được đặt ở trạng thái chờ duyệt. Không ghi đè xung đột.'))return;
  const result={turns:0,memories:0,conflicts:0};const add=async p=>{const r=await bridge(x,'import',p);for(const k of Object.keys(result))result[k]+=r[k]||0;};
  const page=async(name,field)=>{const args=[x.F.orderBy(field,'desc')];if(useOlder&&older[name]===null)return [];if(useOlder&&older[name])args.push(x.F.startAfter(older[name]));args.push(x.F.limit(MAX));const snap=await x.F.getDocsFromServer(x.F.query(col(x,name),...args));current(x);older[name]=snap.size===MAX?snap.docs.at(-1):null;return snap.docs.map(d=>({id:d.id,...d.data()}));};
  if(history){const old=await page('turns','created');await add({turns:old.reverse().map(t=>({id:t.id,source:'cloud',text:t.text,answer:t.answer,language:t.language,created:t.created?.toDate?.().toISOString()||new Date().toISOString()}))});const t=await page('connected_turns','created');await add({turns:t.reverse().map(t=>({...t,source:'shared'}))});}
  if(memory){const m=await page('connected_memories','key');await add({memories:m});}
  ctx.status(`Đã nhập ${result.turns} lượt, ${result.memories} bộ nhớ chờ duyệt. ${result.conflicts} xung đột giữ nguyên Local. Tải lại trang AURA Local để xem.`,'ok');
 }
 $('refreshConnected').onclick=()=>ctx.action(async()=>{await refresh();ctx.status('Đã đọc dữ liệu dùng chung.','ok');});
 $('pushConnected').onclick=()=>ctx.action(upload);$('pullConnected').onclick=()=>ctx.action(()=>download(false));$('pullOlder').onclick=()=>ctx.action(()=>download(true));
 $('publishLocalProfile').onclick=()=>ctx.action(async()=>{const x=scope();await ctx.quota();if(!confirm('Ghi đè hồ sơ dùng chung bằng tên, tính cách và ngôn ngữ Local?'))return;const s=await bridge(x,'export',{profile:true});current(x);await x.F.setDoc(doc(x,'connected_profile','default'),s.profile);await refresh();ctx.status('Đã xuất hồ sơ Local.','ok');});
 $('applyCloudProfile').onclick=()=>ctx.action(async()=>{const x=scope();await refresh();current(x);if(!profile)throw Error('Chưa có hồ sơ cloud.');if(!confirm('Áp dụng tên, tính cách và ngôn ngữ trả lời Cloud vào Local? Không đổi model, micro hay giọng đọc.'))return;await bridge(x,'import',{profile});ctx.status('Đã áp dụng. Tải lại AURA Local.','ok');});
 $('sharedProfileForm').onsubmit=e=>{e.preventDefault();ctx.action(async()=>{const x=scope();await ctx.quota();if(!confirm('Xuất bản hồ sơ dùng chung này?'))return;current(x);await x.F.setDoc(doc(x,'connected_profile','default'),{name:$('sharedName').value.trim(),personality:$('sharedPersonality').value.trim(),language:$('sharedLanguage').value});await refresh();ctx.status('Đã lưu hồ sơ dùng chung.','ok');});};
 $('sharedMemoryForm').onsubmit=e=>{e.preventDefault();ctx.action(async()=>{const x=scope();await ctx.quota();const key=$('memoryKey').value.trim(),category=$('memoryCategory').value,value=$('memoryValue').value.trim();if(!/^[a-z0-9_]{1,80}$/.test(key)||!CATS.includes(category)||!value||value.length>400)throw Error('Khóa a-z, 0-9, dấu _, nội dung 1-400 ký tự.');if(!confirm('Lưu bộ nhớ dùng chung? Không lưu mật khẩu hay thông tin bí mật.'))return;const id=await hash([key,category,value]);current(x);await x.F.setDoc(doc(x,'connected_memories',id),{key,category,value});$('memoryValue').value='';await refresh();ctx.status('Đã lưu bộ nhớ cloud.','ok');});};
 function clearContext(){selected='';$('contextLabel').textContent='Ngữ cảnh: hội thoại cloud';$('clearContext').hidden=true;ctx.render();}
 $('clearContext').onclick=()=>{if(!ctx.isBusy())clearContext();};
 return {refresh,selected:()=>selected,thread:()=>selected?shared.filter(t=>t.chat===selected).slice().reverse():null,async saveTurn(turn,thread){const x=scope();const existing=shared.find(t=>t.chat===thread);if(!existing)throw Error('Không tìm thấy hội thoại dùng chung.');const d={device:cloudDevice,chat:thread,title:existing.title,text:turn.text,answer:turn.answer,language:({'vi':'vi-VN','en':'en-US','ja':'ja-JP'}[turn.language]||'auto'),created:new Date().toISOString()};const id=await hash([cloudDevice,crypto.randomUUID(),d]);current(x);await x.F.setDoc(doc(x,'connected_turns',id),d);current(x);shared.unshift({id,...d});shared=shared.slice(0,MAX);render();},clear(){epoch++;shared=[];memories=[];profile=null;loaded=false;older={};clearContext();$('pairCode').value='';$('syncHistory').checked=false;$('syncMemory').checked=false;$('useSharedMemory').checked=false;$('sharedName').value='';$('sharedPersonality').value='';$('sharedLanguage').value='auto';$('memoryKey').value='';$('memoryValue').value='';render();},async augment(p){if($('useSharedMemory').checked&&!loaded)await refresh();if(selected)p.history=shared.filter(t=>t.chat===selected).slice(0,3).reverse().flatMap(t=>[{role:'user',content:t.text.slice(0,1000)},{role:'assistant',content:t.answer.slice(0,1000)}]);if($('useSharedMemory').checked){p.memory=chooseMemories(memories,p.text);if(profile)p.profile=profile;}while(p.history.reduce((n,x)=>n+x.content.length,0)+p.text.length>6000)p.history.splice(0,2);return boundedPayload(p);}};
}
