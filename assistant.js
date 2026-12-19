(()=>{
 const el=(tag,cls,text)=>{let n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n}
 const open=el('button','askLauncher','✦  学习助手')
 const pop=el('button','askPop','✦ 问 AI')
 const panel=el('section','askPanel')
 panel.id='assistant';panel.setAttribute('aria-label','学习助手')
 panel.innerHTML=`<div class="askTop"><strong>✦　学习助手</strong><button id="clearChat">新对话</button><button id="hideChat" aria-label="收起助手">×</button></div>
 <div id="scope"></div><div id="chatLog" aria-live="polite"></div>
 <form id="askForm"><div id="refText"></div><div class="askInput">
 <textarea maxlength="2000" rows="2" placeholder="哪里没看懂？可以直接问我…" aria-label="向学习助手提问"></textarea>
 <div><button type="button" id="pick">◎ 指向课文</button><button type="submit" class="primary">发送 ↑</button></div></div>
 <small>Codex 会收到问题、引用、课程上下文和本线程最近四轮，以及启用后召回的记忆。</small></form>`
 document.body.append(open,pop,panel)
 const get=s=>panel.querySelector(s),box=get('textarea'),log=get('#chatLog'),form=get('form')
 open.setAttribute('aria-controls',panel.id);open.setAttribute('aria-expanded','false')
 let citation='',picking=false,pointed,pending=null,fail='',sel='',thread=[],anchor=null
 const storage='agentlab-assistant-1'
 try{let saved=JSON.parse(localStorage.getItem(storage));if(Array.isArray(saved))thread=saved.filter(x=>x&&['topic','quote','question','reply'].every(k=>typeof x[k]==='string')).slice(-30)}catch{}
 function persist(){try{localStorage.setItem(storage,JSON.stringify(thread.slice(-30)))}catch{}}
 function scope(){
  let i=page===6?coachDay:page===4&&card?card.i:page===5?focusDay:d
  let topic=page===1?'实验室 · '+($('#choices .active')?.textContent||''):page===3?'求职准备':page===2?'错题本':'Day '+num(i)+' · '+D[i][0]
  let context=page===1?$('#viz')?.innerText:page===3||page===2?'':page===4&&card?card.question:page===6?promptSet(i)[0]:[D[i][1],D[i][2],guides[i][0],guides[i][1]].join('\n')
  if(page===0&&$('#learn')){
   const lesson=$('#learn').cloneNode(true)
   lesson.querySelectorAll('button').forEach(n=>n.remove())
   context+='\n课程原文与例题参数（沿用原题数字、公式和损失定义）：\n'+lesson.textContent.trim()
  }
  return {topic,context:Array.from(context||'').slice(0,3400).join('')}
 }
 function sync(){
  get('#scope').textContent=anchor?.topic||scope().topic
  const ref=get('#refText');ref.replaceChildren()
  if(citation){
   const remove=el('button','','×');remove.type='button';remove.setAttribute('aria-label','取消引用')
   remove.onclick=()=>{citation='';anchor=null;highlight();sync()}
   ref.append(el('span','',citation),remove)
  }
  const busy=!!pending
  get('[type=submit]').disabled=busy
  get('#clearChat').disabled=busy
  get('[type=submit]').textContent=busy?'思考中…':'发送 ↑'
 }
 function highlight(node){document.querySelectorAll('.askFocus').forEach(x=>x.classList.remove('askFocus'));node?.classList.add('askFocus')}
 function setOpen(on){
  document.body.classList.toggle('withChat',on);open.setAttribute('aria-expanded',String(on))
  if(on){open.textContent='✦  学习助手';sync();log.scrollTop=log.scrollHeight}
  else highlight()
 }
 function cite(text,node){
  citation=text.trim().slice(0,2200);anchor=scope()
  if(node?.closest('#lab'))anchor.context=('当前实验：'+$('#viz').innerText+'\n'+anchor.context).slice(0,3500)
  highlight(node);setOpen(true);pop.hidden=true
  box.focus({preventScroll:true})
 }
 function render(){
  log.replaceChildren()
  if(!thread.length&&!pending&&!fail){
   log.append(el('h3','','想弄懂哪一段？'),el('p','','点标题旁的「讲解」，或选中课文后点「问 AI」。也可以用下方的「指向课文」选一段。'))
   if(page===0){let quick=el('button','askQuick',guides[d][0]);quick.onclick=()=>explainNode($('#case h2'));log.append(quick)}
  }
  const question=t=>{log.append(el('small','',t.topic));if(t.quote)log.append(el('blockquote','',t.quote));log.append(el('div','askMine',t.question))}
  thread.forEach(t=>{
   question(t)
   let response=el('div','askReply')
   function prose(text){
    text.split(/(\*\*[^\n]+?\*\*|`[^`\n]+`)/g).forEach((bit,k)=>{
     if(!bit)return
     if(k%2===0)response.append(document.createTextNode(bit))
     else if(bit.startsWith('**'))response.append(el('strong','',bit.slice(2,-2)))
     else response.append(el('code','',bit.slice(1,-1)))
    })
   }
   const body=t.reply.replace(/\r\n/g,'\n')
   const fence=/^[ \t]*```([^\n`]*)\n([\s\S]*?)(?:^[ \t]*```[ \t]*(?=\n|$)|(?![\s\S]))/gm
   let cursor=0
   for(const match of body.matchAll(fence)){
    prose(body.slice(cursor,match.index))
    const snippet=match[2].replace(/\n$/,'')
    const block=el('div','askSnippet'),bar=el('div','askCodeBar'),pre=el('pre','',snippet)
    const copy=el('button','','复制代码')
    copy.onclick=async()=>{
     try{await navigator.clipboard.writeText(snippet);copy.textContent='已复制'}
     catch{let range=document.createRange();range.selectNodeContents(pre);let selection=getSelection();selection.removeAllRanges();selection.addRange(range);copy.textContent='已选中，按 ⌘C'}
     setTimeout(()=>copy.textContent='复制代码',2000)
    }
    bar.append(el('span','',match[1].trim()||'代码'),copy);block.append(bar,pre);response.append(block)
    cursor=match.index+match[0].length
   }
   prose(body.slice(cursor))
   log.append(response)
   const pin=el('button','pinMemory','＋ 记入宫殿')
   pin.onclick=()=>Palace.open('rooms','',{room:'知识库',body:t.reply.slice(0,500)})
   log.append(pin)
   if(t.run){
    const path=el('button','pinMemory','执行过程 ↗')
    path.onclick=()=>Palace.open('trace',t.run)
    log.append(path)
   }
  })
  if(pending){question(pending);log.append(el('div','thinking','正在结合课文解答…'))}
  if(fail)log.append(el('p','bad',fail))
  sync();log.scrollTop=log.scrollHeight
 }
 async function send(q){
  if(pending)return
  const question=q.trim()||(citation?'请解释这段内容，结合本课举例。':'')
  if(!question){box.focus();return}
  const current={...(anchor||scope()),question,quote:citation}
  const history=thread.slice(-4).map(t=>({question:(t.topic+' '+t.quote.slice(0,280)+' '+t.question).slice(0,2000),reply:t.reply.length<=12000?t.reply:t.reply.slice(0,8000)+'\n[历史回复中段已省略]\n'+t.reply.slice(-3900)}))
  pending=current;fail='';box.value='';anchor=null;citation='';render()
  try{
   const item=await Palace.ask(current,history)
   thread.push(item);thread=thread.slice(-30);persist()
  }catch(e){
   fail=e instanceof TypeError?'未连接到本机服务，请重新启动 Agent Lab。':e.message
   if(!box.value&&!citation){box.value=question;citation=current.quote;anchor={topic:current.topic,context:current.context}}
   else fail+=' 上次问题：'+question
  }finally{
   pending=null;render()
   if(!fail&&log.querySelector('.askReply'))log.scrollTop+=Array.from(log.querySelectorAll('.askReply')).at(-1).getBoundingClientRect().top-log.getBoundingClientRect().top-12
   if(!document.body.classList.contains('withChat')){open.textContent=fail?'重试提问':'● 查看回复'}
  }
 }
 function plain(n){let copy=n.cloneNode(true);copy.querySelectorAll('button,input,textarea,select,iframe,details:not([open])').forEach(x=>x.remove());return copy.textContent.trim()}
 function explainNode(n){
  if(!n)return
  let text=plain(n)
  if(n.matches('h2,h3')&&n.nextElementSibling?.matches('p')&&n.closest('#case,#learn,#practice'))text+='\n'+plain(n.nextElementSibling)
  let auto=!box.value.trim()&&!pending
  cite(text,n)
  if(auto)send('请通俗讲解这里，用本课原例一步步说明，沿用原题数据和公式。')
 }
 function decorate(){
  if(previousPage!==$('article').firstElementChild){previousPage=$('article').firstElementChild;if(!pending&&!thread.length&&!fail)render()}
  document.querySelectorAll('#case h2,#learn h2,#learn h3,#practice h2,#viz h2').forEach(n=>{
   if(n.querySelector('.explain')||n.closest('#trace'))return
   let btn=el('button','explain','✦ 讲解')
   btn.title='引用这段课文并请 Codex 解释'
   btn.onclick=()=>explainNode(n);n.append(btn)
  })
  sync()
 }
 let raf,previousPage
 new MutationObserver(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(decorate)}).observe($('article'),{subtree:true,childList:true})
 decorate();render()
 pop.hidden=true
 open.onclick=()=>{render();setOpen(true);box.focus({preventScroll:true})}
 get('#hideChat').onclick=()=>setOpen(false)
 Palace.init(thread,(items,show=true)=>{
  thread=items;persist();citation=fail=box.value='';anchor=null;highlight();render();if(show)setOpen(true)
 })
 get('#clearChat').onclick=()=>Palace.fresh()
 form.onsubmit=e=>{e.preventDefault();send(box.value)}
 box.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();send(box.value)}}
 const hint=el('button','pickHint','点选课文、算式或实验数据　·　取消 ×');hint.hidden=true;document.body.append(hint)
 function pick(on){
  picking=on;document.body.classList.toggle('picking',on);hint.hidden=!on;pop.hidden=true
  pointed?.classList.remove('pointed');pointed=null;setOpen(!on)
 }
 hint.onclick=()=>pick(false);get('#pick').onclick=()=>pick(true)
 function target(n){return n.closest('article')&&!n.closest('button,a,input,textarea,select')?n.closest('p,h1,h2,h3,pre,table,summary,li,.thought,.tri,#trace,#bars,#values,.grade,blockquote,section.card'):null}
 document.addEventListener('pointermove',e=>{if(!picking)return;pointed?.classList.remove('pointed');pointed=target(e.target);pointed?.classList.add('pointed')})
 document.addEventListener('click',e=>{
  if(!picking||hint.contains(e.target))return
  e.preventDefault();e.stopImmediatePropagation()
  const n=target(e.target)
  if(n){pick(false);cite(plain(n),n)}
 },true)
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('#palace[open]')){if(picking)pick(false);else setOpen(false);pop.hidden=true}})
 function positionAsk(){
  let s=window.getSelection();pop.hidden=true
  if(picking||!s.rangeCount||s.isCollapsed||!$('article').contains(s.anchorNode)||!$('article').contains(s.focusNode)||document.activeElement.matches('input,textarea'))return
  sel=s.toString().trim();if(!sel)return
  let b=s.getRangeAt(0).getBoundingClientRect()
  if(b.bottom<0||b.top>innerHeight)return
  pop.style.left=Math.max(8,Math.min(innerWidth-105,b.left))+'px'
  pop.style.top=Math.max(5,b.top>50?b.top-46:Math.min(innerHeight-46,b.bottom+5))+'px'
  pop.hidden=false
 }
 document.addEventListener('selectionchange',positionAsk)
 pop.onmousedown=e=>e.preventDefault()
 pop.onclick=()=>{const n=window.getSelection().anchorNode?.parentElement;cite(sel,n?.closest('p,pre,h2,h3,table'));window.getSelection().removeAllRanges()}
 window.addEventListener('scroll',()=>{if(!pop.hidden)positionAsk()},{passive:true})
})()
