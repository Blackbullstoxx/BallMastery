'use strict';
const $=s=>document.querySelector(s),levels=['Anfänger ★','Fortgeschrittene ★★','Könner ★★★','Meister ★★★★'];let drills=[],tab='today',run=null,tick=null,audio=null,wake=null,soundNodes=[],homeMasterConfirm=false,activeSection='ball',runs={},progressReady=false;
const scheduleKeys=['weekly','review','extras','feints','toe','free','touches'];
const defaultWeekdays=()=>Object.fromEntries(scheduleKeys.map(k=>[k,[0,1,2,3,4,5,6]]));
const defaults=()=>({version:1,weekdays:defaultWeekdays(),name:'',current:0,finished:false,work:30,rest:30,sets:4,groups:{ball:true,feints:false,toe:false,free:false,touches:false},reviews:levels.map(()=>({count:1,sets:2})),cursors:[0,0,0,0],rotated:'',feintSets:4,feintWork:30,feintRest:30,juggleMinutes:{toe:3,free:3,touches:3},extrasEnabled:false,colourSets:{review:[0,0,0,0],extras:0},extraSets:2,extraIds:[],manualTraining:[],scores:[],colourScores:[],colourTraining:[],weeklyLearning:null,sessions:[],checks:{},practiceCounts:{}});
let state=defaults();try{const old=JSON.parse(localStorage.getItem('balltraining-v1'));if(old)state={...state,...old}}catch{}const date=()=>new Date().toLocaleDateString('sv-SE');const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(s){$('#toast').textContent=s;setTimeout(()=>$('#toast').textContent='',4000)}function save(){if(isReadOnly())return;ensureWeeklyLearning();syncBallTime();rememberAreaTrainingTimes();refreshBallTimeDisplay();if(progressReady)state.activeTraining=trainingSnapshot();try{if(run)run.lastLocalCheckpoint=Date.now();localStorage.setItem('balltraining-v1',JSON.stringify(state));if(typeof dropboxBackup!=='undefined')dropboxBackup.changed()}catch{toast('Speichern nicht möglich. Bitte ein Backup erstellen.')}}function best(key,duration,colour=false){const rows=(colour?state.colourScores:state.scores).filter(x=>x.key===key&&x.duration===duration);return {all:Math.max(0,...rows.map(x=>x.value)),today:Math.max(0,...rows.filter(x=>x.date===date()).map(x=>x.value))}}function title(d){return '#'+d.id+' '+d.name}function pools(l){return drills.filter((d,i)=>d.level===l&&(i<state.current||state.finished))}
const sectionNames={ball:'Ballbeherrschung',feints:'Finten',juggling:'Jonglieren'},techNames={toe:'Zehenjonglieren',free:'Freies Jonglieren',touches:'Gezielte Kontakte'};
function validDayList(days){return Array.isArray(days)&&days.length<=7&&days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)&&new Set(days).size===days.length}
function normalizeWeekdays(value){return Object.fromEntries(scheduleKeys.map(k=>[k,validDayList(value?.[k])?[...value[k]]:[0,1,2,3,4,5,6]]))}
function isScheduled(key,day=(new Date().getDay()+6)%7){return state.weekdays[key].includes(day)}
function enabledSections(){return ['ball','feints','juggling'].filter(k=>(runs[k]?.day===date())||plan(k).length>0||k==='juggling'&&typeof individualJugglingEnabled==='function'&&individualJugglingEnabled())}
function plan(section='ball',day=(new Date().getDay()+6)%7){const p=[];const add=(d,kind,sets,colours=0)=>{for(let i=1;i<=sets;i++){const colour=i>sets-Math.min(sets,colours);p.push({key:d.id,name:title(d),kind,set:i,total:sets,work:state.work,rest:state.rest,...(colour?{colour:true}:{})})}};if(section==='ball'&&state.groups.ball){if(!state.finished&&isScheduled('weekly',day))add(drills[state.current],'Wochenübung',state.sets);if(isScheduled('review',day))levels.forEach((l,k)=>selection(k).forEach(d=>add(d,'Wiederholung · '+l,state.reviews[k].sets,state.colourSets.review[k])));if(state.extrasEnabled&&isScheduled('extras',day))state.extraIds.forEach(id=>{const d=drills.find(d=>d.id===id);if(d)add(d,'Feste Zusatzübung',state.extraSets,state.colourSets.extras)})}if(section==='feints'&&state.groups.feints&&isScheduled('feints',day))for(let i=1;i<=state.feintSets;i++)p.push({key:'feints',name:'Finten',kind:'Finten · frei wählen',set:i,total:state.feintSets,work:state.feintWork,rest:state.feintRest,noScore:true});if(section==='juggling')Object.keys(techNames).filter(k=>state.groups[k]&&isScheduled(k,day)).forEach(k=>p.push({key:k,name:techNames[k],kind:'Jonglieren',set:1,total:1,work:Math.max(0,Math.round(state.juggleMinutes[k]*60)-(typeof individualJugglingCredit==='function'?Math.floor(individualJugglingCredit(k)/1000):0)),rest:0,noScore:k==='touches',juggling:true}));return p.filter(row=>row.work>0)}


function practiceHint(key){const n=practiceDayList(key).length;return `<span class="practice-hint" aria-label="${n} Trainingstage ${Object.hasOwn(techNames,key)?'mit abgeschlossenem Timer oder eingetragenem Bestwert':'mit mindestens einem abgeschlossenen Satz seit Beginn der Zählung'}">${n} Trainingstag${n===1?'':'e'}</span>`}

function preserveScroll(fn){const top=window.scrollY;fn();window.requestAnimationFrame(()=>window.scrollTo({top,behavior:'instant'}))}
function chooseSection(section){if(run){if(!['ready','review','done'].includes(run.phase)&&!run.paused)pauseRun();runs[activeSection]=run}clearInterval(tick);silence();activeSection=section;run=runs[section]||null;render()}

function scoreForm(key,duration,colour=false){const b=best(key,duration,colour);return `${colour?'<p class="hint">Bestwert mit Farberkennung</p>':''}<div class="row"><span>Heute: <strong>${b.today||'–'}</strong></span><span>Rekord: <strong>${b.all||'–'}</strong></span></div>${!colour?weeklyLearningForScore(key,duration):''}<form class="scoreform" data-score="${esc(key)}" data-duration="${duration}" data-colour-score="${colour}"><input type="number" min="0" max="99999" required aria-label="${duration?'Wiederholungen':'Kontakte'}" placeholder="${duration?'Wiederholungen':'Kontakte'}"><button>Eintragen</button></form>`}
function video(d){return privateVideos.markup(d,'ball')}
function normalizeScores(rows){const days=new Map();for(const score of rows){const key=JSON.stringify([score.key,score.duration,score.date,score.manualTrainingId||null]);const old=days.get(key);if(!old||score.value>old.value)days.set(key,score)}return [...days.values()]}
function recordScore(key,duration,value,colour=false){if(isReadOnly())return false;const rows=colour?state.colourScores:state.scores,existing=rows.find(s=>!s.manualTrainingId&&s.key===key&&s.duration===duration&&s.date===date()),id=existing?.id||(crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)),weeklyChanged=!colour&&recordWeeklyLearningScore(key,duration,value,id);if(existing){if(value<=existing.value)return weeklyChanged;existing.value=value}else rows.push({id,key,duration,value,date:date()});if(!colour&&Object.hasOwn(techNames,key))markPracticeDay(key,date());return true}

state.colourSets=normalizeColourSettings(state.colourSets);state.weekdays=normalizeWeekdays(state.weekdays);state.juggleMinutes={...defaults().juggleMinutes,...state.juggleMinutes};state.extraIds=Array.isArray(state.extraIds)?state.extraIds:[];state.extraSets=state.extraSets||2;state.scores=normalizeScores(state.scores);state.colourScores=normalizeScores(Array.isArray(state.colourScores)?state.colourScores:[]);state.colourTraining=normalizeColourTraining(state.colourTraining);state.weeklyLearning=normalizeWeeklyLearning(state.weeklyLearning);state.ballTraining=normalizeBallTraining(state.ballTraining);syncManualScores();backfillJugglingDays(state);save();

