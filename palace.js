const Palace=(()=>{
 const rooms=['个人档案','知识库','易错点','项目经验','面试训练']
 const glyph=['人','知','错','项','练']
 const names={restore:'恢复短期记忆',retrieve:'检索长期记忆',assemble:'组装上下文',teach:'Codex 讲解',extract:'整理候选记忆',remember:'更新会话',commit:'保存检查点'}
 const uuid=()=>crypto.randomUUID().replaceAll('-','')
 const stored=(key)=>{let id=localStorage.getItem(key);if(!id){id=uuid();localStorage.setItem(key,id)}return id}
 const owner=stored('al-owner-v1')
 let tid=stored('al-thread-v1'), enabled=localStorage.getItem('al-enabled')!=='no'
 let db={threads:[],logs:[],cards:[]},tab='rooms',room='',trace=[],running=false,liveQuery='',started=0,logID='',loadThread,selected=[],legacy=null
 const dialog=document.createElement('dialog')
 dialog.id='palace'
 dialog.innerHTML=`<div class="phead split"><div><small>AGENT LAB　 /　 LANGGRAPH</small><h2>记忆宫殿</h2></div><button id="pclose" aria-label="关闭记忆宫殿">×</button></div>
 <div class="pnav row"><button data-tab="rooms">长期记忆</button><button data-tab="threads">会话记录</button><button data-tab="trace">执行过程</button><label><input type=checkbox class="memoryToggle">启用长期记忆</label></div>
 <div id="pError" role=status></div><div id="pbody"></div>`
 document.body.append(dialog)
 const by=s=>dialog.querySelector(s),esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const time=ts=>new Date(ts).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
 const warn=msg=>by('#pError').textContent=msg
 const headers=()=>({'Content-Type':'application/json','X-AgentLab':session,'X-Learner':owner})
 async function api(op='list',extra={}){
  const r=await fetch('/palace',{method:'POST',headers:headers(),body:JSON.stringify({op,...extra})})
  const data=await r.json()
  if(!r.ok)throw Error(data.error||'请刷新页面后重试')
  if(data.cards){db=data;indicators()}
  return data
 }
 function indicators(){
  for(let e of document.querySelectorAll('.memoryToggle'))e.checked=enabled
  let count=db.cards.filter(c=>!c.active).length
  const btn=document.getElementById('pDock')
  if(btn)btn.textContent='记忆宫殿'+(count?' · '+count+' 待确认':'')
  const live=document.getElementById('pLive')
  if(live){
   let current=trace.find(x=>x.status==='running')
   live.textContent=running?(current?names[current.node]:'正在连接')+' · '+((Date.now()-started)/1000).toFixed(0)+'s ↗':'执行过程 ↗'
   live.classList.toggle('activeRun',running)
  }
 }
 function toggle(value){
  enabled=value;localStorage.setItem('al-enabled',value?'yes':'no');indicators()
  if(dialog.open)warn(value?'后续提问可使用已确认记忆。':'后续提问仅使用课程和当前会话，暂停长期召回与提取。')
 }
 dialog.addEventListener('change',e=>{if(e.target.matches('.memoryToggle'))toggle(e.target.checked)})
 function open(view='rooms',id='',quick=null){
  tab=view;logID=id;warn('')
  if(!dialog.open)dialog.showModal()
  paint()
  if(quick)edit(quick)
  api().then(()=>{if(dialog.open&&!by('#editCard')&&!by('#pSearch')?.value)paint()}).catch(e=>warn(e.message))
 }
 function paint(){
  indicators()
  for(let b of dialog.querySelectorAll('[data-tab]'))b.classList.toggle('active',b.dataset.tab===tab)
  by('#pbody').innerHTML=tab==='rooms'?catalogue():tab==='threads'?threads():timeline()
 }
 function catalogue(){
  const count=db.cards.length,pending=db.cards.filter(c=>!c.active).length
  return `<div class="ptitle split"><div><b>已确认 ${count-pending} 条 · 待确认 ${pending} 条</b><p>跨会话检索只使用已确认的内容。新对话会保留这些记忆。</p></div><button class=primary data-do="create">＋ 新增记忆</button></div>
  <div class="chambers">${rooms.map((name,i)=>`<button data-room="${name}" aria-pressed="${room===name}"><span>${glyph[i]}</span><b>${name}</b><small>${db.cards.filter(c=>c.room===name).length} 条</small></button>`).join('')}</div>
  <form id="findForm" class="row"><button type=button data-room="" class="${room===''?'active':''}">全部</button><button type=button data-room="pending" class="${room==='pending'?'active':''}">待确认</button><input id="pSearch" placeholder="输入问题，预览本地召回…" maxlength=500><button class="outline">检索预览</button></form>
  <div id="pEdit"></div><div id="pCards">${cardList()}</div>
  <details><summary>从已有的薄弱项、笔记与面试记录整理</summary><p>只在本机预览，点击后可以编辑，确认保存才会用到问答中。</p>${imports()}</details>
  <p class=pfine>本机 SQLite · BGE 中文向量 + 关键词 · 每次最多 4 条。关闭长期记忆不清除会话中的既有内容。删除记忆后，原对话如仍含相关文字，可在会话记录中另行删除。</p>`
 }
 function imports(){
  selected=[]
  for(let [i,[name]] of D.entries()){
   if(S.notes[i]?.trim?.())selected.push({room:'知识库',body:name+' · '+S.notes[i]})
   if(S.wrong[i]&&!S.q[i])selected.push({room:'易错点',body:name+' · 我需要复习：'+D[i][4]+' '+D[i][7]})
  }
  for(let rows of Object.values(S.tutoring||{})){
   const t=rows.at?.(-1)
   if(t?.score<75)selected.push({room:'面试训练',body:'需要巩固：'+t.question+' '+t.correction})
  }
  return selected.map((x,i)=>`<button class="importCard" data-import="${i}">${esc(x.room)} · ${esc(x.body.slice(0,70))}　＋</button>`).join('')||'<small>还没有可整理的记录。</small>'
 }
 function cardList(found=null){
  const list=found?found.map(h=>({...db.cards.find(c=>c.id===h.id),hit:h})).filter(c=>c.id):db.cards.filter(c=>!room||(room==='pending'?!c.active:room===c.room)).sort((a,b)=>a.active-b.active)
  return (found?'<p>候选记忆不参与检索。这里展示没有课程加权时的前四项。</p>':'')+(list.map(c=>`<div class="memcard"><small>${esc(c.room)} · ${c.active?'已确认':'待确认'} · ${esc(c.source)} · ${time(c.updated)}</small><p>${esc(c.body)}</p>${c.hit?'<small>'+esc(c.hit.reason)+' · 向量相似度 '+c.hit.similarity+'</small>':''}<div class=row><button data-edit="${c.id}">${c.active?'编辑':'审核并保存'}</button><button data-remove="${c.id}">${c.active?'删除':'忽略'}</button></div></div>`).join('')||'<div class=pempty>这里还没有记录。试着保存「我熟悉 React，希望用前端例子讲解状态管理」。</div>')
 }
 function edit(c={}){
  warn('')
  by('#pEdit').innerHTML=`<form id=editCard data-id="${c.id||''}"><select aria-label="记忆分区">${rooms.map(n=>'<option '+(n===(c.room||room)?'selected':'')+'>'+n+'</option>').join('')}</select><textarea required maxlength=500 placeholder="一条记忆只写一个事实，最多 500 字">${esc((c.body||'').slice(0,500))}</textarea><button class=primary>确认保存</button><button type=button data-do=cancel>取消</button></form>`
  by('#editCard textarea').focus()
 }
 function threads(){
  return `<div class="ptitle split"><div><b>当前线程 · ${tid.slice(0,8)}</b><p>同一线程带入最近 4 轮，恢复时显示最近 30 轮。不同线程共享已确认的长期记忆。</p></div><button data-do="new" class=primary>＋ 新对话</button></div>`+
   (legacy&&legacy.id!==tid?`<div class="memcard split"><b>升级前的本地对话</b><button data-do="legacy">恢复副本</button><button data-do="discard">删除副本</button></div>`:'')+
   (db.threads.map(t=>`<div class="memcard split"><div><small>${time(t.ts)} · ${t.n} 轮 · ${t.id.slice(0,8)} ${t.id===tid?' · 当前':''}</small><div>${esc(t.title)}</div></div><div><button data-switch="${t.id}">打开</button><button data-forget="${t.id}">删除</button></div></div>`).join('')||'<p class=pempty>发出一次提问后，这里就会出现可恢复的会话。</p>')
 }
 function timeline(){
  let past=db.logs.find(l=>l.id===logID)
  if(!past&&!trace.length)past=db.logs[0]
  if(logID&&!past)return '<p>此记录已超出最近 50 次执行的保留范围。</p><button data-tab=trace>最近执行</button>'
  let items=past?past.trace:trace
  let chosen=past?.id||''
  const selector=`<select id=runChoice aria-label="选择执行记录">${trace.length?'<option value="">'+(running?'执行中':'本次执行')+' · '+esc(liveQuery.slice(0,35))+'</option>':''}${db.logs.map(r=>`<option value="${r.id}" ${chosen===r.id?'selected':''}>${time(r.ts)} · ${esc(r.question.slice(0,35))}</option>`).join('')}</select>`
  const plan=['restore','retrieve','assemble','teach','extract','remember','commit']
  const rows=plan.map((key,i)=>{
   let x=items.find(t=>t.node===key)
   let status=x?.status||(items.some(t=>plan.indexOf(t.node)>i)?'skip':'waiting')
   let more=''
   if(x?.titles?.length)more='<details><summary>本轮带入的问题</summary>'+x.titles.map(z=>'<p>'+esc(z)+'</p>').join('')+'</details>'
   if(x?.hits?.length)more=x.hits.map(h=>{let m=db.cards.find(c=>c.id===h.id);return `<div class="hit"><small>${esc(h.reason)} · 向量相似度 ${h.similarity}</small><div>${!m?'原记录已删除':m.updated!==h.updated?'原记录已修改':esc(m.body)}</div></div>`}).join('')
   if(x?.budget){
    const total=Object.values(x.budget).reduce((v,b)=>v+b,0)||1
    more=Object.entries(x.budget).map(([label,size])=>`<div class="budget"><span>${esc(label)}</span><i><i style="width:${100*size/total}%"></i></i><b>${size}</b></div>`).join('')
   }
   if(x?.candidate)more='<button class=outline data-room="pending">查看待确认记忆</button>'
   return `<div class="step ${status}"><span>${status==='done'?'✓':status==='failed'?'!':i+1}</span><div><div class=split><b>${names[key]}</b><small>${x&&status!=='running'?(key==='commit'?'总计 ':'')+x.ms+' ms':status==='skip'?'已跳过':status==='running'?'执行中':''}</small></div><small>${esc(x?.info||'')}</small>${more}</div></div>`
  }).join('')
  return `<div class="ptitle split"><b>LangGraph · 执行路径</b>${items.length?selector:''}</div>${items.length?'':'<p>提问后可以实时查看节点，或者点击助手回复下方的「执行过程」。</p>'}<div class=route>${rows}</div><p class=pfine>Token 采用 o200k_base 分项估算，未计 Codex 运行环境开销。耗时为本地实测，末项为整次运行时间。保存最近 50 次执行。</p>`
 }
 dialog.addEventListener('change',e=>{if(e.target.id==='runChoice'){logID=e.target.value;paint()}})
 dialog.addEventListener('submit',async e=>{
  e.preventDefault();warn('')
  try{
   if(e.target.id==='editCard'){
    const f=e.target,body=f.querySelector('textarea').value.trim()
    if(!body)throw Error('请输入记忆内容。')
    await api('save',{body,room:f.querySelector('select').value,id:f.dataset.id||undefined})
    room='';paint()
   }else{
    const query=by('#pSearch').value.trim()
    by('#pCards').innerHTML=cardList(query?(await api('search',{query})).hits:null)
   }
  }catch(e){warn(e.message)}
 })
 function change(id,messages){
  if(running)throw Error('请等当前问答结束后再切换会话。')
  trace=[];document.getElementById('pProgress').textContent='';tid=id;localStorage.setItem('al-thread-v1',tid);loadThread(messages);dialog.close()
 }
 function fresh(){change(uuid(),[])}
 dialog.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return
  warn('')
  try{
   const x=b.dataset
   if(b.id==='pclose')dialog.close()
   if(x.tab){tab=x.tab;logID='';paint()}
   if(x.room!==undefined){room=x.room;tab='rooms';paint()}
   if(x.do==='create')edit()
   if(x.do==='cancel')by('#pEdit').replaceChildren()
   if(x.do==='new')fresh()
   if(x.do==='legacy')change(uuid(),legacy.messages)
   if(x.do==='discard'&&confirm('删除升级前的聊天副本？')){legacy=null;localStorage.removeItem('al-legacy');paint()}
   if(x.edit)edit(db.cards.find(c=>c.id===x.edit))
   if(x.import)edit(selected[+x.import])
   if(x.remove&&confirm('移除这条记忆？已有对话内容会保留。')){await api('delete',{id:x.remove});paint()}
   if(x.switch){b.disabled=true;b.textContent='恢复中…';change(x.switch,(await api('thread',{thread:x.switch})).messages)}
   if(x.forget&&confirm('删除该会话、检查点和执行记录？独立记忆仍会保留。')){
    await api('forget',{thread:x.forget});trace=[]
    if(tid===x.forget)fresh()
    paint()
   }
  }catch(e){warn(e.message)}
 })
 function init(messages,restore){
  loadThread=restore
  let extra=document.createElement('div')
  extra.id='pTools'
  extra.innerHTML='<div class="split"><button id=pDock>记忆宫殿</button><button id=pLive>执行过程 ↗</button></div><label><input type=checkbox class=memoryToggle>长期记忆</label><button id=pSessions>历史会话</button><div id=pProgress></div>'
  document.querySelector('#scope').after(extra)
  document.querySelector('#pDock').onclick=()=>open()
  document.querySelector('#pLive').onclick=()=>open('trace')
  document.querySelector('#pSessions').onclick=()=>open('threads')
  extra.querySelector('input').onchange=e=>toggle(e.target.checked)
  try{
   legacy=JSON.parse(localStorage.getItem('al-legacy')||'null')
   if(messages.length&&!messages.some(m=>m.run)&&!legacy){
    legacy={id:uuid(),messages};localStorage.setItem('al-legacy',JSON.stringify(legacy))
   }
  }catch{}
  indicators()
  const original=tid
  api().then(async()=>{
   if(db.threads.some(t=>t.id===original)){
    const saved=(await api('thread',{thread:original})).messages
    if(original===tid&&!running&&saved.length&&saved.at(-1).run!==messages.at(-1)?.run)restore(saved,false)
   }
  }).catch(e=>{document.getElementById('pProgress').textContent=e.message})
 }
 async function ask(current,history){
  if(running)throw Error('上一轮还未结束')
  running=true;trace=[];logID='';liveQuery=current.question;started=Date.now()
  const line=document.getElementById('pProgress')
  indicators()
  const timer=setInterval(indicators,1000)
  const refresh=()=>{if(dialog.open&&tab==='trace'&&!logID)paint()}
  refresh()
  try{
   const res=await fetch('/run',{method:'POST',headers:headers(),body:JSON.stringify({...current,history,thread:tid,enabled}),signal:AbortSignal.timeout(270000)})
   if(!res.ok)throw Error((await res.json()).error)
   let buf='',result
   for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
    buf+=chunk
    const events=buf.split('\n');buf=events.pop()
    for(const raw of events){
     if(!raw.trim())continue
     const evt=JSON.parse(raw)
     if(evt.error)throw Error(evt.error)
     if(evt.result){result=evt.result;continue}
     let old=trace.findIndex(x=>x.node===evt.node)
     if(old<0)trace.push(evt);else trace[old]=evt
     line.textContent=names[evt.node]+' · '+(evt.info||'执行中')
     refresh();indicators()
    }
   }
   if(!result?.item)throw Error('连接中断。请稍后打开历史会话查看结果。')

   return result.item
  }catch(e){line.textContent='本次运行未完成';throw e}
  finally{
   clearInterval(timer);running=false;indicators()
   api().then(refresh).catch(()=>{})
  }
 }
 return {init,open,fresh,ask}
})()
