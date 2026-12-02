'use strict';
let dayOverviewOpen=false,dayOverviewDate='';
function overviewBlocks(section,entries){
 const occurrences=new Map(),blocks=[];
 const saved=state.completedPlans?.[date()]?.[section],current=runs[section]?.exerciseRepeat||runs[section];
 if(saved&&entries===current?.plan&&!current.unifiedBall&&!current.repeatMode&&current.phase!=='done')saved.filter(d=>d.set===1).forEach(d=>{const signature=JSON.stringify([d.kind,d.key,d.work,d.total]);occurrences.set(signature,(occurrences.get(signature)||0)+1)});
 entries.forEach((d,index)=>{
  if(d.set!==1)return;
  const signature=JSON.stringify([d.kind,d.key,d.work,d.total]),occurrence=occurrences.get(signature)||0;occurrences.set(signature,occurrence+1);
  blocks.push({id:JSON.stringify([signature,occurrence]),key:d.key,kind:d.kind,total:d.total,work:d.work,rest:d.rest,colourSets:entries.slice(index,index+d.total).filter(row=>row.colour===true).length,start:index,indices:Array.from({length:d.total},(_,n)=>index+n)});
 });
 return blocks;
}
function overviewLedger(){
 if(state.overviewDay?.day!==date()||!state.overviewDay.sections||typeof state.overviewDay.sections!=='object'||Array.isArray(state.overviewDay.sections))state.overviewDay={day:date(),sections:{}};
 return state.overviewDay.sections;
}
function overviewCredits(section,block){
 const stored=overviewLedger()[section]?.[block.id];
 return Array.isArray(stored?.completed)?[...new Set(stored.completed.filter(n=>Number.isInteger(n)&&n>=1&&n<=block.total))]:[];
}
function storeOverviewCredits(section,block,sets){
 if(!sets.length)return;
 const ledger=overviewLedger(),old=ledger[section];
 const rows=old&&typeof old==='object'&&!Array.isArray(old)?old:{};
 const existing=overviewCredits(section,block),completed=[...new Set([...existing,...sets])];
 if(completed.length!==existing.length||rows[block.id]?.colourSets!==block.colourSets)rows[block.id]={key:block.key,kind:block.kind,total:block.total,work:block.work,rest:block.rest,colourSets:block.colourSets,completed};
 ledger[section]=rows;
}
function recordOverviewSet(value,index){
 if(!value||value.day!==date())return;
 const block=overviewBlocks(value.section,value.plan).find(b=>b.indices.includes(index));if(!block)return;
 storeOverviewCredits(value.section,block,[value.plan[index].set]);
}
function overviewExtraSeconds(value){
 if(value?.section!=='juggling'||value.day!==date()||!value.extraSeconds||!['count','work'].includes(value.phase))return 0;
 const remaining=value.paused?value.remaining:Math.max(0,(value.deadline-Date.now())/1000);
 return Math.max(0,Math.ceil((value.phase==='count'?value.extraSeconds:0)+remaining));
}
function overviewSeconds(section,entries,value,blocks){
 if(section==='juggling'&&typeof individualJugglingDailyStatus==='function'&&(value?.individual||individualJugglingHasCredits()))return individualJugglingDailyStatus().seconds;
 const complete=new Set(value?.completedSets||[]);
 const credited=new Map();blocks.forEach(b=>{const sets=overviewCredits(section,b);b.indices.forEach((index,n)=>credited.set(index,sets.includes(n+1)))});
 const extraSeconds=overviewExtraSeconds(value);
 if(state.blockDone?.[date()]?.includes(section))return extraSeconds;
 const current=value?.day===date()?value:null;
 const remaining=current&&['count','work','rest'].includes(current.phase)?(current.paused?current.remaining:Math.max(0,(current.deadline-Date.now())/1000)):0;
 let seconds=extraSeconds;
 entries.forEach((d,index)=>{
  if(current?.skippedSets?.includes(index)||current?.optionalWeekly&&d.kind==='Wochenübung'&&d.key===current.optionalWeekly)return;
  const done=complete.has(index)||!value?.unifiedBall&&credited.get(index),at=current?.index===index,checkpoint=current?.checkpoints?.[index];
  if(!done){
   seconds+=at&&current.phase==='work'?remaining:checkpoint?.phase==='work'?checkpoint.remaining:d.work;
   const needsCountdown=at&&current?.phase==='ready'||index===0||entries[index-1].key!==d.key||entries[index-1].kind!==d.kind||entries[index-1].rest===0;
   if(at&&current.phase==='count')seconds+=remaining;
   else if(checkpoint?.phase==='count')seconds+=checkpoint.remaining;
   else if(needsCountdown){
    if((!current||!at||current.phase==='ready')&&checkpoint?.phase!=='work')seconds+=5;
   }
  }
  // Planned time includes a pause after every set, including the last one.
  if(at&&current.phase==='rest')seconds+=remaining;
  else if(!done)seconds+=d.rest;
 });
 return Math.max(0,Math.ceil(seconds));
}
function dayOverviewData(){
 if(dayOverviewDate!==date()){dayOverviewDate=date();dayOverviewOpen=false}
 const sections=[],ledger=overviewLedger();let seconds=0,started=false;
 for(const section of Object.keys(sectionNames)){
  const stored=runs[section]?.day===date()?runs[section]:null,current=stored?.exerciseRepeat||stored,done=!!state.blockDone?.[date()]?.includes(section);
  const entries=done&&state.completedPlans?.[date()]?.[section]||current?.plan||plan(section);
  const blocks=overviewBlocks(section,entries);
  if(current){const completed=new Set(current.completedSets||[]);blocks.forEach(block=>storeOverviewCredits(section,block,block.indices.filter(index=>completed.has(index)).map(index=>entries[index].set)))}
  const rows=new Map();
  // Fully completed drills stay visible even after discarding an unfinished run.
  for(const [id,row] of Object.entries(ledger[section]||{})){
   if(!row||typeof row.kind!=='string'||!Number.isInteger(row.work)||row.work<1||!Number.isInteger(row.total)||row.total<1||row.total>20||!Array.isArray(row.completed))continue;
   const completed=[...new Set(row.completed.filter(n=>Number.isInteger(n)&&n>=1&&n<=row.total))];
   if(completed.length===row.total)rows.set(id,{...row,id,completed});
  }
  blocks.forEach(block=>rows.set(block.id,{...block,completed:done?Array.from({length:block.total},(_,i)=>i+1):overviewCredits(section,block)}));
  const items=[...rows.values()].filter(row=>{
   if(section==='ball'){const drill=drills.find(d=>d.id===row.key);return drill&&['Wochenübung','Feste Zusatzübung','Wiederholung · '+levels[drill.level]].includes(row.kind)}
   return section==='juggling'?Object.hasOwn(techNames,row.key)&&row.kind==='Jonglieren':row.key==='feints'&&row.kind==='Finten · frei wählen';
  });
  if(!items.length)continue;
  items.forEach(row=>{
   const block=blocks.find(block=>block.id===row.id);
   row.mastered=entries===current?.plan&&!!block?.indices.some(index=>current?.skippedSets?.includes(index));
   row.done=row.mastered||row.completed.length>=row.total;
  });
  const extraSeconds=overviewExtraSeconds(current);
  sections.push({id:section,name:sectionNames[section],items,...(extraSeconds?{extra:{key:current.plan[current.index].key,seconds:extraSeconds}}:{})});seconds+=overviewSeconds(section,entries,current,blocks);
  if(items.some(row=>row.completed.length)||current&&(current.phase!=='ready'||current.index>0))started=true;
 }
 const items=sections.flatMap(s=>s.items),completed=items.filter(row=>row.done).length;
 return {sections,total:items.length,completed,seconds,started,done:items.length>0&&completed===items.length&&!sections.some(s=>s.extra)};
}
function overviewDuration(seconds){const n=Math.max(0,Math.ceil(seconds));return n>=60?Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+' Min.':n+' Sek.'}
function overviewRoundedDuration(seconds){return Math.max(0,Math.ceil(seconds/60))+' Min.'}
function overviewStatus(row){return row.mastered?'<span class="overview-partial">Gemeistert</span>':row.done?'<span class="overview-check" role="img" aria-label="Erledigt">✓</span>':row.completed.length?`<span class="overview-partial">${row.completed.length}/${row.total} Sätze</span>`:''}
function overviewExactDuration(seconds){
 const n=Math.max(0,Math.round(seconds));
 if(n<60)return n+' Sek.';
 return Math.floor(n/60)+(n%60?':'+String(n%60).padStart(2,'0'):'')+' Min.';
}
function overviewRowSide(row){
 const seconds=row.total*row.work+row.total*(Number.isFinite(row.rest)?row.rest:state.rest);
 return `<div class="overview-row-side"><span class="overview-minutes" aria-label="Gesamtzeit einschließlich Satzpausen">${overviewExactDuration(seconds)}</span>${overviewStatus(row)}</div>`;
}
function overviewBallPrescription(row){
 const count=Number.isInteger(row.colourSets)?Math.max(0,Math.min(row.total,row.colourSets)):0;
 const mixed=count>0&&count<row.total;
 const mode=(colour,n)=>`<span class="overview-mode">${mixed?n+'× ':''}${trainingModeCue({colour})}</span>`;
 return `${row.total} × ${row.work} s · ${count<row.total?mode(false,row.total-count):''}${mixed?' · ':''}${count?mode(true,count):''}`;
}
function overviewBallRow(row){
 const drill=drills.find(d=>d.id===row.key),stars='★'.repeat(drill.level+1);
 return `<li class="overview-drill"><div><span class="overview-name">${esc(title(drill))} <span class="overview-stars" aria-label="${esc(levels[drill.level])}">${stars}</span></span><span class="overview-prescription">${overviewBallPrescription(row)}</span></div>${overviewRowSide(row)}</li>`;
}
function overviewBody(data){
 const progress=overviewProgressLabel(data);
 return `<span class="overview-progress" data-overview-progress ${progress?'':'hidden'} aria-live="polite">${progress}</span>`+data.sections.map(section=>{
  let contents;
  if(section.id==='ball')contents=[['Wochenübung',r=>r.kind==='Wochenübung'],['Wiederholung',r=>r.kind.startsWith('Wiederholung · ')],['Feste Zusatzübungen',r=>r.kind==='Feste Zusatzübung']].map(([label,match])=>{
   const rows=section.items.filter(match);return rows.length?`<div class="overview-category"><h4>${label}</h4><ul>${rows.map(overviewBallRow).join('')}</ul></div>`:'';
  }).join('');
  else if(section.id==='juggling')contents=`<ul>${section.items.map(row=>`<li class="overview-juggle"><span class="overview-name">${techNames[row.key]}</span><span class="overview-minutes">${String(row.work/60).replace('.',',')} Min.</span>${overviewStatus(row)}</li>`).join('')}</ul>`;
  else contents=`<ul>${section.items.map(row=>`<li class="overview-drill"><span class="overview-prescription overview-feints">${row.total} × ${row.work} Sek.</span>${overviewRowSide(row)}</li>`).join('')}</ul>`;
  if(section.extra)contents+=`<ul><li class="overview-juggle"><span class="overview-name">${techNames[section.extra.key]}<span class="overview-prescription">Zusatzzeit</span></span><span class="overview-minutes">noch ${overviewExactDuration(section.extra.seconds)}</span></li></ul>`;
  return `<section class="overview-section"><h3>${section.name}</h3>${contents}</section>`;
 }).join('');
}
function overviewTimeLabel(data){return data.done?'':(data.started?'Noch ca. ':'ca. ')+overviewRoundedDuration(data.seconds)}
function overviewProgressLabel(data){return data.started||data.done?`${data.completed} von ${data.total} ${data.total===1?'Übung':'Übungen'} geschafft`:''}
function dayOverviewMarkup(){
 const data=dayOverviewData();if(!data.total)return '';
 return `<details class="card day-overview" id="day-overview" ${dayOverviewOpen?'open':''}><summary><span class="overview-header"><span class="overview-title">${data.done?'Training abgeschlossen ✓':'Heute geplant'}</span><span class="overview-time" ${data.done?'hidden':''}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg><span data-overview-time>${overviewTimeLabel(data)}</span></span><span class="overview-chevron" aria-hidden="true"></span></span></summary><div class="overview-body">${overviewBody(data)}</div></details>`;
}
function bindDayOverview(){const host=$('#day-overview');host?.addEventListener('toggle',()=>{dayOverviewOpen=host.open})}
function refreshDayOverview(){
 if(tab!=='today')return;const host=$('#day-overview');if(!host?.querySelector)return;
 const data=dayOverviewData();host.querySelector('.overview-title').textContent=data.done?'Training abgeschlossen ✓':'Heute geplant';
 host.querySelector('.overview-time').hidden=data.done;host.querySelector('[data-overview-time]').textContent=overviewTimeLabel(data);
 const body=host.querySelector('.overview-body'),markup=overviewBody(data);if(body._overviewMarkup!==markup){body.innerHTML=markup;body._overviewMarkup=markup}
}

