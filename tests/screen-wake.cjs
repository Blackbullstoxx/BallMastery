'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../app.js','utf8');
const range=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));

(async()=>{
 let now=0,requests=0,ready,releaseHandler,lock;
 const timers=[];
 const ctx=vm.createContext({
  wake:null,run:{phase:'ready',paused:false,section:'juggling',index:0,plan:[{key:'toe',work:180}]},
  tab:'today',document:{hidden:false},Date:{now:()=>now},isReadOnly:()=>false,
  navigator:{wakeLock:{request:async type=>{
   assert.equal(type,'screen');
   if(++requests===1)throw Error('Temporary denial');
   return lock={released:false,addEventListener:(_,handler)=>{releaseHandler=handler},
    async release(){this.released=true;releaseHandler?.()}};
  }}},
  setTimeout:(fn,delay)=>timers.push({fn,delay}),setInterval:()=>1,clearInterval(){},
  tick:null,update(){},renderRunner(){},scrollTimerIntoView(){},refreshColourPlan(){},silence(){},beep(){},
  toast(){assert.fail('a temporary denial must not immediately show a warning')},
  playerCards:{trainingPaused:()=>false},colourPerception:{stop(){},prepare:async()=>true},
  prepareTimerAudio:()=>new Promise(resolve=>{ready=resolve}),ensureAudio:async()=>{}
 });
 vm.runInContext(range('let wakePending=','async function refreshScreenAwakeAfterAudio')+
  range('async function countdown()','function timerText('),ctx);
 const starting=ctx.countdown();
 assert.equal(requests,1,'first request occurs in the start interaction, before audio is ready');
 assert.equal(ctx.run.phase,'ready');
 await new Promise(setImmediate);
 assert.equal(timers[0].delay,500);
 now+=500;await timers.shift().fn();
 assert.equal(ctx.wake,lock);
 ready(true);await starting;
 assert.equal(ctx.run.phase,'count');
 assert.equal(ctx.wake,lock,'retain the lock when the countdown starts');
 ctx.run.phase='work';
 await lock.release();
 assert.equal(ctx.wake,null);
 const retry=timers.shift();now+=retry.delay;await retry.fn();
 assert.equal(ctx.wake,lock,'reacquire a lock released during the exercise');
 ctx.run.paused=true;await ctx.syncScreenAwake();
 assert.equal(ctx.wake,null);
 assert.equal(lock.released,true);
 assert.equal(timers.length,0,'a user pause must not reacquire the lock');

 ctx.run.phase='ready';ctx.run.paused=false;
 const cancelled=ctx.countdown();
 await new Promise(setImmediate);
 ready(false);await cancelled;
 assert.equal(ctx.wake,null,'a failed start must release the preparation lock');
 console.log('PASS: request before audio, recover from denial and release, retain across countdown, cleanup on pause and failed start');
})().catch(error=>{console.error(error);process.exitCode=1});
