// Isolated lifecycle checks: no account, browser install, network or operational mutation.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../public/assets/js/pwa-intro.js', import.meta.url), 'utf8');
const key = 'zanotto:pwa-intro:launch';
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };
class FakeEvent {
  constructor(type, options = {}) { this.type=type;this.detail=options.detail;this.bubbles=!!options.bubbles;this.defaultPrevented=false;Object.assign(this,options); }
  preventDefault(){this.defaultPrevented=true;}
  stopPropagation(){this.stopped=true;}
  stopImmediatePropagation(){this.stopped=true;this.immediate=true;}
}
class Target {
  constructor(){this.listeners=new Map();}
  addEventListener(type,fn,options={}){const list=this.listeners.get(type)||[];if(!list.some(item=>item.fn===fn))list.push({fn,once:!!options?.once});this.listeners.set(type,list);options?.signal?.addEventListener('abort',()=>this.removeEventListener(type,fn),{once:true});}
  removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)||[]).filter(item=>item.fn!==fn));}
  dispatchEvent(event){if(!event.target)event.target=this;event.currentTarget=this;for(const item of [...(this.listeners.get(event.type)||[])]){if(item.once)this.removeEventListener(event.type,item.fn);item.fn.call(this,event);if(event.immediate)break;}if(event.bubbles&&!event.stopped)this.parentNode?.dispatchEvent(event);return !event.defaultPrevented;}
}
function classes(element){const read=()=>new Set(String(element.className||'').split(/\s+/).filter(Boolean));return{add(...values){const set=read();values.forEach(value=>set.add(value));element.className=[...set].join(' ');},remove(...values){const set=read();values.forEach(value=>set.delete(value));element.className=[...set].join(' ');},contains(value){return read().has(value);},toggle(value,force){const set=read(),next=force===undefined?!set.has(value):!!force;next?set.add(value):set.delete(value);element.className=[...set].join(' ');return next;}};}
class Element extends Target {
  constructor(tag,owner){super();this.tagName=tag.toUpperCase();this.ownerDocument=owner;this.children=[];this.attributes=new Map();this.dataset=new Proxy({},{set:(target,name,value)=>{target[name]=String(value);this.attributes.set('data-'+String(name).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),String(value));return true;}});this.className='';this.classList=classes(this);this.hidden=false;this.inert=false;this.open=false;this.disabled=false;this._text='';this.style={setProperty(){},removeProperty(){}};}
  set textContent(value){this._text=String(value??'');this.children=[];}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join(' ');}
  set innerHTML(html){this.children=[];this._text='';const stack=[this];for(const token of String(html).match(/<[^>]+>|[^<]+/g)||[]){if(token.startsWith('</')){if(stack.length>1)stack.pop();continue;}if(token.startsWith('<')){const found=token.match(/^<([\w-]+)/);if(!found)continue;const node=this.ownerDocument.createElement(found[1]);for(const match of token.matchAll(/([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)){if(match.index===1)continue;node.setAttribute(match[1],match[2]??match[3]??match[4]??'');}stack.at(-1).append(node);if(!/\/\s*>$/.test(token)&&!['IMG','SOURCE','INPUT','BR','LINK','META'].includes(node.tagName))stack.push(node);}else stack.at(-1)._text+=token;}}
  append(...nodes){for(let node of nodes){if(typeof node==='string'){const text=new Element('text',this.ownerDocument);text.textContent=node;node=text;}node.remove?.();node.parentNode=this;this.children.push(node);}}
  appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){this.children.forEach(child=>{child.parentNode=null;});this.children=[];this.append(...nodes);}
  remove(){if(this.parentNode?.children)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
  setAttribute(name,value){this.attributes.set(name,String(value));if(name==='class')this.className=String(value);if(name==='id')this.id=String(value);if(name==='hidden')this.hidden=true;if(name==='open')this.open=true;if(name==='src')this.src=String(value);if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(value);}
  getAttribute(name){if(name==='class')return this.className;if(name==='id')return this.id??null;return this.attributes.get(name)??null;}
  hasAttribute(name){return name==='hidden'?this.hidden:name==='open'?this.open:this.attributes.has(name);}
  removeAttribute(name){this.attributes.delete(name);if(name==='hidden')this.hidden=false;if(name==='open')this.open=false;if(name==='src')this._src='';}
  matches(selector){return selector.split(',').some(part=>{let value=part.trim();if(!value)return false;const notHidden=value.includes(':not([hidden])');value=value.replace(':not([hidden])','');if(notHidden&&this.hidden)return false;const id=value.match(/#([\w-]+)/);if(id&&this.id!==id[1])return false;for(const match of value.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(match[1]))return false;for(const match of value.matchAll(/\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]/g))if(!this.hasAttribute(match[1])||(match[2]!==undefined&&this.getAttribute(match[1])!==match[2]))return false;const tag=value.match(/^[a-z][\w-]*/i);return !tag||this.tagName.toLowerCase()===tag[0].toLowerCase();});}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){return this.matches(selector)?this:this.parentNode?.closest?.(selector)||null;}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  focus(){this.ownerDocument.activeElement=this;}
  click(){this.dispatchEvent(new FakeEvent('click',{bubbles:true}));}
  get isConnected(){let node=this;while(node){if(node===this.ownerDocument)return true;node=node.parentNode;}return false;}
}
class Video extends Element {
  constructor(owner,media){super('video',owner);this.media=media;this.muted=false;this.defaultMuted=false;this.volume=1;this.playsInline=false;this.controls=false;this.currentTime=0;this.duration=3.92;this.paused=true;this.readyState=0;this._src='';}
  set src(value){this._src=String(value);if(value)this.media.requests.push(String(value));}
  get src(){return this._src;}
  play(){this.media.playCalls++;this.paused=false;if(this.media.play==='reject')return Promise.reject(new Error('Autoplay blocked'));if(this.media.play==='pending')return new Promise(()=>{});queueMicrotask(()=>{if(this.isConnected){this.readyState=3;this.dispatchEvent(new FakeEvent('playing'));}});return Promise.resolve();}
  pause(){this.paused=true;this.media.pauseCalls++;}
  load(){this.media.loadCalls++;}
}
async function harness({ua='Mozilla/5.0 (Linux; Android 14) Chrome/157.0 Mobile',standalone=true,iosStandalone=false,platform='Linux armv8',touch=5,reducedMotion=false,online=true,hidden=false,activeWork=false,dialog=false,recovery=false,nav='navigate',referrer='',storage=new Map(),storageBlocked=false,play='resolve',now=1800000000000}={}){
 const window=new Target(),document=new Element('document'),html=new Element('html',document),body=new Element('body',document),head=new Element('head',document);document.ownerDocument=document;document.documentElement=html;document.body=body;document.head=head;document.append(html);html.append(head,body);document.parentNode=window;document.referrer=referrer;document.hidden=hidden;document.visibilityState=hidden?'hidden':'visible';document.readyState='complete';document.activeElement=body;document.hasFocus=()=>true;
 if(activeWork)body.classList.add('has-active-work');
 const media={requests:[],playCalls:0,pauseCalls:0,loadCalls:0,play};document.createElement=tag=>tag.toLowerCase()==='video'?new Video(document,media):new Element(tag,document);document.getElementById=id=>document.querySelector('#'+id);
 if(dialog){const element=document.createElement('dialog');element.open=true;body.append(element);}if(recovery){const element=document.createElement('section');element.id='session-recovery';element.hidden=false;body.append(element);}
 const tasks=new Map();let taskId=0,clock=now;const timeout=(fn,delay=0)=>{const id=++taskId;tasks.set(id,{fn,at:clock+Number(delay)});return id;};const clear=id=>tasks.delete(id);
 class ClockDate extends Date{static now(){return clock;}}
 const sessionStorage={getItem(name){if(storageBlocked)throw Error('Storage unavailable');return storage.get(name)??null;},setItem(name,value){if(storageBlocked)throw Error('Storage unavailable');storage.set(name,String(value));},removeItem(name){if(storageBlocked)throw Error('Storage unavailable');storage.delete(name);}};
 const location={origin:'https://local.test',href:'https://local.test/login',pathname:'/login',protocol:'https:'};
 const navigator={userAgent:ua,platform,maxTouchPoints:touch,standalone:iosStandalone,onLine:online,userAgentData:{mobile:/Android|iPhone|iPad|iPod/.test(ua)}};
 const matchMedia=query=>({matches:query.includes('prefers-reduced-motion')?reducedMotion:query.includes('display-mode')?standalone:false,addEventListener(){},removeEventListener(){}});
 const performance={now:()=>clock-now,getEntriesByType:type=>type==='navigation'?[{type:nav}]:[]};
 const fetchCalls=[],fetch=async(...args)=>{fetchCalls.push(args);throw Error('No network is allowed in the intro unit tests');};
 Object.assign(window,{document,navigator,location,sessionStorage,performance,matchMedia,APP_CONFIG:{pwaIntroVideoUrl:'/assets/video/zanotto-hub-intro.mp4?v=1'},requestAnimationFrame:fn=>timeout(()=>fn(clock-now),0),cancelAnimationFrame:clear,setTimeout:timeout,clearTimeout:clear,fetch});
 const errors=[];const context=vm.createContext({window,self:window,document,navigator,location,sessionStorage,performance,matchMedia,Date:ClockDate,Event:FakeEvent,CustomEvent:FakeEvent,URL,AbortController,setTimeout:timeout,clearTimeout:clear,requestAnimationFrame:window.requestAnimationFrame,cancelAnimationFrame:clear,queueMicrotask,fetch,console:{warn:(...args)=>errors.push(args),error:(...args)=>errors.push(args),log(){}}});
 const script=new vm.Script(source,{filename:'pwa-intro.js'});script.runInContext(context);await flush();
 const advance=async ms=>{const end=clock+ms;for(let count=0;count<1000;count++){const next=[...tasks].filter(([,task])=>task.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;clock=next[1].at;tasks.delete(next[0]);next[1].fn();await flush();}clock=end;await flush();};
 const resume=async(initial=true)=>{window.dispatchEvent(new FakeEvent('zanotto:resume',{detail:{initial}}));await flush();await advance(0);};
 return{window,document,body,media,storage,sessionStorage,context,script,errors,fetchCalls,tasks,resume,advance,overlay:()=>document.getElementById('pwa-intro'),video:()=>document.querySelector('video'),event:async(type,target=window,options={})=>{target.dispatchEvent(new FakeEvent(type,options));await flush();await advance(300);}};
}

test('ordinary mobile browsing and desktop installed windows never request the intro video',async()=>{
 for(const options of[{standalone:false},{ua:'Mozilla/5.0 (Windows NT 10.0) Chrome/157.0',platform:'Win32',touch:0}]){const h=await harness(options);await h.resume();assert.equal(h.overlay(),null);assert.equal(h.media.requests.length,0);assert.equal(h.media.playCalls,0);}
});
test('mobile PWA waits for verified initial resume and plays once without sound or fullscreen takeover',async()=>{
 const h=await harness();assert.equal(h.media.requests.length,0);await h.resume(false);assert.equal(h.media.requests.length,0);await h.resume(true);const video=h.video();assert(video);assert.equal(h.media.playCalls,1);assert.equal(video.muted,true);assert.equal(video.defaultMuted,true);assert.equal(video.volume,0);assert.equal(video.playsInline,true);assert.notEqual(video.controls,true);assert.equal(h.body.inert,false);assert.equal(h.fetchCalls.length,0);assert.equal(JSON.parse(h.storage.get(key)).pending,false);await h.event('ended',video);assert.equal(h.overlay(),null);await h.resume();await h.event('zanotto:navigated');assert.equal(h.media.playCalls,1);
});
test('iPhone standalone and iPad desktop user agent are mobile applications',async()=>{
 for(const options of[{standalone:false,iosStandalone:true,ua:'Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1',platform:'iPhone'},{ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',platform:'MacIntel',touch:5}]){const h=await harness(options);await h.resume();assert.equal(h.media.playCalls,1);await h.event('ended',h.video());}
});
test('active work, an open dialog or recovery screen skips the intro without requesting media',async()=>{
 for(const options of[{activeWork:true},{dialog:true},{recovery:true},{hidden:true}]){const h=await harness(options);await h.resume();assert.equal(h.media.requests.length,0);assert.equal(h.overlay(),null);}
});
test('offline and reduced-motion launches stay on the operational screen without media',async()=>{
 for(const options of[{online:false},{reducedMotion:true}]){const h=await harness(options);await h.resume();assert.equal(h.media.requests.length,0);assert.equal(h.overlay(),null);}
});
test('session suspension, work focus, offline and pagehide stop playback and never replay on resume',async()=>{
 for(const type of['zanotto:suspend','zanotto:work-focus','offline','pagehide']){const h=await harness();await h.resume();const video=h.video();await h.event(type);assert.equal(h.overlay(),null,type);assert(video.paused,type);assert.equal(video.src,'',type);await h.resume();assert.equal(h.media.playCalls,1,type);}
});
test('hiding the app stops the video and unlocking does not repeat the intro',async()=>{
 const h=await harness();await h.resume();h.document.hidden=true;h.document.visibilityState='hidden';await h.event('visibilitychange',h.document);assert.equal(h.overlay(),null);h.document.hidden=false;h.document.visibilityState='visible';await h.resume();assert.equal(h.media.playCalls,1);
});
test('Pular and Escape release the interface without changing authorization state',async()=>{
 for(const action of['skip','escape']){const h=await harness();await h.resume();if(action==='skip'){const button=h.document.querySelector('[data-pwa-intro-skip]');assert(button);button.click();await h.advance(300);}else await h.event('keydown',h.document,{key:'Escape',bubbles:true});assert.equal(h.overlay(),null);assert.equal(h.body.inert,false);assert.equal(h.fetchCalls.length,0);}
});
test('playback rejection and media errors remove the intro instead of trapping the interface',async()=>{
 const rejected=await harness({play:'reject'});await rejected.resume();await rejected.advance(300);assert.equal(rejected.overlay(),null);
 const broken=await harness();await broken.resume();await broken.event('error',broken.video());assert.equal(broken.overlay(),null);
});
test('startup and absolute watchdogs release a stalled video',async()=>{
 const pending=await harness({play:'pending'});await pending.resume();assert(pending.overlay());await pending.advance(2000);assert.equal(pending.overlay(),null);
 const endless=await harness();await endless.resume();assert(endless.overlay());await endless.advance(7500);assert.equal(endless.overlay(),null);
});
test('internal login redirects carry one launch intent and its consumed state',async()=>{
 const storage=new Map(),entry=await harness({storage});assert.equal(entry.media.playCalls,0);assert.equal(JSON.parse(storage.get(key)).pending,true);
 const login=await harness({storage,referrer:'https://local.test/'});await login.resume();assert.equal(login.media.playCalls,1);await login.event('ended',login.video());
 const panel=await harness({storage,referrer:'https://local.test/login'});await panel.resume();assert.equal(panel.media.requests.length,0);
});
test('reload and history traversal do not create a new introduction',async()=>{
 for(const nav of['reload','back_forward']){const h=await harness({nav});await h.resume();assert.equal(h.media.requests.length,0);}
});
test('a stale internal redirect intent is ignored while a new external launch can play again',async()=>{
 const now=1800000000000,storage=new Map([[key,JSON.stringify({pending:true,createdAt:now-61000})]]),stale=await harness({storage,referrer:'https://local.test/login',now});await stale.resume();assert.equal(stale.media.requests.length,0);
 storage.set(key,JSON.stringify({pending:false,createdAt:now-1000}));const fresh=await harness({storage,referrer:'https://outside.test/',now});await fresh.resume();assert.equal(fresh.media.playCalls,1);await fresh.event('ended',fresh.video());
});
test('work focus before startup consumes the launch and avoids downloading the clip',async()=>{
 const h=await harness();await h.event('zanotto:work-focus');await h.resume();assert.equal(h.media.requests.length,0);
});
test('duplicate bootstrap never registers a second intro',async()=>{
 const h=await harness();h.script.runInContext(h.context);await h.resume();assert.equal(h.media.playCalls,1);assert.equal(h.document.querySelectorAll('#pwa-intro').length,1);await h.event('ended',h.video());
});
test('bootstrap suspension and pagehide preserve the intent only for the redirect destination',async()=>{
 for(const type of['zanotto:suspend','pagehide']){const storage=new Map(),entry=await harness({storage});await entry.event(type);await entry.resume();assert.equal(entry.media.requests.length,0);assert.equal(JSON.parse(storage.get(key)).pending,true);const destination=await harness({storage,referrer:'https://local.test/'});await destination.resume();assert.equal(destination.media.playCalls,1);assert.equal(JSON.parse(storage.get(key)).pending,false);await destination.event('ended',destination.video());}
});
test('reload consumes an unplayed redirect intent instead of showing it later',async()=>{
 const storage=new Map([[key,JSON.stringify({pending:true,createdAt:1800000000000})]]),reload=await harness({storage,nav:'reload'});await reload.resume();assert.equal(reload.media.requests.length,0);assert.equal(JSON.parse(storage.get(key)).pending,false);const next=await harness({storage,referrer:'https://local.test/login'});await next.resume();assert.equal(next.media.requests.length,0);
});
test('unavailable session storage leaves the application usable without media',async()=>{
 const h=await harness({storageBlocked:true});await h.resume();assert.equal(h.overlay(),null);assert.equal(h.media.requests.length,0);assert.equal(h.body.inert,false);
});