// Merge today's plan by exercise so added sets extend the original sequence.
function reconcileBallDayPlan(priorWeekly, mastered=false){
 const day=date(), visible=runs.ball;
 const current=visible?.exerciseRepeat||visible;
 const saved=state.completedPlans?.[day]?.ball||[];
 const fresh=plan('ball');
 const selected=fresh.find(row=>row.kind==='Wochenübung')?.key;
 if(priorWeekly&&!selected&&!state.finished)priorWeekly=undefined;
 if(!current&&!saved.length&&(!priorWeekly||priorWeekly===selected))return;
 const value=current||{day,section:'ball',plan:[],index:0,phase:'ready',remaining:5,paused:false,completedSets:[],completedBlocks:[],rotations:levels.map(()=>0)};
 if(value.repeatMode)return;
 const previous=value.plan[value.index];
 const groups=new Map();
 const groupFor=row=>{
  const key=JSON.stringify([row.kind,row.key]);
  if(!groups.has(key))groups.set(key,{kind:row.kind,key:row.key,old:[],desired:[]});
  return groups.get(key);
 };
 const archived=!value.unifiedBall&&saved.length>0;
 if(archived)saved.forEach(row=>groupFor(row).old.push({row,completed:true}));
 const activeCompleted=new Set(value.completedSets||[]);
 const activeRows=value.plan.map((row,index)=>({row,index}));
 if(archived&&value.phase==='done')activeRows.reverse();
 activeRows.forEach(({row,index})=>{
  const group=groupFor(row),completed=activeCompleted.has(index);
  if(archived&&value.phase==='done'&&completed){
   // The closed-day archive already includes this run's completed sets.
   const prior=group.old.findLast(item=>item.index===undefined);
   if(prior){prior.index=index;return}
  }
  group.old.push({row,index,completed});
 });
 const legacyMastered=!value.unifiedBall?(value.skippedSets||[]).map(index=>value.plan[index]?.key).filter(Boolean):[];
 const masteredWeekly=[...new Set([...(value.masteredWeekly||legacyMastered),...(mastered?[priorWeekly]:[])])];
 const wasTrained=groups.get(JSON.stringify(['Wochenübung',priorWeekly]))?.old.some(row=>row.completed);
 let optionalWeekly=value.optionalWeekly;
 if(selected!==priorWeekly&&priorWeekly){
  const origin=value.weeklyOrigin||priorWeekly;
  value.weeklyOrigin=origin;
  optionalWeekly=selected&&selected!==origin&&(mastered||wasTrained||optionalWeekly)?selected:undefined;
 }
 fresh.forEach(row=>groupFor(row).desired.push(row));
 // Finished review drills may already have rotated out of the queue.
 if(state.groups.ball&&isScheduled('review'))levels.forEach((level,i)=>{
  const kind='Wiederholung · '+level;
  const candidates=[...groups.values()].filter(group=>group.kind===kind);
  candidates.forEach((group,n)=>{
   const template=group.old[0]?.row||group.desired[0];
   group.desired=n<state.reviews[i].count?Array.from({length:state.reviews[i].sets},()=>({...template,work:state.work,rest:state.rest})):[];
  });
 });
 const priority=group=>group.kind==='Wochenübung'?(group.key===selected?0:1):group.kind.startsWith('Wiederholung')?2:3;
 const sorted=[...groups.values()].sort((a,b)=>priority(a)-priority(b));
 const rows=[],completedSets=[],skippedSets=[],completedBlocks=[],checkpoints={},colourResults={};
 let currentIndex=-1;
 for(const group of sorted){
  const weekly=group.kind==='Wochenübung';
  const historical=weekly&&group.key!==selected;
  const keepHistorical=group.old.some(item=>item.completed)||masteredWeekly.includes(group.key);
  const essential=group.old.findLastIndex(({index,completed})=>completed||value.checkpoints?.[index]||index===value.index&&['work','count'].includes(value.phase))+1;
  const total=historical?(keepHistorical?group.old.length:0):Math.max(group.desired.length,essential);
  const first=rows.length;
  for(let offset=0;offset<total;offset++){
   const item=group.old[offset],oldIndex=item?.index;
   const checkpoint=value.checkpoints?.[oldIndex];
   const row=item?.row||group.desired[offset],index=rows.length;
   rows.push({...row,set:offset+1,total});
   if(item?.completed)completedSets.push(index);
   else if(historical)skippedSets.push(index);
   if(oldIndex!==undefined&&oldIndex===value.index)currentIndex=index;
   if(checkpoint&&(!historical||!mastered))checkpoints[index]=checkpoint;
   if(value.colourResults?.[oldIndex])colourResults[index]=value.colourResults[oldIndex];
  }
  if(total&&rows.slice(first).every((_,offset)=>completedSets.includes(first+offset)))completedBlocks.push(rows.length-1);
 }
 if(!rows.length){
  // No completed or in-progress work survived the schedule change.
  delete runs.ball;
  if(run===visible)run=null;
  return;
 }
 const isDone=index=>completedSets.includes(index)||skippedSets.includes(index);
 const isOpen=(row,index)=>!isDone(index)&&!(row.kind==='Wochenübung'&&row.key===optionalWeekly);
 const open=rows.findIndex(isOpen);
 if(open>=0&&state.blockDone?.[day]?.includes('ball'))state.blockDone[day]=state.blockDone[day].filter(section=>section!=='ball');
 if(priorWeekly&&selected!==priorWeekly){
  if(previous&&currentIndex>=0&&value.phase==='work'&&value.paused&&!mastered)checkpoints[currentIndex]={phase:'work',remaining:value.remaining};
  const newWeekly=rows.findIndex((row,index)=>row.kind==='Wochenübung'&&row.key===selected&&!isDone(index));
  if(newWeekly>=0)currentIndex=newWeekly;
  value.phase='ready';value.paused=false;value.remaining=5;
 }
 if(currentIndex<0||value.phase==='done'&&open>=0){
  currentIndex=open>=0?open:0;
  value.phase='ready';value.paused=false;value.remaining=5;
 }
 if(!['count','work','done'].includes(value.phase)){
  const currentRow=rows[currentIndex],start=currentIndex-currentRow.set+1;
  const next=rows.findIndex((row,index)=>index>=start&&index<start+currentRow.total&&!isDone(index));
  if(next>=0&&next!==currentIndex){currentIndex=next;value.phase='ready';value.remaining=5;value.paused=false}
  if(isDone(currentIndex)){value.phase='review';value.remaining=0;value.paused=false}
  else if(value.phase==='review'){value.phase='ready';value.remaining=5;value.paused=false}
 }
 Object.assign(value,{plan:rows,index:currentIndex,completedSets,skippedSets,completedBlocks,checkpoints,colourResults,optionalWeekly,masteredWeekly,unifiedBall:true,selectedCompleted:value.phase==='review',masterConfirm:false});
 if(value.phase==='ready'&&checkpoints[currentIndex]&&!isDone(currentIndex)){
  const checkpoint=checkpoints[currentIndex];delete checkpoints[currentIndex];
  Object.assign(value,checkpoint,{paused:true});
  prepareTrainingContinuation(value);
 }
 if(visible?.exerciseRepeat)return;
 runs.ball=value;
 if(activeSection==='ball')run=value;
}