let currentPlanDate=date(),midnightTimer=null;
function checkTrainingDay(){let expired=currentPlanDate!==date();currentPlanDate=date();for(const [key,value] of Object.entries(runs)){if(value.day&&value.day!==date()){delete runs[key];expired=true}}if(run?.day&&run.day!==date()){colourPerception.stop(true);clearInterval(tick);silence();run=null;homeMasterConfirm=false;if(wake)wake.release().catch(()=>{});wake=null;expired=true}if(expired&&typeof todayNavigation!=='undefined')todayNavigation.restore();return expired}
let keepingExercisePosition=false,exerciseScrollSpace=null;
function render(){if(!keepingExercisePosition)removeExerciseScrollSpace();playerCards.destroy();ensureWeeklyLearning();colourPerception.sync();stopRecordCharts();checkTrainingDay();if(!drills.length)return;$('#greeting').textContent=state.name?'Für '+state.name:'Dein tägliches Training';document.querySelectorAll('nav [data-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.tab===tab));document.body.classList.toggle('today-layout',tab==='today');if(tab==='today')renderToday();else if(tab==='settings'){if(isReadOnly())$('#view').innerHTML='<h2>Einstellungen</h2><p>In der Leseansicht nicht verfügbar.</p>';else renderSettings();}else if(tab==='videos')renderVideos();else renderRecords();if(tab==='today'){const heading=$('#view h2')||$('#view .today-subnav');heading?.insertAdjacentHTML('afterend',playerCards.pauseBanner());playerCards.bindPauseBanner()}bindScores();renderReadOnlyUI();save()}
function planRow(d,label,sets){return `<div class="plan-item"><small>${label} · ${levels[d.level]}</small><p class="drill-name">${esc(title(d))}</p><div class="plan-meta"><span>${sets} ${sets===1?'Satz':'Sätze'}</span><span>${practiceHint(d.id)}</span><span>Bestwert: <strong>${best(d.id,state.work).all||'–'}</strong></span></div></div>`}
let restBadgeSeenDay='';
function restDayView(){return `<div class="card"><div class="reward-finish rest-day"><div class="reward-medal rest-medal" aria-hidden="true"><div class="reward-inner"><svg class="rest-art" viewBox="0 0 112 124" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="#f7d47d" stroke-width="2.5" stroke-linecap="round"><path d="M78 14v-3m0 39v-3M61 31h-3m40 0h-3M66 19l-2-2m26 26 2 2m-2-26 2-2"/></g><circle cx="78" cy="31" r="10" fill="#f7d47d"/><g fill="none" stroke="#e8bc5d" stroke-width="4" stroke-linecap="round"><path d="M18 49l5 48M94 49l-5 48"/></g><path d="M19 53l8 12m66-12-8 12" fill="none" stroke="#fff6dc" stroke-width="2.5"/><path d="M27 65Q56 83 85 65Q58 109 27 65Z" fill="#fff6dc"/><path d="M33 73Q57 91 79 73" fill="none" stroke="#e8bc5d" stroke-width="2" stroke-linecap="round"/></svg></div></div><h2 class="center">Heute ist trainingsfrei.</h2><p class="rest-caption">Genieß deine Pause!</p></div></div>`}
function animateRestBadge(){const host=$('.rest-medal');if(!host||restBadgeSeenDay===date())return;queueMicrotask(()=>{if(!host.isConnected||restBadgeSeenDay===date())return;restBadgeSeenDay=date();if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!host.animate)return;host.animate([{transform:'translateY(-10px) rotate(-7deg)',opacity:0},{transform:'translateY(0) rotate(3deg)',opacity:1,offset:.5},{transform:'rotate(-1.5deg)',opacity:1,offset:.75},{transform:'rotate(0)',opacity:1}],{duration:1400,easing:'ease-out'})})}
function renderToday(){if(todayNavigation.render())return;const enabled=enabledSections();if(!enabled.includes(activeSection)){activeSection=enabled[0]||'ball';run=runs[activeSection]||null}const p=plan(activeSection),done=enabled.includes(activeSection)&&!run&&(state.blockDone?.[date()]?.includes(activeSection)||activeSection==='juggling'&&typeof individualJugglingHasCredits==='function'&&individualJugglingHasCredits()&&individualJugglingDailyStatus().done);$('#view').innerHTML=`${todayNavigation.areaMarkup()}${!enabled.length?restDayView()+(state.groups.ball?`<h2>Ballbeherrschung</h2>${previewTrainingSummary('ball')}`:''):run||done?'<div class="card" id="runner"></div>':trainingPreview(activeSection,p)+(activeSection==='ball'&&isScheduled('weekly')&&!state.finished?`<div class="card" id="home-mastery"><div class="weekly-switch-row"><h3>Nächste Wochenübung?</h3><button id="master">Jetzt wechseln</button></div>${homeMasterConfirm?'<div class="divider" role="alert"><p>Möchtest du wirklich wechseln?</p><div class="two"><button class="primary" id="confirm-home-master">Ja, wechseln</button><button id="cancel-home-master">Abbrechen</button></div></div>':''}</div>`:'')}`;
todayNavigation.bind();if(typeof bindIndividualJuggling==='function')bindIndividualJuggling();if(!enabled.length){animateRestBadge();return}if(done)renderCompletion(activeSection);else if(run)renderRunner();else {
 $('#start')?.addEventListener('click',start);
 bindExerciseNavigation(direction=>start(null,direction));
 }$('#master')?.addEventListener('click',()=>preserveScroll(()=>{homeMasterConfirm=true;render()}));$('#cancel-home-master')?.addEventListener('click',()=>preserveScroll(()=>{homeMasterConfirm=false;render()}));$('#confirm-home-master')?.addEventListener('click',()=>start(null,0,true))}

function silence(){if(typeof cardAudio!=='undefined')cardAudio.stopAll();for(const node of soundNodes){try{node.stop()}catch{}}soundNodes=[]}
function beep(long=false,end=false){if(!audio)return;if(audio.state!=='running'){const context=audio;void context.resume().then(()=>{if(audio===context&&context.state==='running'&&!document.hidden)beep(long,end)}).catch(()=>{});return;}const count=end?10:1,spacing=.17;for(let i=0;i<count;i++){const at=audio.currentTime+i*spacing,o=audio.createOscillator(),g=audio.createGain(),duration=end?.12:long?.7:.19;o.type=end?'square':'sine';o.frequency.setValueAtTime(end?(i%2?2400:1850):long?1300:1100,at);g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(end?.38:.8,at+.006);g.gain.setValueAtTime(end?.38:.8,at+duration-.025);g.gain.linearRampToValueAtTime(0,at+duration);o.connect(g);g.connect(audio.destination);soundNodes.push(o);o.onended=()=>{o.disconnect();g.disconnect();soundNodes=soundNodes.filter(n=>n!==o)};o.start(at);o.stop(at+duration+.01)}}
// iOS can leave even a "running" context silent after the display was locked.
// Recreate it on the next explicit start/resume tap, while user activation is available.
let audioNeedsReset=false,audioAction=0;
function invalidateAudio(){audioNeedsReset=true;audioAction++;wakePreparation=null;silence()}
async function ensureAudio(){
 if(!audio||audioNeedsReset||audio.state==='closed'||audio.state==='interrupted'){
  const old=audio;silence();audio=null;
  if(old&&old.state!=='closed')try{void old.close().catch(()=>{})}catch{}
  audio=new(window.AudioContext||window.webkitAudioContext)();audioNeedsReset=false;
  const context=audio;
  context.addEventListener('statechange',()=>{if(audio===context&&['interrupted','closed'].includes(context.state))audioNeedsReset=true});
 }
 const context=audio;
 // Call resume and start the unlock buffer synchronously inside the tap handler.
 const resumed=context.resume();
 const unlock=context.createBufferSource();unlock.buffer=context.createBuffer(1,1,context.sampleRate);unlock.connect(context.destination);unlock.onended=()=>unlock.disconnect();unlock.start(0);
 let timeout;
 try{
  await Promise.race([resumed,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Audio resume timed out')),1500)})]);
  if(context!==audio||audioNeedsReset||context.state!=='running')throw new Error('Audio unavailable');
 }catch(error){if(context===audio)audioNeedsReset=true;throw error}finally{clearTimeout(timeout)}
}
async function prepareTimerAudio(){
 if(isReadOnly())return false;
 if(checkTrainingDay()){render();return false}
 const target=run,index=run?.index,attempt=++audioAction;
 try{await ensureAudio();if(typeof cardAudio!=='undefined')cardAudio.preload()}catch{if(attempt===audioAction&&!document.hidden)toast('Ton konnte nicht aktiviert werden. Bitte nochmals auf Start oder Fortsetzen tippen.');return false}
 return !!target&&run===target&&run.index===index&&attempt===audioAction&&!document.hidden&&tab==='today';
}
async function testSound(){try{await ensureAudio();silence();beep(false,true)}catch{toast('Ton konnte nicht gestartet werden. Bitte Medienlautstärke prüfen.')}}

let wakePending=false,wakeRetries=0,wakeWarning=false,wakeRetryAt=0,wakePreparation=null;
function needsScreenAwake(){
 if(document.hidden||tab!=='today'||!run||isReadOnly())return false;
 return (!run.paused&&['count','work','rest'].includes(run.phase))||
  (wakePreparation?.run===run&&wakePreparation.index===run.index&&wakePreparation.selection===run.navigationVersion);
}
function beginWakePreparation(){
 const preparation={run,index:run.index,selection:run.navigationVersion};
 wakePreparation=preparation;wakeRetries=0;wakeRetryAt=0;wakeWarning=false;
 void syncScreenAwake();
 return ()=>{
  if(wakePreparation===preparation)wakePreparation=null;
  void syncScreenAwake();
 };
}
function warnScreenSleep(){if(!wakeWarning&&needsScreenAwake()){wakeWarning=true;toast('Display kann sich ausschalten. Bitte automatische Sperre am Gerät prüfen.')}}
function retryScreenAwake(){
 if(!needsScreenAwake())return;
 const delay=Math.min(5000,500*2**Math.min(wakeRetries++,4));
 wakeRetryAt=Date.now()+delay;
 if(wakeRetries>=3)warnScreenSleep();
 setTimeout(()=>syncScreenAwake(),delay);
}
async function syncScreenAwake(){
 if(!needsScreenAwake()){const old=wake;wake=null;if(old&&!old.released)old.release().catch(()=>{});return}
 if(wake&&!wake.released||wakePending||Date.now()<wakeRetryAt)return;
 if(!navigator.wakeLock){warnScreenSleep();return}
 wakePending=true;
 try{
  const lock=await navigator.wakeLock.request('screen');
  if(!needsScreenAwake()){await lock.release();return}
  if(lock.released){retryScreenAwake();return}
  wake=lock;
  lock.addEventListener('release',()=>{if(wake!==lock)return;wake=null;retryScreenAwake()});
 }catch{retryScreenAwake()}finally{wakePending=false}
}

async function refreshScreenAwakeAfterAudio(){
 if(!needsScreenAwake())return;const old=wake;wake=null;wakeRetryAt=0;
 if(old&&!old.released)try{await old.release()}catch{}
 void syncScreenAwake();
}

async function start(_event,direction=0,switchWeekly=false){if(typeof playerCards!=='undefined'&&playerCards.trainingPaused())return;if(isReadOnly())return;const individualRepeat=activeSection==='juggling'&&typeof individualJugglingHasCredits==='function'&&individualJugglingHasCredits()&&individualJugglingDailyStatus().done;const repeatPlan=state.completedPlans?.[date()]?.[activeSection]||(individualRepeat?individualJugglingRepeatPlan():null);if(!plan(activeSection).length&&!repeatPlan?.length)return;document.querySelectorAll('video').forEach(v=>v.pause());const repeatMode=!!state.blockDone?.[date()]?.includes(activeSection)||individualRepeat;run={repeatMode,completedBlocks:[],completedSets:[],day:date(),section:activeSection,plan:repeatMode&&repeatPlan?JSON.parse(JSON.stringify(repeatPlan)):plan(activeSection),index:0,phase:'ready',paused:false,remaining:5,rotations:levels.map(()=>0)};refreshColourPlan(run,true,true);runs[activeSection]=run;clearInterval(tick);silence();if(switchWeekly){
 homeMasterConfirm=false;run.masterConfirm=true;
 render();masterRunDrill();return;
}
if(direction){const target=exerciseTarget(run,direction);if(target>=0)run.index=target}
render();if(!repeatMode&&!direction)countdown();else scrollTimerIntoView(true)}
// Explicit exercise navigation also aligns ready/review screens; timer ticks keep their existing guards.
function scrollTimerIntoView(navigation=false){
 if(keepingExercisePosition)return;
 const current=run;
 window.requestAnimationFrame?.(()=>{
  const card=$('#runner');
  if(!card||!run||run!==current||tab!=='today'||document.hidden||!navigation&&(run.paused||!['count','work','rest'].includes(run.phase)))return;
  removeExerciseScrollSpace();
  (card.querySelector('.technique-progress')||card).scrollIntoView({block:'start',inline:'nearest',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 });
}
async function countdown(){const expected=run,selection=run.navigationVersion;if(typeof playerCards!=='undefined'&&playerCards.trainingPaused())return;
 const finishWakePreparation=beginWakePreparation();
 try{
  refreshColourPlan(run,true);colourPerception.stop();const colourReady=colourPerception.prepare(),audioReady=prepareTimerAudio();if(!await audioReady||!await colourReady){colourPerception.stop();return;}if(run!==expected||run.navigationVersion!==selection)return;try{await ensureAudio()}catch{colourPerception.stop();toast('Ton konnte nicht aktiviert werden. Bitte erneut starten.');return}if(run!==expected||run.navigationVersion!==selection||document.hidden||tab!=='today'||playerCards.trainingPaused())return;silence();run.paused=false;if(run.plan[run.index].colour&&run.colourResults)delete run.colourResults[run.index];run.phase='count';run.remaining=5;run.deadline=Date.now()+5000;run.last=5;beep();renderRunner();clearInterval(tick);tick=setInterval(update,100);scrollTimerIntoView()
 }finally{finishWakePreparation()}
}
function timerText(n){return run?.phase==='count'?n:String(Math.floor(Math.ceil(n)/60)).padStart(2,'0')+':'+String(Math.ceil(n)%60).padStart(2,'0')}
function timerFraction(r,now=Date.now()){
 const d=r?.plan?.[r.index];if(!d)return 0;
 const duration=r.phase==='count'?5:r.phase==='work'?(r.extraSeconds||d.work):r.phase==='rest'?d.rest:0;
 const seconds=r.paused?r.remaining:(r.deadline-now)/1000;
 return duration>0?Math.max(0,Math.min(1,seconds/duration)):0;
}
function timerLabel(){return run.paused?'Angehalten':run.phase==='work'&&run.plan[run.index].colour?'Farbe laut nennen':({count:'Bereit machen!',work:'Training',rest:'Pause'})[run.phase]||''}
function timerMarkup(control=''){return `<div class="timer-ring" data-phase="${run.phase}"><svg viewBox="0 0 240 240" aria-hidden="true" focusable="false"><circle class="timer-track" cx="120" cy="120" r="108"/><circle id="timer-arc" class="timer-arc" cx="120" cy="120" r="108" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${1-timerFraction(run)}" style="opacity:${timerFraction(run)>0?1:0}"/></svg><div class="timer-face"><div class="clock" id="time">${timerText(run.remaining)}</div><div class="timer-label">${timerLabel()}${control?'<span class="pause-media-baseline" aria-hidden="true"></span>':''}</div>${control}</div></div>`}
function refreshTimerRing(){const arc=$('#timer-arc');if(!arc?.setAttribute)return;const fraction=timerFraction(run);arc.setAttribute('stroke-dashoffset',String(1-fraction));arc.style.opacity=fraction>0?'1':'0'}
function begin(phase,seconds){if(typeof playerCards!=='undefined'&&playerCards.trainingPaused())return;if(isReadOnly())return;run.phase=phase;run.remaining=seconds;run.deadline=Date.now()+seconds*1000;run.last=seconds;renderRunner();if(phase==='count'||phase==='rest'&&seconds<=5&&sameNext())scrollTimerIntoView()}
function update(){if(isReadOnly())return;void syncScreenAwake();syncBallTime();if(checkTrainingDay()){render();return}if(!run||run.paused||['ready','review','done'].includes(run.phase))return;refreshTimerRing();const now=Date.now(),n=Math.max(0,Math.ceil((run.deadline-now)/1000));if(n!==run.last){if(run.phase==='rest'&&sameNext()&&run.last>5&&n<=5&&n>0)scrollTimerIntoView();run.last=n;run.remaining=n;if(n>0&&n<=5&&(run.phase==='count'||run.phase==='rest'&&sameNext()))beep();if(n>0)refreshDayOverview();$('#time')&&($('#time').textContent=timerText(n))}if(n>0&&now-(run.lastLocalCheckpoint??0)>=30000)save();if(n===0){if(run.phase==='count'){beep(true);begin('work',run.extraSeconds||run.plan[run.index].work)}else if(run.phase==='work'){if(run.individual){endIndividualJuggling();beep(false,true);return}if(run.section==='juggling'&&run.extraSeconds&&finishJugglingExtra()){beep(false,true);if(typeof dropboxBackup!=='undefined')dropboxBackup.changed(true);return}colourPerception.finishSet();const finished=run.plan[run.index];countCompletedSet(finished);beep(false,true);if(run.index===run.plan.length-1){clearInterval(tick);run.phase='review';renderRunner()}else if(run.plan[run.index].rest>0)begin('rest',run.plan[run.index].rest);else{run.phase='review';renderRunner()}if(run.phase!=='done'&&typeof dropboxBackup!=='undefined')dropboxBackup.changed(true)}else if(run.phase==='rest'){if(sameNext()){run.index++;beep(true);begin('work',run.plan[run.index].work)}else{run.phase='review';renderRunner()}}}}
function sameNext(){const current=run.plan[run.index],next=run.plan[run.index+1];return !!next&&next.set===current?.set+1&&next.key===current.key&&next.kind===current.kind&&!trainingSetDone(run,run.index+1)}
function pauseRun(){if(isReadOnly())return;colourPerception.stop(true);if(!run.paused){run.remaining=Math.max(0,(run.deadline-Date.now())/1000);run.paused=true;silence();if(!(run.section==='ball'&&run.phase==='rest'&&sameNext()))prepareTrainingContinuation(run);run.last=Math.ceil(run.remaining)}renderRunner();if(typeof dropboxBackup!=='undefined')dropboxBackup.changed(true)}
async function resumeRun(){const expected=run,selection=run.navigationVersion;if(typeof playerCards!=='undefined'&&playerCards.trainingPaused())return;
 const finishWakePreparation=beginWakePreparation();
 try{
  refreshColourPlan(run);const colourReady=colourPerception.prepare(),audioReady=prepareTimerAudio();if(!await audioReady||!await colourReady){colourPerception.stop();return;}try{await ensureAudio()}catch{colourPerception.stop();toast('Ton konnte nicht aktiviert werden. Bitte erneut starten.');return}if(run!==expected||run.navigationVersion!==selection||document.hidden||tab!=='today'||playerCards.trainingPaused())return;run.paused=false;run.deadline=Date.now()+run.remaining*1000;clearInterval(tick);tick=setInterval(update,100);renderRunner();scrollTimerIntoView()
 }finally{finishWakePreparation()}
}
function masteredControl(d){const eligible=d.kind==='Wochenübung'&&!run.repeatMode;if(!eligible)return '';if(d.key!==drills[state.current].id||state.finished)return '';return run.masterConfirm?'<section class="card weekly-mastery-panel" aria-label="Wochenübung wechseln"><h3>Nächste Wochenübung?</h3><p>Möchtest du wirklich wechseln?</p><div class="two"><button id="confirm-master">Ja, wechseln</button><button id="cancel-master">Abbrechen</button></div></section>':'<section class="card weekly-mastery-panel" aria-label="Wochenübung wechseln"><div class="weekly-switch-row"><h3>Nächste Wochenübung?</h3><button id="run-master">Jetzt wechseln</button></div></section>'}
function masterRunDrill(){
 if(isReadOnly()||!run.masterConfirm||run.repeatMode||state.finished)return;
 const old=run.plan[run.index];
 if(old.kind!=='Wochenübung'||old.key!==drills[state.current].id)return;
 syncBallTime();resetBallClock();colourPerception.stop(true);clearInterval(tick);silence();
 if(typeof creditWeeklyRatingDay==='function')creditWeeklyRatingDay(run);
 if(state.weeklyRatingIndex!==undefined)state.weeklyRatingIndex=Math.min(drills.length,state.weeklyRatingIndex+1);
 delete state.weeklyRatingSelection;
 if(state.current<drills.length-1)state.current++;else state.finished=true;
 ensureWeeklyLearning();
 reconcileBallDayPlan(old.key,true);
 renderRunner();scrollTimerIntoView(true);
}

function canPreviewNext(){
 const d=run?.plan[run.index];
 return !!d&&run.phase==='rest'&&d.set===d.total&&nextOpenTrainingSet(run)>=0;
}
function advancePreview(){
 if(!run||run.extraStarting||run.finishPending||isReadOnly()||!(run.phase==='review'||canPreviewNext()))return;
 const target=nextOpenTrainingSet(run);
 if(target>=0)moveTrainingSet(target);
}
function removeExerciseScrollSpace(){
 exerciseScrollSpace?.remove();
 exerciseScrollSpace=null;
}
function keepExercisePosition(move,direction){
 const panel=$('.exercise-progress');
 if(!panel||!document.scrollingElement){move(direction);return}
 const scroller=document.scrollingElement;
 const offset=panel.getBoundingClientRect().top;
 if(!exerciseScrollSpace){
  exerciseScrollSpace=document.createElement('div');
  exerciseScrollSpace.setAttribute('aria-hidden','true');
  document.body.append(exerciseScrollSpace);
 }
 const space=exerciseScrollSpace;
 // Keep the old scroll position reachable while the exercise markup is replaced.
 space.style.height=`${scroller.scrollTop+scroller.clientHeight}px`;
 keepingExercisePosition=true;
 try{move(direction)}finally{
  keepingExercisePosition=false;
  const nextPanel=$('.exercise-progress');
  if(nextPanel){
   const target=Math.max(0,Math.round(scroller.scrollTop+nextPanel.getBoundingClientRect().top-offset));
   const naturalHeight=scroller.scrollHeight-space.offsetHeight;
   space.style.height=`${Math.max(0,target+scroller.clientHeight-naturalHeight)}px`;
   window.scrollTo({top:target,behavior:'instant'});
  }else removeExerciseScrollSpace();
 }
}
function bindExerciseNavigation(move){
 $('#exercise-prev')?.addEventListener('click',()=>keepExercisePosition(move,-1));
 $('#exercise-next')?.addEventListener('click',()=>keepExercisePosition(move,1));
}
function jumpExercise(direction){
 if(!run||run.individual||run.extraStarting||run.finishPending||isReadOnly())return;
 const target=exerciseTarget(run,direction);
 if(target>=0)moveTrainingSet(target);
}
function moveTrainingSet(target){
 if(target===run.index)return;
 syncBallTime();resetBallClock();colourPerception.stop(true);
 if(!run.extraSeconds&&(['count','work'].includes(run.phase)||run.phase==='rest'&&sameNext())){
  const remaining=Math.max(0,run.paused?run.remaining:(run.deadline-Date.now())/1000);
  const row=run.plan[run.index];
  if(run.section==='juggling'&&run.phase==='work'&&remaining<row.work)markPracticeDay(row.key,run.day);
  (run.checkpoints??={})[run.index]={phase:run.phase,remaining};
 }
 selectTrainingSet(target);
}
function selectTrainingSet(target){
 clearInterval(tick);silence();
 for(const key of ['extraOpen','extraMinutes','extraSeconds'])delete run[key];
 run.navigationVersion=(run.navigationVersion||0)+1;
 run.index=target;run.masterConfirm=false;run.selectedCompleted=exerciseComplete(run);
 const checkpoint=run.checkpoints?.[target];
 if(checkpoint&&!run.selectedCompleted)delete run.checkpoints[target];
 if(checkpoint?.extraSeconds&&!run.selectedCompleted)run.extraSeconds=checkpoint.extraSeconds;
 run.phase=checkpoint?.phase||(trainingSetDone(run,target)?'review':'ready');
 run.remaining=checkpoint?.remaining??(run.phase==='ready'?5:0);
 run.paused=!!checkpoint;
 if(checkpoint&&!run.selectedCompleted)prepareTrainingContinuation(run);
 if(run.selectedCompleted){run.phase='review';run.remaining=0;run.paused=false;}
 run.last=Math.ceil(run.remaining);
 renderRunner();scrollTimerIntoView(true);
}
const rewardShown=new Set();
function canEndRepeat(){return !!run&&!run.exerciseRepeat&&run.repeatMode&&run.day===date()&&!!state.blockDone?.[date()]?.includes(run.section)&&rewardShown.has(date()+':'+run.section)}
function endRepeat(){if(isReadOnly())return;if(!canEndRepeat())return;syncBallTime();resetBallClock();silence();document.querySelectorAll('video').forEach(v=>v.pause());run.paused=false;complete();render()}
const rewardIcons={ball:'⚽',feints:'⚡',juggling:'🏆'};
function animateReward(host){
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!host.animate)return;
 const medal=host.querySelector('.reward-medal'),particles=host.querySelector('.reward-particles');
 medal.animate([{transform:'scale(.25) rotate(-16deg)',opacity:0},{transform:'scale(1.13) rotate(5deg)',opacity:1,offset:.6},{transform:'scale(1) rotate(0)',opacity:1}],{duration:750,easing:'cubic-bezier(.2,.8,.2,1)'});
 for(let i=0;i<32;i++){const p=document.createElement('span');p.className='reward-particle';p.style.background=['#e7b544','#4ca77a','#94d4b3'][i%3];particles.append(p);const angle=i/32*Math.PI*2,dx=Math.cos(angle)*(90+i%4*24),dy=Math.sin(angle)*100;
 const motion=p.animate([{transform:'translate(0,0) rotate(0)',opacity:0},{transform:`translate(${dx*.65}px,${dy-50}px) rotate(${i*19}deg)`,opacity:1,offset:.3},{transform:`translate(${dx}px,${dy+190}px) rotate(${i*37}deg)`,opacity:0}],{duration:1800,delay:100+i%5*35,easing:'ease-out',fill:'both'});motion.onfinish=()=>p.remove();motion.oncancel=()=>p.remove()}
}
function renderCompletion(section){
 $('#runner').classList?.remove('juggling-runner','ball-runner','feints-runner','summary-runner');
 const showCard=playerCards.wantsCompletion(section);$('#runner').classList?.add('summary-runner');
 $('#runner').innerHTML=`${previewTrainingSummary(section)}<section class="card"><div class="reward-finish${showCard?' player-card-completion':''}">${showCard?'<div class="player-card-panel"><div data-player-card></div></div>':''}<div class="reward-check" aria-hidden="true">✓</div><h2 class="center">${sectionNames[section]} geschafft!</h2>${colourPerception.summary()}<button class="primary" id="close">Übungen ansehen</button></div></section>`;
 $('#close').onclick=browseCompletedTraining;if(typeof bindIndividualJuggling==='function')bindIndividualJuggling();void syncScreenAwake();
 if(showCard)playerCards.completion(section);
}

function browseCompletedTraining(){
 if(isReadOnly())return;
 const section=run?.section||activeSection;
 if(section==='ball')reconcileBallDayPlan();
 if(!run){
  const rows=state.completedPlans?.[date()]?.[section]||[];
  if(!rows.length){start();return}
  run=runs[section]={day:date(),section,plan:rows,index:0,completedSets:rows.map((_,i)=>i),completedBlocks:[],phase:'done',remaining:0,paused:false};
 }
 if(run.phase!=='done'&&run.phase!=='review'){renderRunner();return}
 const first=run.plan[0];
 const current=run.plan.findIndex((row,index)=>row.kind===first.kind&&row.key===first.key&&!trainingSetDone(run,index));
 selectTrainingSet(current>=0?current:first.total-1);
}
function startExerciseRepeat(){
 if(isReadOnly()||!run||run.exerciseRepeat||run.phase!=='review'||!exerciseComplete(run)||playerCards.trainingPaused())return;
 const scheduled=run, row=run.plan[run.index], first=run.index-row.set+1;
 clearInterval(tick);
 run=runs[run.section]={day:scheduled.day,section:scheduled.section,plan:scheduled.plan.slice(first,first+row.total),index:0,phase:'ready',remaining:5,paused:false,completedSets:[],completedBlocks:[],repeatMode:true,exerciseRepeat:scheduled,rotations:levels.map(()=>0)};
 renderRunner();
 void countdown();
}
function returnFromExerciseRepeat(){
 if(isReadOnly()||!run?.exerciseRepeat)return;
 syncBallTime();resetBallClock();colourPerception.stop(true);clearInterval(tick);silence();
 run=runs[run.section]=run.exerciseRepeat;
 renderRunner();scrollTimerIntoView(true);
 if(typeof dropboxBackup!=='undefined')dropboxBackup.changed(true);
}

function trainingProgress(value){return new Set(value.completedSets||[]).size}

function renderRunner(){colourPerception.sync();save();refreshDayOverview();void syncScreenAwake();if(!$('#runner')||!run)return;$('#runner .pause-media-video video')?.pause();if(run.phase==='done'){renderCompletion(run.section||activeSection);return}$('#runner').classList?.remove('juggling-runner','ball-runner','feints-runner','summary-runner');const last=canFinishTraining(run)&&dailyPlanSettled(run);$('#runner').classList?.toggle('juggling-runner',run.section==='juggling');$('#runner').classList?.toggle('ball-runner',run.section==='ball');$('#runner').classList?.toggle('feints-runner',run.section==='feints');$('#runner').innerHTML=run.individual?individualJugglingRunnerMarkup(run):run.section==='juggling'?jugglingRunnerMarkup(run,last):run.section==='ball'?ballRunnerMarkup(run,last):feintsRunnerMarkup(run,last);colourPerception.sync();bindScores();bindJugglingExtra();if(typeof bindIndividualJuggling==='function')bindIndividualJuggling();$('#repeat-exercise')?.addEventListener('click',startExerciseRepeat);$('#repeat-return')?.addEventListener('click',returnFromExerciseRepeat);$('#end-repeat')?.addEventListener('click',endRepeat);bindExerciseNavigation(jumpExercise);bindPausedBallMedia($('#runner'));$('#next-drill')?.addEventListener('click',advancePreview);$('#finish-area')?.addEventListener('click',finishArea);$('#run-master')?.addEventListener('click',()=>preserveScroll(()=>{run.masterConfirm=true;renderRunner()}));$('#confirm-master')?.addEventListener('click',masterRunDrill);$('#cancel-master')?.addEventListener('click',()=>preserveScroll(()=>{run.masterConfirm=false;renderRunner()}));$('#ready')?.addEventListener('click',countdown);$('#pause')?.addEventListener('click',pauseRun);$('#resume')?.addEventListener('click',resumeRun);$('#restart')?.addEventListener('click',countdown);$('#close')?.addEventListener('click',start)}
function finishArea(){
 if(isReadOnly()||!canFinishTraining(run)||run.finishPending)return;
 const expected=run;expected.finishPending=true;const button=$('#finish-area');if(button){button.disabled=true;button.textContent='Karte wird vorbereitet …'}
 const finish=ready=>{delete expected.finishPending;if(run!==expected||tab!=='today'||!canFinishTraining(run)||isReadOnly())return;if(ready===false)toast('Kartensound konnte nicht gestartet werden. Versuche die Kartenanimation erneut.');silence();complete();render()};
 if(typeof cardAudio!=='undefined'&&cardAudio.enabled())void cardAudio.prepare().then(finish,finish);else finish();
}

function trainingFinished(){const sections=enabledSections();return sections.length>0&&sections.every(k=>state.blockDone?.[date()]?.includes(k))}

function complete(){if(isReadOnly())return;syncBallTime();resetBallClock();
 if(run.section==='juggling'&&run.phase==='work'&&run.remaining<run.plan[run.index].work)markPracticeDay(run.plan[run.index].key,run.day);
 if(typeof creditWeeklyRatingDay==='function')creditWeeklyRatingDay(run);
 preserveDiscardedWork(run);
 delete run.extraSeconds;delete run.checkpoints;run.rewardPending=true;run.phase='done';delete run.selectedCompleted;clearInterval(tick);state.completedPlans=state.completedPlans||{};state.completedPlans[date()]=state.completedPlans[date()]||{};Object.keys(state.completedPlans).sort().slice(0,-2).forEach(day=>delete state.completedPlans[day]);state.blockDone=state.blockDone||{};state.blockDone[date()]=[...new Set([...(state.blockDone[date()]||[]),run.section||'ball'])];if(!state.sessions.includes(date()))state.sessions.push(date());playerCards.completed(run.section||'ball');save();const backup=typeof dropboxBackup!=='undefined'?dropboxBackup.saveNow():null;return backup}
function bindScores(){
 if(isReadOnly())return;
 document.querySelectorAll('[data-score]').forEach(form=>form.onsubmit=event=>{
  event.preventDefault();
  const input=form.querySelector('input');
  const n=Number(input.value);
  if(!Number.isInteger(n)||n<0||n>99999)return;
  const alignTimer=run?.section==='ball'&&['count','work','rest','review'].includes(run.phase)&&form.closest('#runner.ball-runner');
  const changed=recordScore(form.dataset.score,Number(form.dataset.duration),n,form.dataset.colourScore==='true');
  save();
  if(changed&&typeof dropboxBackup!=='undefined')dropboxBackup.changed(true);
  toast(changed?'Tagesbestwert gespeichert':'Dein höherer Tagesbestwert bleibt gespeichert');
  if(alignTimer){
   input.blur();
   render();
   scrollTimerIntoView(true);
  }else preserveScroll(()=>render());
 });
}

function scoreCategory(key){const drill=drills.find(d=>d.id===key);return drill?drill.level:key.startsWith('feint:')?4:5}
let recordOpenArea=null,recordOpenLevel=null,recordOpenExercise=null;
function recordExerciseCard(k){
 const category=scoreCategory(k),name=techNames[k]||title(drills.find(d=>d.id===k)||{id:k,name:''}),scores=state.scores.filter(x=>x.key===k&&x.date<=date()),durations=[...new Set(scores.map(x=>x.duration))].sort((a,b)=>a-b),days=practiceDayList(k).length,preferred=category<4?state.work:0;
 const selected=recordSelectedDurations.get(k),duration=durations.includes(selected)?selected:durations.includes(preferred)?preferred:durations.at(-1)??preferred,selectedScores=scores.filter(row=>row.duration===duration),history=recordHistoryMarkup(k,selectedScores);
 return `<details class="card record-exercise" name="record-exercises" data-record-exercise="${esc(k)}" ${recordOpenExercise===k?'open':''}><summary><span class="record-exercise-heading"><span class="record-title-row"><button type="button" class="record-exercise-name" data-record-title="${esc(name)}" title="${esc(name)}">${esc(name)}</button>${duration?`<span class="record-duration">${duration} s</span>`:''}<span class="record-chevron" aria-hidden="true"></span></span><span class="record-metric-group">${recordCompactMetrics(k,duration,days)}</span></span></summary><div class="record-exercise-body">${durations.length>1?`<div class="record-durations" role="group" aria-label="Satzdauer">${durations.map(t=>`<button type="button" data-record-duration="${t}" data-record-key="${esc(k)}" aria-pressed="${t===duration}">${t} s</button>`).join('')}</div>`:''}${selectedScores.length?recordChartMarkup(k,duration,false,false):''}${history}</div></details>`;
}
function bindCompactRecords(){
 document.querySelectorAll('[data-record-duration]').forEach(button=>button.onclick=()=>{recordSelectedDurations.set(button.dataset.recordKey,Number(button.dataset.recordDuration));recordOpenExercise=button.dataset.recordKey;render()});
 document.querySelectorAll('[data-record-title]').forEach(button=>button.onclick=event=>{
  event.preventDefault();event.stopPropagation();
  if(button.scrollWidth<=button.clientWidth){const panel=button.closest('details');panel.open=!panel.open;return}
  const dialog=document.createElement('dialog');dialog.className='record-title-dialog';dialog.setAttribute('aria-label','Vollständiger Übungsname');dialog.innerHTML=`<p>${esc(button.dataset.recordTitle)}</p><button type="button">Schließen</button>`;document.body.append(dialog);const close=()=>{dialog.close();dialog.remove();button.focus({preventScroll:true})};dialog.querySelector('button').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close()});dialog.showModal();
 });
}

function recordAreaContents(area){if(area.id!=='ball')return area.keys.map(recordExerciseCard).join('');return levels.map((name,level)=>{const keys=area.keys.filter(k=>scoreCategory(k)===level);if(!keys.length)return '';return `<details class="records-level" name="record-levels" data-record-level="${level}" ${recordOpenLevel===String(level)?'open':''}><summary><span>${name}</span><span class="records-area-count">${keys.length} ${keys.length===1?'Übung':'Übungen'}</span></summary><div class="records-level-body">${keys.map(recordExerciseCard).join('')}</div></details>`}).join('')}
function closeRecordDescendants(host){
 host.querySelectorAll('[data-record-exercise]').forEach(exercise=>{if(recordOpenExercise===exercise.dataset.recordExercise)recordOpenExercise=null});
 host.querySelectorAll('[data-record-level]').forEach(level=>{if(recordOpenLevel===level.dataset.recordLevel)recordOpenLevel=null});
 host.querySelectorAll('details[open]').forEach(child=>child.open=false);
}
function renderRecords(){if(manualTrainingUI.open&&!isReadOnly()){renderManualTraining();return}const keys=[...new Set([...(state.manualTraining||[]).filter(r=>r.area!=='feints'&&r.date<=date()).map(r=>r.key),...state.scores.filter(x=>!x.key.startsWith('feint')).map(x=>x.key),...Object.keys(state.practiceCounts||{}).filter(k=>practiceDayList(k).length&&(Object.hasOwn(techNames,k)||state.scores.some(row=>row.key===k)))])].sort((a,b)=>scoreCategory(a)-scoreCategory(b)||a.localeCompare(b,undefined,{numeric:true}));
 const areas=[['ball','Ballbeherrschung'],['juggling','Jonglieren']].map(([id,name])=>({id,name,keys:keys.filter(k=>(scoreCategory(k)<4?'ball':'juggling')===id)})).filter(a=>a.keys.length);
 if(!keys.includes(recordOpenExercise))recordOpenExercise=null;if(!areas.some(a=>a.id===recordOpenArea))recordOpenArea=null;if(!keys.some(k=>String(scoreCategory(k))===recordOpenLevel))recordOpenLevel=null;
 $('#view').innerHTML=`<h2>Deine Rekorde</h2>${playerCards.collectionMarkup()}${todayNavigation.goal()}${areas.length?areas.map(a=>`<details class="records-area" name="record-areas" data-record-area="${a.id}" ${recordOpenArea===a.id?'open':''}><summary><span>${a.name}</span><span class="records-area-count">${a.keys.length} ${a.keys.length===1?'Übung':'Übungen'}</span></summary><div class="records-area-body">${recordAreaContents(a)}</div></details>`).join(''):'<div class="card">'+(isReadOnly()?'Für diesen Stand liegen noch keine Rekorde vor.':'Noch keine Ergebnisse. Trage dein erstes Ergebnis nach einer Übung ein.')+'</div>'}${manualTrainingEntryButton()}`;
 document.querySelectorAll('[data-record-area]').forEach(area=>area.addEventListener('toggle',()=>{if(!area.isConnected)return;if(area.open){recordOpenArea=area.dataset.recordArea;document.querySelectorAll('[data-record-area]').forEach(other=>{if(other!==area){closeRecordDescendants(other);other.open=false}});area.querySelectorAll('.record-chart').forEach(drawRecordChart)}else{closeRecordDescendants(area);if(recordOpenArea===area.dataset.recordArea)recordOpenArea=null}}));
 document.querySelectorAll('[data-record-level]').forEach(level=>level.addEventListener('toggle',()=>{if(!level.isConnected)return;if(level.open){recordOpenLevel=level.dataset.recordLevel;document.querySelectorAll('[data-record-level]').forEach(other=>{if(other!==level){closeRecordDescendants(other);other.open=false}});level.querySelectorAll('.record-chart').forEach(drawRecordChart)}else{closeRecordDescendants(level);if(recordOpenLevel===level.dataset.recordLevel)recordOpenLevel=null}}));
 document.querySelectorAll('[data-record-exercise]').forEach(exercise=>exercise.addEventListener('toggle',()=>{if(!exercise.isConnected)return;if(exercise.open){recordOpenExercise=exercise.dataset.recordExercise;document.querySelectorAll('[data-record-exercise]').forEach(other=>{if(other!==exercise){closeRecordDescendants(other);other.open=false}});exercise.querySelectorAll('.record-chart').forEach(drawRecordChart)}else{closeRecordDescendants(exercise);if(recordOpenExercise===exercise.dataset.recordExercise)recordOpenExercise=null}}));
 bindManualTrainingEntry();bindCompactRecords();playerCards.collection();mountRecordCharts();bindRecordHistory()}

function weekdayPicker(key,name){const full=['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];return `<fieldset class="weekday-picker" aria-label="Trainingstage für ${name}"><div class="weekday-row">${['Mo','Di','Mi','Do','Fr','Sa','So'].map((d,i)=>`<label><input type="checkbox" data-weekdays="${key}" value="${i}" aria-label="${full[i]} für ${name}" ${state.weekdays[key].includes(i)?'checked':''}><span>${d}</span></label>`).join('')}</div></fieldset>`}
function num(id,label,value,min=0,max=100){return `<label>${label}<input type="number" id="${id}" value="${value}" min="${min}" max="${max}" required></label>`}
function drillOptions(selected,byIndex=false){return levels.map((l,k)=>`<optgroup label="${'★'.repeat(k+1)} · ${l.replace(/ ★+/,'')}">${drills.map((d,i)=>d.level===k?`<option value="${byIndex?i:d.id}" ${String(selected)===String(byIndex?i:d.id)?'selected':''}>${esc(title(d))}</option>`:'').join('')}</optgroup>`).join('')}
function extraCount(value){if(String(value).trim()==='')return null;const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=20?n:null}
function extraFields(ids){return ids.map((id,i)=>`<label>Zusatzübung ${i+1}<select data-extra="${i}" aria-label="Zusatzübung ${i+1}">${drillOptions(id)}</select></label>`).join('')}
function confirmInline(host,text,action){host.innerHTML=`<div class="divider" role="alert"><p>${text}</p><div class="two"><button type="button" data-confirm>Bestätigen</button><button type="button" data-cancel>Abbrechen</button></div></div>`;host.querySelector('[data-confirm]').onclick=action;host.querySelector('[data-cancel]').onclick=()=>host.innerHTML=''}
function applyBackupData(data,viewOnly=false){if(isReadOnly()&&!viewOnly)return;clearRuns();state={...defaults(),...data};state.colourSets=normalizeColourSettings(state.colourSets);state.weekdays=normalizeWeekdays(state.weekdays);state.juggleMinutes={...defaults().juggleMinutes,...state.juggleMinutes};state.extraIds=state.extraIds||[];state.scores=normalizeScores(state.scores);state.colourScores=normalizeScores(Array.isArray(state.colourScores)?state.colourScores:[]);state.colourTraining=normalizeColourTraining(state.colourTraining);state.weeklyLearning=normalizeWeeklyLearning(state.weeklyLearning);state.ballTraining=normalizeBallTraining(state.ballTraining);syncManualScores();backfillJugglingDays(state);playerCards.init();if(!viewOnly){backfillWeeklyRatingDays();if(recoverWeeklyRatingDays())playerCards.repairWeeklyRating()}if(viewOnly){runs={};run=null;progressReady=false}else restoreTraining();todayNavigation.restore();save();render()}
function clearRuns(){colourPerception.stop(true);syncBallTime();resetBallClock();clearInterval(tick);silence();run=null;runs={};if(wake)wake.release().catch(()=>{});wake=null}
function validBackup(s){return s&&(s.weeklyRatingIndex===undefined||Number.isInteger(s.weeklyRatingIndex)&&s.weeklyRatingIndex>=0&&s.weeklyRatingIndex<=drills.length)&&(s.weeklyRatingSelection===undefined||s.weeklyRatingSelection&&['days','baseline'].every(key=>Number.isInteger(s.weeklyRatingSelection[key])&&s.weeklyRatingSelection[key]>=0&&s.weeklyRatingSelection[key]<=6))&&(s.weeklyRatingBackfilled===undefined||typeof s.weeklyRatingBackfilled==='boolean')&&(!Object.hasOwn(s,'weeklyRatingProgress')||validWeeklyRatingProgress(s.weeklyRatingProgress))&&(!Object.hasOwn(s,'jugglingIndividualCredits')||validIndividualJugglingCredits(s.jugglingIndividualCredits))&&(!Object.hasOwn(s,'manualTraining')||validManualTraining(s.manualTraining))&&playerCards.valid(s)&&(!Object.hasOwn(s,'areaTrainingHistory')||validAreaTrainingHistory(s.areaTrainingHistory))&&(!Object.hasOwn(s,'weeklyLearning')||validWeeklyLearning(s.weeklyLearning))&&(!Object.hasOwn(s,'colourTraining')||(Array.isArray(s.colourTraining)&&s.colourTraining.every(validColourTrainingRow)))&&(!Object.hasOwn(s,'colourSets')||validColourSettings(s.colourSets))&&(!Object.hasOwn(s,'colourScores')||(Array.isArray(s.colourScores)&&s.colourScores.every(x=>x&&typeof x.key==='string'&&Number.isInteger(x.value)&&x.value>=0&&x.value<=99999&&validTrainingDate(x.date)&&Number.isFinite(x.duration)&&x.duration>0)))&&(!Object.hasOwn(s,'weekdays')||(s.weekdays&&typeof s.weekdays==='object'&&!Array.isArray(s.weekdays)&&scheduleKeys.every(k=>!Object.hasOwn(s.weekdays,k)||validDayList(s.weekdays[k]))))&&s.version===1&&Array.isArray(s.scores)&&Array.isArray(s.reviews)&&s.reviews.length===4&&Number.isInteger(s.current)&&s.current>=0&&s.current<drills.length&&s.groups&&Array.isArray(s.cursors)&&s.cursors.length===4&&s.cursors.every(Number.isFinite)&&Array.isArray(s.sessions)&&['work','rest','sets','feintSets','feintWork','feintRest'].every(k=>Number.isInteger(s[k])&&s[k]>=1&&s[k]<=600)&&s.reviews.every(x=>Number.isInteger(x.count)&&x.count>=0&&x.count<=20&&Number.isInteger(x.sets)&&x.sets>=1&&x.sets<=20)&&s.scores.every(x=>typeof x.key==='string'&&Number.isInteger(x.value)&&x.value>=0&&typeof x.date==='string'&&Number.isFinite(x.duration))&&(!s.juggleMinutes||Object.keys(techNames).every(k=>Number.isFinite(s.juggleMinutes[k])&&s.juggleMinutes[k]>=.5&&s.juggleMinutes[k]<=120))&&(!s.extraIds||Array.isArray(s.extraIds)&&s.extraIds.length<=20&&s.extraIds.every(id=>drills.some(d=>d.id===id)))&&(!s.practiceCounts||typeof s.practiceCounts==='object'&&Object.values(s.practiceCounts).every(days=>days&&typeof days==='object'&&Object.values(days).every(n=>Number.isInteger(n)&&n>=0)))&&(!s.extraSets||Number.isInteger(s.extraSets)&&s.extraSets>=1&&s.extraSets<=20)&&(!Object.hasOwn(s,'ballTraining')||validBallTraining(s.ballTraining))}
const backupStatusKey='balltraining-backup-created-v1';
let lastBackupDate='';
try{
 const saved=localStorage.getItem(backupStatusKey);
 if(/^\d{4}-\d{2}-\d{2}$/.test(saved||'')&&Number.isFinite(Date.parse(saved))&&new Date(saved).toISOString().slice(0,10)===saved)lastBackupDate=saved;
}catch{}
function backupStatusText(){return lastBackupDate?'Letzte Backup-Erstellung: '+lastBackupDate.split('-').reverse().join('.'):'Noch keine Backup-Erstellung erfasst'}
function markBackupCreated(){
 lastBackupDate=date();try{localStorage.setItem(backupStatusKey,lastBackupDate)}catch{}
 const status=$('#backup-status');if(status)status.textContent=backupStatusText();
}
function clearBackupStatus(){lastBackupDate='';try{localStorage.removeItem(backupStatusKey)}catch{}}
let backupUrl=null;
async function exportBackup(){if(typeof isReadOnly==='function'&&isReadOnly())return;const text=JSON.stringify(state,null,2),name='fussball-backup-'+date()+'.json',blob=new Blob([text],{type:'application/json'});if(backupUrl)URL.revokeObjectURL(backupUrl);backupUrl=URL.createObjectURL(blob);$('#backup-result').innerHTML=`<p role="status">Backup-Datei erstellt. Zum dauerhaften Sichern in Dateien speichern.</p><a class="download" id="backup-link" href="${backupUrl}" download="${name}">Backup-Datei herunterladen</a><details><summary>Alternative: Backup-Text kopieren</summary><textarea id="backup-text" aria-label="Backup-Text" rows="6" readonly></textarea><button type="button" id="copy-backup">Backup-Text kopieren</button><p class="hint">Den Text bei Bedarf als JSON-Datei sichern.</p></details>`;$('#backup-text').value=text;markBackupCreated();$('#copy-backup').onclick=async()=>{try{await navigator.clipboard.writeText(text);toast('Backup-Text kopiert')}catch{$('#backup-text').select();toast('Bitte den markierten Text kopieren.')}};try{const file=new File([text],name,{type:'application/json'});if(navigator.canShare?.({files:[file]})&&navigator.share){await navigator.share({files:[file]});toast('Backup an das Teilen-Menü übergeben')}else{$('#backup-link').click();toast('Backup erstellt. Falls kein Download startet, nutze den sichtbaren Link.')}}catch(e){toast(e.name==='AbortError'?'Teilen abgebrochen. Die Backup-Datei steht weiterhin unten bereit.':'Bitte den Download-Link oder den Backup-Text unten verwenden.')}}
function openSettingsPanel(panel){
 document.querySelectorAll('[data-settings-panel]').forEach(other=>{if(other!==panel)other.open=false});
 panel.open=true;
}
function bindSettingsPanels(){
 document.querySelectorAll('[data-settings-panel]').forEach(panel=>panel.addEventListener('toggle',()=>{
  if(panel.isConnected&&panel.open)openSettingsPanel(panel);
 }));
}
function reportSettingsValidity(form){
 const invalid=[...form.elements].find(input=>input.willValidate&&!input.validity.valid);if(!invalid)return true;
 const panel=invalid.closest('[data-settings-panel]');if(panel){panel.hidden=false;openSettingsPanel(panel)}
 // Reveal a bad value before focusing it, including nested stage panels.
 for(let parent=invalid.parentElement;parent&&parent!==form;parent=parent.parentElement){
  if(parent.tagName==='DETAILS')parent.open=true;if(parent.hidden)parent.hidden=false;
 }
 invalid.reportValidity();return false;
}
function parseJuggleMinutes(value){
 const text=String(value).trim();if(!/^(?:\d+(?:[,.]\d*)?|[,.]\d+)$/.test(text))return null;
 const minutes=Number(text.replace(',','.'));
 return Number.isFinite(minutes)&&minutes>=0.5&&minutes<=120&&Number.isInteger(minutes*2)?minutes:null;
}
function validateJugglingMinutes(){
 for(const key of Object.keys(techNames)){
  const input=$('#minutes-'+key);
  input.setCustomValidity(parseJuggleMinutes(input.value)===null?'Bitte 0,5 bis 120 Minuten in Schritten von 0,5 eingeben.':'');
 }
}
function renderSettings(){$('#view').innerHTML=`<h2>Einstellungen</h2><div class="card"><label>Dein Name<input id="name" form="settings" value="${esc(state.name)}" maxlength="30" style="width:55%"></label></div>${Object.keys(runs).length||run?'<p class="hint">Änderungen an Ballbeherrschung und am Jonglierplan aktualisieren den heutigen Plan beim Speichern. Absolvierte Sätze bleiben angerechnet.</p>':''}${playerCards.pauseMarkup()}${playerCards.settingsMarkup()}<form id="settings" novalidate><div class="card"><h3>Trainingsgruppen</h3><label>Ballbeherrschung<input id="g-ball" type="checkbox" ${state.groups.ball?'checked':''}></label><label>Finten<input id="g-feints" type="checkbox" ${state.groups.feints?'checked':''}></label><label>Jonglieren<input id="g-juggling" type="checkbox" ${['toe','free','touches'].some(k=>state.groups[k])?'checked':''}></label></div>
<details class="card settings-panel" name="settings-panels" data-settings-panel="ball" id="ball-settings" ${state.groups.ball?'':'hidden'}><summary>Ballbeherrschung</summary><div class="settings-panel-body"><h3>Zeiten</h3>${num('work','Sekunden pro Satz',state.work,5,600)}${num('rest','Sekunden Pause',state.rest,5,600)}<h3>Wochenübung</h3>${weekdayPicker('weekly','Wochenübung')}<select id="current" aria-label="Wochenübung">${drillOptions(state.current,true)}</select><p class="hint">Alle vorherigen Übungen gelten als gemeistert.</p>${num('sets','Sätze',state.sets,1,20)}<h3>Wiederholung</h3>${weekdayPicker('review','Wiederholung')}<p class="hint">Nur gemeisterte Übungen. 0 verschiedene Übungen schaltet eine Stufe aus.</p>${levels.map((l,i)=>`<details ${i===0?'open':''}><summary>${l}</summary>${num('count'+i,'Verschiedene Übungen',state.reviews[i].count,0,20)}${num('rsets'+i,'Sätze pro Übung',state.reviews[i].sets,1,20)}${num('colour-review-'+i,'Davon mit Farberkennung',Math.min(state.colourSets.review[i],state.reviews[i].sets),0,state.reviews[i].sets)}</details>`).join('')}<p class="hint colour-settings-note">Farberkennung: normale Sätze zuerst, danach Farben laut nennen. Mikrofonfreigabe erforderlich. Die Spracherkennung übernimmt dein Browser.</p><h3 class="settings-extras-heading">Feste Zusatzübungen</h3><label>Feste Zusatzübungen aktivieren<input id="extras-enabled" type="checkbox" ${state.extrasEnabled?'checked':''}></label><div id="extra-options" ${state.extrasEnabled?'':'hidden'}>${weekdayPicker('extras','Zusatzübungen')}${num('extra-count','Anzahl der Übungen',state.extraIds.length||1,1,20)}${num('extra-sets','Sätze pro Zusatzübung',state.extraSets,1,20)}${num('colour-extras','Davon mit Farberkennung',Math.min(state.colourSets.extras,state.extraSets),0,state.extraSets)}<div id="extra-fields">${extraFields(state.extraIds.length?state.extraIds:['001'])}</div></div></div></details>
<details class="card settings-panel" name="settings-panels" data-settings-panel="feints" id="feints-settings" ${state.groups.feints?'':'hidden'}><summary>Finten</summary><div class="settings-panel-body">${weekdayPicker('feints','Finten')}<p class="hint">Du wählst deine Finte beim Training selbst.</p>${num('feintSets','Sätze',state.feintSets,1,20)}${num('feintWork','Sekunden pro Satz',state.feintWork,5,600)}${num('feintRest','Sekunden Pause',state.feintRest,5,600)}</div></details>
<details class="card settings-panel" name="settings-panels" data-settings-panel="juggling" id="juggling-settings" ${['toe','free','touches'].some(k=>state.groups[k])?'':'hidden'}><summary>Jonglieren</summary><div class="settings-panel-body">${Object.entries(techNames).map(([k,n])=>`<label class="settings-subheading">${n}<input type="checkbox" id="g-${k}" ${state.groups[k]?'checked':''}></label><label>Minuten<input aria-label="Minuten ${n}" class="juggle-minutes" type="text" inputmode="decimal" lang="de" id="minutes-${k}" value="${esc(String(state.juggleMinutes[k]).replace('.',','))}" required></label>${weekdayPicker(k,n)}`).join('')}</div></details></form>
<details class="card settings-panel" name="settings-panels" data-settings-panel="more"><summary>Weitere Einstellungen</summary><div class="settings-panel-body"><section class="settings-subsection"><h3>Signaltöne</h3><p class="hint">Medienlautstärke am Gerät hochstellen. Die App kann die Systemlautstärke nicht ändern.</p><button type="button" id="test-sound">Ton testen</button>${cardAudio.settingsMarkup()}</section>${speechTestLog.markup()}<section class="settings-subsection"><h3>Backup und Wiederherstellung</h3><p class="hint">Auf iPhone und iPad öffnet sich nach Möglichkeit das Teilen-Menü: „In Dateien sichern“ wählen. Alternativ die erzeugte Datei herunterladen.</p><p class="hint" id="backup-status" role="status">${esc(backupStatusText())}</p><button id="export" type="button">Backup speichern</button><div id="backup-result"></div><label>Backup laden<input id="import" type="file" accept="application/json,.json" style="width:60%"></label><details><summary>Alternative: Backup als Text wiederherstellen</summary><p class="hint">Hier den vollständigen Inhalt einer Backup-JSON-Datei einfügen. Normalerweise genügt „Backup laden“.</p><textarea id="import-text" rows="5" aria-label="Backup zum Wiederherstellen"></textarea><button type="button" id="import-paste">Backup-Text laden</button></details><div id="import-confirm"></div></section>${typeof dropboxBackup!=='undefined'?dropboxBackup.markup():''}<section class="settings-subsection"><h3>Zurücksetzen</h3><button type="button" id="reset-settings">Einstellungen zurücksetzen</button><button type="button" id="reset-all">Alle App-Daten löschen</button><div id="reset-confirm"></div></section></div></details><button class="primary" type="submit" form="settings" id="save-settings">Einstellungen speichern</button>`;
bindSettingsPanels();speechTestLog.bind();playerCards.bindSettings();playerCards.bindPause();cardAudio.bindSettings();
const colourLimits=()=>{for(const [total,part] of [...levels.map((_,i)=>['rsets'+i,'colour-review-'+i]),['extra-sets','colour-extras']]){const max=Number($('#'+total).value),field=$('#'+part);if(Number.isInteger(max)&&max>=1&&max<=20){field.max=max;if(Number(field.value)>max)field.value=max}}};
[...levels.map((_,i)=>'rsets'+i),'extra-sets'].forEach(id=>$('#'+id).addEventListener('input',colourLimits));

Object.keys(techNames).forEach(key=>$('#minutes-'+key).oninput=validateJugglingMinutes);
$('#test-sound').onclick=testSound;['ball','feints','juggling'].forEach(k=>$('#g-'+k).onchange=()=>{const panel=$('#'+k+'-settings');panel.hidden=!$('#g-'+k).checked;if(panel.hidden)panel.open=false;else openSettingsPanel(panel);if(k==='juggling'&&$('#g-juggling').checked&&!['toe','free','touches'].some(t=>$('#g-'+t).checked))$('#g-toe').checked=true});$('#extras-enabled').onchange=()=>$('#extra-options').hidden=!$('#extras-enabled').checked;$('#extra-count').oninput=()=>{const count=extraCount($('#extra-count').value);if(count===null)return;const old=[...document.querySelectorAll('[data-extra]')].map(el=>el.value);$('#extra-fields').innerHTML=extraFields(Array.from({length:count},(_,i)=>old[i]||drills[i%drills.length].id))};$('#extra-count').onblur=()=>{if(extraCount($('#extra-count').value)===null)$('#extra-count').value=document.querySelectorAll('[data-extra]').length||1};
$('#settings').onsubmit=e=>{e.preventDefault();validateJugglingMinutes();if(!reportSettingsValidity(e.currentTarget))return;if($('#g-juggling').checked&&!['toe','free','touches'].some(k=>$('#g-'+k).checked)){toast('Bitte mindestens eine Jongliertechnik auswählen.');return}const priorSections=todayNavigation.sections().join();const priorWeekly=drills[state.current]?.id;const index=Number($('#current').value);if(index!==state.current){changeWeeklySelection(index);state.cursors=[0,0,0,0];state.rotated='';delete state.reviewQueues;delete state.daily}state.name=$('#name').value.trim();['work','rest','sets','feintSets','feintWork','feintRest'].forEach(k=>state[k]=Number($('#'+k).value));state.reviews=levels.map((_,i)=>({count:Number($('#count'+i).value),sets:Number($('#rsets'+i).value)}));state.groups={ball:$('#g-ball').checked,feints:$('#g-feints').checked,...Object.fromEntries(['toe','free','touches'].map(k=>[k,$('#g-juggling').checked&&$('#g-'+k).checked]))};state.juggleMinutes=Object.fromEntries(['toe','free','touches'].map(k=>[k,parseJuggleMinutes($('#minutes-'+k).value)]));state.extrasEnabled=$('#extras-enabled').checked;state.extraSets=Number($('#extra-sets').value);state.colourSets={review:levels.map((_,i)=>Number($('#colour-review-'+i).value)),extras:Number($('#colour-extras').value)};state.extraIds=[...document.querySelectorAll('[data-extra]')].map(el=>el.value);state.weekdays=Object.fromEntries(scheduleKeys.map(k=>[k,[...document.querySelectorAll('[data-weekdays="'+k+'"]:checked')].map(el=>Number(el.value))]));delete state.feint;delete state.touch;reopenExtendedPlans(priorWeekly);if(todayNavigation.sections().join()!==priorSections)todayNavigation.showOverviewOnReturn();Object.values(runs).forEach(r=>refreshColourPlan(r));save();toast('Einstellungen gespeichert');render()};
$('#export').onclick=exportBackup;if(typeof dropboxBackup!=='undefined')dropboxBackup.bind();
const prepareImport=text=>{try{const data=JSON.parse(text);if(!validBackup(data))throw Error();confirmInline($('#import-confirm'),'Alle bisherigen Einstellungen, Bestwerte und Fortschritte durch dieses Backup ersetzen?',()=>{if(typeof dropboxBackup!=='undefined')dropboxBackup.localReplaced();applyBackupData(data);toast('Backup wiederhergestellt')})}catch{toast('Die Datei enthält kein gültiges Backup.')}};
$('#import').onchange=async e=>{try{if(e.target.files[0])prepareImport(await e.target.files[0].text())}catch{toast('Datei konnte nicht gelesen werden.')}};$('#import-paste').onclick=()=>prepareImport($('#import-text').value);
$('#reset-settings').onclick=()=>confirmInline($('#reset-confirm'),'Einstellungen zurücksetzen? Wochenübung, Fortschritt und Bestleistungen bleiben erhalten.',()=>{const d=defaults();['work','rest','sets','groups','reviews','feintSets','feintWork','feintRest','juggleMinutes','extrasEnabled','extraSets','extraIds','weekdays','colourSets'].forEach(k=>state[k]=d[k]);save();render();toast('Einstellungen zurückgesetzt')});$('#reset-all').onclick=()=>confirmInline($('#reset-confirm'),'Alle Einstellungen, Fortschritte und Bestwerte auf diesem Gerät endgültig löschen? Sichere vorher ein Backup.',()=>{clearRuns();clearBackupStatus();speechTestLog.reset();if(typeof dropboxBackup!=='undefined')dropboxBackup.localReplaced();state=defaults();save();render();toast('Alle App-Daten gelöscht')})}

function switchTab(next){if(tab==='today'&&next!==tab)todayNavigation.capture();if(run&&next!==tab&&!['ready','review','done'].includes(run.phase)&&!run.paused)pauseRun();document.querySelectorAll('video').forEach(v=>v.pause());tab=next;if(next!=='today'){wakePreparation=null;void syncScreenAwake()}render();if(next==='today')todayNavigation.restoreScroll()}
$('#view').addEventListener('click',showBallTrainingStart);document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));window.addEventListener('pagehide',()=>{colourPerception.stop(true);invalidateAudio();checkpointTraining()});document.addEventListener('visibilitychange',()=>{if(document.hidden){colourPerception.stop(true);invalidateAudio();checkpointTraining()}if(!document.hidden&&checkTrainingDay()){render();return}if(document.hidden&&run&&!['ready','review','done'].includes(run.phase)){if(!run.paused)pauseRun()}void syncScreenAwake()});window.addEventListener('pageshow',()=>syncScreenAwake());window.addEventListener('focus',()=>syncScreenAwake());fetch('drills.json?v=93').then(r=>r.json()).then(d=>{drills=d;state.current=Math.max(0,Math.min(state.current,drills.length-1));playerCards.init();const migrated=backfillWeeklyRatingDays(),recovered=recoverWeeklyRatingDays();if(recovered)playerCards.repairWeeklyRating();restoreTraining();if(migrated||recovered)save();render()}).catch(()=>$('#view').textContent='Übungsliste konnte nicht geladen werden. Bitte neu laden.');

function scheduleMidnightRefresh(){clearTimeout(midnightTimer);const now=new Date(),next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);midnightTimer=setTimeout(()=>{if(checkTrainingDay())render();scheduleMidnightRefresh()},Math.max(1000,next-now+100))}
window.addEventListener('focus',()=>{if(checkTrainingDay())render();scheduleMidnightRefresh()});scheduleMidnightRefresh();







