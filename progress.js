/* The app is a single-user service. Only whitelisted, numeric course state travels. */
const courseSync=(()=>{
 const seed=JSON.parse(document.querySelector('#progressSeed').textContent)
 const fields=['c','q','master','wrong','box','enrolled']
 const localKey='agentlab-pending-v1'
 const snap=()=>{const s=shareProgress();delete s.jobs;delete s.notes;return s}
 const status=document.createElement('button')
 status.id='syncStatus';status.title='点击检查最新进度。只同步同一私人实例的课程、答题和复习状态。'
 let rev=seed.rev,stamp=seed.ts,dirty={},sending=false,lastTimer,problem=''
 const clone=x=>JSON.parse(JSON.stringify(x))
 const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b)
 function entries(map){return Object.keys(map).length>0}
 function mark(label){status.textContent=label}
 function idle(){if(entries(dirty)){mark('正在保存…');return}mark(problem||(!local?'本机存储不可用':stamp?'✓ 已同步 · '+new Date(stamp).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'进度同步就绪'))}
 function cache(){
  try{if(entries(dirty))localStorage.setItem(localKey,JSON.stringify(dirty));else localStorage.removeItem(localKey)}catch{local=false}
 }
 function delta(a,b){
  const put=(k,prev,next)=>{dirty[k]={old:dirty[k]?.old??prev,value:next}}
  if(a.d!==b.d)put('d',a.d,b.d)
  for(const f of fields)for(const [i,v] of Object.entries(b[f]||{})){
   const old=a[f]?.[i]
   if(changed(old,v))put(f+':'+i,old,v)
  }
 }
 function write(map,id,val){
  if(val===undefined)return
  const [f,i]=id.split(':')
  if(f==='d')map.d=val
  else if(fields.includes(f)&&/^[0-9-]+$/.test(i))(map[f]??={})[i]=val
 }
 const original=snap()
 try{dirty=JSON.parse(localStorage.getItem(localKey)||'{}')}catch{}
 if(seed.rev){
  // On a device's first visit, upload only local fields missing from the server.
  for(const f of fields) for(const [i,v] of Object.entries(original[f])){
   if(seed.state[f]?.[i]===undefined&&!dirty[f+':'+i])dirty[f+':'+i]={value:v}
  }
  const unified=applyProgress(S,{d:original.d,...seed.state})
  Object.assign(S,unified)
  for(const [f,pair] of Object.entries(dirty))write(S,f,pair.value)
  d=S.d
 }else if(fields.some(f=>Object.keys(original[f]||{}).length)){
  delta({},original)
 }
 let last=snap()
 function note(){
  const now=snap()
  delta(last,now);last=now
  if(!entries(dirty))return
  cache();mark('正在保存…')
  clearTimeout(lastTimer);lastTimer=setTimeout(push,150)
 }
 async function push(){
  if(sending)return
  sending=true
  const batch=clone(dirty),before={},patch={}
  for(const [k,v] of Object.entries(batch)){write(before,k,v.old);write(patch,k,v.value)}
  try{
   const resp=await fetch('/progress',{method:'POST',headers:{'Content-Type':'application/json','X-AgentLab':session},body:JSON.stringify({before,patch}),keepalive:true,signal:AbortSignal.timeout(12000)})
   if(resp.status===403){mark('请刷新后同步');return}
   if(!resp.ok)throw Error()
   const data=await resp.json()
   for(const [k,v] of Object.entries(batch)){
    if(!dirty[k])continue
    if(!changed(v.value,dirty[k].value))delete dirty[k]
    else dirty[k].old=v.value
   }
   cache()
   const refresh=data.rev!==rev||data.conflicts||entries(batch)
   if(refresh){
    rev=data.rev;stamp=data.ts
    const old=snap()
    for(const f of fields)for(const [i,v] of Object.entries(data.state[f]||{})){
      if(!dirty[f+':'+i])S[f][i]=v
    }
    last=snap()
    try{localStorage.setItem(key,JSON.stringify(S))}catch{local=false}
    if(changed(old,last)){
      menu()
      if(page===0){
       const c=document.querySelectorAll('article .check input')
       if(c.length===3)c.forEach((a,i)=>a.checked=!!S.c[d+'-'+i])
       if($('#q'))$('#q').innerHTML=quiz()
       if($('#status'))statusLine()
      }
    }
   }
   problem=data.conflicts?'同项冲突 · 已保留服务端版本':''
   if(entries(dirty)){setTimeout(push,100)}else idle()
  }catch{mark('待同步 · 点此重试')}
  finally{sending=false}
 }
 function mount(){document.querySelector('header').append(status);idle()}
 status.onclick=push
 addEventListener('online',push)
 addEventListener('focus',push)
 addEventListener('pagehide',()=>{if(entries(dirty))push()})
 document.addEventListener('visibilitychange',()=>{if(!document.hidden||entries(dirty))push()})
 setInterval(()=>{if(!document.hidden)push()},20000)
 return {mount,note}
})()