// Reopen finished areas with only the additional work requested today.
function reopenExtendedPlans(priorWeekly){reconcileBallDayPlan(priorWeekly);reconcileJugglingPlan();['feints','juggling'].forEach(section=>reopenExtendedPlan(section))}
// Settings apply to the unfinished part of today's juggling session. Completed
// rows remain immutable evidence; timer ledgers already contain elapsed time.
function reconcileJugglingPlan(){
 const value=runs.juggling,day=date();
 if(typeof isReadOnly==='function'&&isReadOnly()||!value||value.day!==day||value.phase==='done'||value.repeatMode||value.extraSeconds||value.individual)return;
 const old=value.plan[value.index];if(!old)return;
 const completed=new Set(value.completedSets||[]),finished=value.plan.filter((row,index)=>completed.has(index)),credited=new Map();
 for(const row of [...(state.completedPlans?.[day]?.juggling||[]),...finished])credited.set(row.key,(credited.get(row.key)||0)+row.work);
 const pending=plan('juggling').map(row=>({...row,work:Math.max(0,row.work-(credited.get(row.key)||0))})).filter(row=>row.work>0);
 const active=pending.findIndex(row=>row.key===old.key),keepCurrent=!completed.has(value.index)&&active>=0;
 if(keepCurrent&&active>0)pending.unshift(...pending.splice(active,1));
 const next=[...finished,...pending];
 if(JSON.stringify(next)===JSON.stringify(value.plan))return;
 const oldRemaining=Math.max(0,Math.ceil(value.paused?value.remaining:(value.deadline-Date.now())/1000)),elapsed=value.phase==='work'?Math.max(0,old.work-oldRemaining):0,oldIndex=value.index;
 // Preserve completed-day evidence before indices or work durations change.
 for(const index of completed)recordOverviewSet(value,index);
 if(!next.length){delete runs.juggling;if(run===value)run=null;return}
 if(value.checkpoints){
  const checkpoints={};
  for(const [index,checkpoint] of Object.entries(value.checkpoints)){
   const oldRow=value.plan[index],newIndex=next.findIndex(row=>row.key===oldRow.key);
   if(newIndex<0)continue;
   const remaining=checkpoint.phase==='work'&&!checkpoint.extraSeconds?Math.max(0,next[newIndex].work-(oldRow.work-checkpoint.remaining)):checkpoint.remaining;
   checkpoints[newIndex]={...checkpoint,remaining};
  }
  value.checkpoints=checkpoints;
 }
 value.plan=next;value.completedSets=finished.map((_,index)=>index);value.completedBlocks=[...value.completedSets];delete value.historyIndex;
 if(keepCurrent){
  value.index=finished.length;
  if(value.phase==='work'){
   value.remaining=Math.max(0,next[value.index].work-elapsed);value.paused=true;
   if(!value.remaining){
    next[value.index].work=Math.max(1,elapsed);const previous=run;run=value;try{countCompletedSet(next[value.index])}finally{run=previous}
    value.phase='review';value.paused=false;
   }
  }else{value.phase='ready';value.remaining=5;value.paused=false}
  if(value.phase==='work')prepareTrainingContinuation(value);
 }else if(completed.has(oldIndex)){
  value.index=value.plan.indexOf(old);value.phase='review';value.remaining=0;value.paused=false;
 }else if(pending.length){value.index=finished.length;value.phase='ready';value.remaining=5;value.paused=false}
 else{value.index=finished.length-1;value.phase='review';value.remaining=0;value.paused=false}
 value.deadline=Date.now()+value.remaining*1000;value.last=value.remaining;
}
function reopenExtendedPlan(section,extendRunningBall=false){
 const day=date(),saved=state.completedPlans?.[day]?.[section]||[],current=runs[section];
 const done=state.blockDone?.[day]?.includes(section);
 const append=extendRunningBall&&current?.day===day&&!done&&current.phase!=='done'&&!current.repeatMode;
 if(!append&&(!saved.length||current&&!done&&(current.phase!=='ready'||current.index!==0||current.completedSets?.length)))return;
 const planned=append?[...saved,...current.plan]:saved;
 // During a run, settings can add work without changing existing set durations.
 const signature=d=>JSON.stringify([d.kind,d.key,...(append||section==='juggling'?[]:[d.work])]);
 const completed=new Map();planned.forEach(d=>completed.set(signature(d),(completed.get(signature(d))||0)+(section==='juggling'?d.work:1)));
 let desired=plan(section);
 if(done&&current?.optionalWeekly)desired=desired.filter(row=>row.kind!=='Wochenübung'||row.key!==current.optionalWeekly);
 if(append){
  const weekly=planned.find(d=>d.kind==='Wochenübung'&&d.key===current.optionalWeekly)||planned.find(d=>d.kind==='Wochenübung');
  if(weekly)desired=desired.filter(d=>d.kind!=='Wochenübung'||d.key===weekly.key);
 }
 // Completed reviews have already rotated out of selection(). Keep today's
 // exercises first, filling additional review slots from the current queue.
 if(section==='ball')levels.forEach((level,i)=>{
  const kind='Wiederholung · '+level,old=[...new Map(planned.filter(d=>d.kind===kind).map(d=>[d.key,d])).values()];
  const fresh=desired.filter(d=>d.kind===kind&&d.set===1);
  desired=desired.filter(d=>d.kind!==kind);
  if(!state.groups.ball||!isScheduled('review'))return;
  const chosen=[...new Map([...old,...fresh].map(d=>[d.key,d])).values()].slice(0,state.reviews[i].count);
  chosen.forEach(d=>{for(let n=1;n<=state.reviews[i].sets;n++)desired.push({...d,set:n,total:state.reviews[i].sets,work:state.work,rest:state.rest,colour:n>state.reviews[i].sets-state.colourSets.review[i]})});
 });
 const pending=[];
 overviewBlocks(section,desired).forEach(block=>{
  const rows=desired.slice(block.start,block.start+block.total),d=rows[0],key=signature(d),done=completed.get(key)||0;
  if(section==='juggling'){const remaining=Math.max(0,d.work-done);completed.set(key,Math.max(0,done-d.work));if(remaining)pending.push({...d,work:remaining});return;}
  completed.set(key,Math.max(0,done-rows.length));
  const extra=rows.slice(Math.min(done,rows.length));
  extra.forEach((row,i)=>pending.push({...row,set:i+1,total:extra.length}));
 });
 if(!pending.length)return;
 if(append){current.plan.push(...pending);return}
 overviewBlocks(section,saved).forEach(b=>storeOverviewCredits(section,b,Array.from({length:b.total},(_,i)=>i+1)));
 state.blockDone??={};state.blockDone[day]=(state.blockDone[day]||[]).filter(k=>k!==section);
 const next={repeatMode:false,completedBlocks:[],completedSets:[],day,section,plan:pending,index:0,phase:'ready',paused:false,remaining:5,rotations:levels.map(()=>0)};
 refreshColourPlan(next,true,true);runs[section]=next;if(activeSection===section)run=next;
}

// Keep actual completed sets when discarding a timer, including an extension.
function preserveDiscardedWork(value){
 if(!value||value.day!==date()||value.phase==='done'||value.repeatMode)return;
 const indices=new Set(value.completedSets||[]),rows=[];
 overviewBlocks(value.section,value.plan).forEach(block=>{
  const done=block.indices.filter(i=>indices.has(i)).map(i=>value.plan[i]);
  done.forEach((d,i)=>rows.push({...d,set:i+1,total:done.length,...(done.length<block.total?{partialBlock:true}:{})}));
 });
 if(!rows.length)return;
 state.completedPlans??={};state.completedPlans[date()]??={};
 state.completedPlans[date()][value.section]=value.unifiedBall?rows:[...(state.completedPlans[date()][value.section]||[]),...rows];
}
