(()=>{
 const btn=document.createElement('button')
 btn.textContent='恢复迁移数据'
 btn.className='primary'
 btn.onclick=async()=>{
  if(!confirm('将导入本次迁移的课程和对话，替换本浏览器当前学习记录。请确认已备份本浏览器里的新进度。'))return
  try{
   const res=await fetch('/incoming',{method:'POST',headers:{'X-AgentLab':session,'Content-Type':'application/json'},body:'{}'})
   if(!res.ok)throw Error('快照不可用')
   const data=await res.json()
   const old={}
   const keys=['agent-lab-sh-21-v1','agentlab-assistant-1','al-legacy','al-owner-v1','al-thread-v1','al-enabled']
   for(const k of keys)old[k]=localStorage.getItem(k)
   try{
    for(const k of keys){if(data[k]!=null)localStorage.setItem(k,data[k]);else localStorage.removeItem(k)}
   }catch(e){for(const k of keys){if(old[k]!=null)localStorage.setItem(k,old[k]);else localStorage.removeItem(k)}throw e}
   await fetch('/imported',{method:'POST',headers:{'X-AgentLab':session,'Content-Type':'application/json'},body:JSON.stringify({owner:data['al-owner-v1']})})
   location.replace('/')
  }catch(e){alert('恢复失败，请检查服务和快照。'+e.message)}
 }
 const notice=document.createElement('div')
 notice.className='card'
 notice.textContent='检测到待恢复的个人学习快照。 '
 notice.append(btn)
 document.querySelector('main').prepend(notice)
})()
