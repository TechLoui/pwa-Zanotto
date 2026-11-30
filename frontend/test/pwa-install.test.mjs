// Native installation is always mocked. These tests never open a browser, install software, or access an account.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../public/assets/js/pwa-install.js', import.meta.url), 'utf8');
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes,no) => { resolve=yes;reject=no; }); return {promise,resolve,reject}; };
class FakeEvent {
  constructor(type, options = {}) { this.type=type;this.bubbles=!!options.bubbles;this.defaultPrevented=false;this.detail=options.detail; }
  preventDefault() { this.defaultPrevented=true; }
  stopPropagation() { this.stopped=true; }
  stopImmediatePropagation() { this.immediate=true;this.stopped=true; }
}
class Target {
  constructor(){ this.listeners=new Map(); }
  addEventListener(type,fn,options){const list=this.listeners.get(type)||[];if(!list.some(item=>item.fn===fn))list.push({fn,once:!!options?.once});this.listeners.set(type,list);}
  removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)||[]).filter(item=>item.fn!==fn));}
  dispatchEvent(event){if(!event.target)event.target=this;event.currentTarget=this;for(const item of [...(this.listeners.get(event.type)||[])]){if(item.once)this.removeEventListener(event.type,item.fn);item.fn.call(this,event);if(event.immediate)break;}if(event.bubbles&&!event.stopped)this.parentNode?.dispatchEvent(event);return !event.defaultPrevented;}
}
class Element extends Target {
  constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.children=[];this.attributes=new Map();this.dataset={};this.hidden=false;this.disabled=false;this.open=false;this.value='';this._text='';this._html='';this.className='';this.classList={add:()=>{},remove:()=>{},toggle:()=>{}};this.style={setProperty:()=>{},removeProperty:()=>{}};}
  set textContent(value){this._text=String(value??'');this.children=[];}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join(' ');}
  set innerHTML(value){this._html=String(value);this._text=this._html.replace(/<[^>]*>/g,' ');this.children=[];}
  get innerHTML(){return this._html;}
  append(...nodes){for(let node of nodes){if(typeof node==='string'){const text=new Element('text');text.textContent=node;node=text;}node.parentNode=this;this.children.push(node);}}
  appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes);}
  setAttribute(name,value){this.attributes.set(name,String(value));if(name==='id')this.id=String(value);if(name==='hidden')this.hidden=true;if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(value);}
  getAttribute(name){return this.attributes.get(name)??null;}
  hasAttribute(name){return this.attributes.has(name);}
  removeAttribute(name){this.attributes.delete(name);if(name==='hidden')this.hidden=false;}
  matches(selector){return selector.split(',').some(part=>{const value=part.trim();if(value[0]==='#')return this.id===value.slice(1);const qualified=value.match(/^([a-z]+)(\[.+\])$/i);if(qualified)return this.tagName.toLowerCase()===qualified[1].toLowerCase()&&this.matches(qualified[2]);if(value[0]==='['){const found=value.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);return !!found&&this.hasAttribute(found[1])&&(found[2]===undefined||this.getAttribute(found[1])===found[2]);}return this.tagName.toLowerCase()===value.toLowerCase();});}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){return this.matches(selector)?this:this.parentNode?.closest?.(selector)||null;}
  showModal(){this.open=true;}
  close(){if(!this.open)return;this.open=false;this.dispatchEvent(new FakeEvent('close'));}
  focus(){this.focused=true;}
  select(){this.selected=true;}
  click(){if(!this.disabled)this.dispatchEvent(new FakeEvent('click',{bubbles:true}));}
  getClientRects(){return this.hidden?[]:[{width:100,height:40}];}
  get isConnected(){return true;}
}
async function harness({ua='Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile',standalone=false,iosStandalone=false,install,workerFailure=false,secure=true,clipboardFailure=false}={}){
  const window=new Target(),document=new Element('document'),body=new Element('body'),html=new Element('html'),documentHead=new Element('head');document.body=body;document.head=documentHead;document.documentElement=html;document.readyState='complete';document.hidden=false;document.visibilityState='visible';document.append(html);html.append(documentHead,body);document.parentNode=window;
  document.createElement=tag=>new Element(tag);document.getElementById=id=>document.querySelector('#'+id);document.createTextNode=text=>{const node=new Element('text');node.textContent=text;return node;};
  const buttons=Array.from({length:3},()=>{const button=new Element('button');button.setAttribute('data-pwa-install','');button.textContent='Instalar aplicativo';body.append(button);return button;});
  const dialog=new Element('dialog');dialog.id='pwa-install-dialog';body.append(dialog);
  const title=new Element('h2');title.id='pwa-install-title';dialog.append(title);
  const manual=new Element('div');manual.setAttribute('data-pwa-manual','');dialog.append(manual);
  const readiness=new Element('p');readiness.setAttribute('data-pwa-readiness','');dialog.append(readiness);
  const status=new Element('p');status.setAttribute('data-pwa-install-status','');dialog.append(status);
  const nativeButton=new Element('button');nativeButton.setAttribute('data-pwa-native-install','');dialog.append(nativeButton);
  const closeButton=new Element('button');closeButton.setAttribute('data-pwa-close','');dialog.append(closeButton);
  const diagnostics=new Element('button');diagnostics.setAttribute('data-pwa-diagnostics','');dialog.append(diagnostics);
  const report=new Element('textarea');report.setAttribute('data-pwa-report','');report.hidden=true;dialog.append(report);
  const manifest=new Element('link');manifest.setAttribute('rel','manifest');manifest.setAttribute('href','/manifest.webmanifest');manifest.href='https://local.test/manifest.webmanifest';documentHead.append(manifest);
  const media=new Target();media.matches=standalone;
  const workerCalls=[],warnings=[],logs=[],nativeCalls=[],clipboard=[];
  const worker={scope:'https://local.test/',active:{state:'activated',scriptURL:'https://local.test/sw.js'}};
  const navigator={userAgent:ua,platform:/iPhone|iPad/.test(ua)?'iPhone':'Win32',maxTouchPoints:/iPhone|iPad|Android/.test(ua)?5:0,standalone:iosStandalone,onLine:true,clipboard:{writeText:async text=>{if(clipboardFailure)throw new Error('Clipboard unavailable');clipboard.push(text);}},serviceWorker:{controller:{scriptURL:'https://local.test/sw.js'},getRegistration:async()=>worker,ready:Promise.resolve(worker),register(...args){workerCalls.push(args);return workerFailure?Promise.reject(new Error('Worker unavailable')):Promise.resolve(worker);}}};
  if(install)navigator.install=function(...args){nativeCalls.push(args);return install(...args);};
  const location={href:'https://local.test/login',origin:'https://local.test',protocol:'https:',hostname:'local.test',pathname:'/login'};
  const matchMedia=()=>media;Object.assign(window,{document,navigator,location,matchMedia,isSecureContext:secure});
  const context=vm.createContext({window,self:window,document,navigator,location,matchMedia,isSecureContext:secure,Event:FakeEvent,CustomEvent:FakeEvent,URL,DOMException,console:{warn:(...args)=>warnings.push(args),error:(...args)=>logs.push(args),log:()=>{}},setTimeout,clearTimeout,queueMicrotask});
  function before({outcome='dismissed',choice,promptFailure}={}){const event=new FakeEvent('beforeinstallprompt');event.calls=0;event.prompt=()=>{event.calls++;return promptFailure?Promise.reject(promptFailure):Promise.resolve();};event.userChoice=choice||Promise.resolve({outcome});window.dispatchEvent(event);return event;}
  const script=new vm.Script(source,{filename:'pwa-install.js'});script.runInContext(context);await flush();
  return{window,document,buttons,dialog,manual,readiness,status,nativeButton,closeButton,diagnostics,report,clipboard,media,navigator,workerCalls,warnings,logs,nativeCalls,before,context,script,click(button=buttons[0]){button.click();},appinstalled(){window.dispatchEvent(new FakeEvent('appinstalled'));}};
}

test('boot is independent of Firebase and never triggers installation automatically',async()=>{
 const h=await harness({install:async()=>{}});assert.equal(h.nativeCalls.length,0);assert.equal(h.workerCalls.length,1);assert(h.buttons.some(button=>!button.hidden));
 const event=h.before();assert.equal(event.calls,0);assert.equal(event.defaultPrevented,true);
});
test('beforeinstallprompt is consumed only after a click; appinstalled hides every entry point',async()=>{
 const h=await harness(),event=h.before({outcome:'accepted'});assert.equal(event.calls,0);h.click();assert.equal(event.calls,1);await flush();h.appinstalled();await flush();assert(h.buttons.every(button=>button.hidden));assert.equal(h.dialog.open,false);h.click();assert.equal(event.calls,1);
});
test('dismissed prompt is not reused, while a new browser event can rearm installation',async()=>{
 const h=await harness(),first=h.before();h.click();await flush();assert.equal(first.calls,1);h.click();await flush();assert.equal(first.calls,1);h.closeButton.click();
 const next=h.before({outcome:'accepted'});h.click();await flush();assert.equal(next.calls,1);
});
test('two rapid clicks share one native prompt while userChoice is pending',async()=>{
 const choice=deferred(),h=await harness(),event=h.before({choice:choice.promise});h.click();h.click();assert.equal(event.calls,1);choice.resolve({outcome:'dismissed'});await flush();assert.equal(event.calls,1);
});
test('a failed browser prompt leaves a manual path and can accept a later fresh prompt',async()=>{
 const h=await harness(),event=h.before({promptFailure:new Error('Prompt unavailable')});h.click();await flush();assert.equal(event.calls,1);assert(h.buttons.some(button=>!button.hidden));h.click();await flush();assert.equal(event.calls,1);h.closeButton.click();const next=h.before({outcome:'accepted'});h.click();await flush();assert.equal(next.calls,1);
});
test('modern navigator.install is called synchronously on click without arguments',async()=>{
 const h=await harness({install:async()=>{}});assert.equal(h.nativeCalls.length,0);h.click();assert.equal(h.nativeCalls.length,1);assert.deepEqual(h.nativeCalls[0],[]);await flush();assert(h.buttons.every(button=>button.hidden));
});
test('modern cancellation does not claim success and leaves installation available',async()=>{
 let attempts=0;const h=await harness({install:async()=>{attempts++;if(attempts===1)throw Object.assign(new Error('Dismissed'),{name:'AbortError'});}});h.click();await flush();assert.equal(attempts,1);assert(h.buttons.some(button=>!button.hidden));h.click();await flush();assert.equal(attempts,2);assert(h.buttons.every(button=>button.hidden));
});
test('standalone display and iOS standalone suppress installation controls',async()=>{
 for(const options of[{standalone:true},{iosStandalone:true,ua:'Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1'}]){const h=await harness({...options,install:async()=>{}});assert(h.buttons.every(button=>button.hidden));assert.equal(h.nativeCalls.length,0);}
});
test('unsupported native installation opens platform-specific guidance without pretending to install',async()=>{
 for(const [ua,pattern]of[['Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile',/Chrome|Android|tela inicial/i],['Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1',/Compartilhar|Safari|tela inicial/i],['Mozilla/5.0 (Windows NT 10.0) Chrome/131.0',/Chrome|Edge|navegador/i]]){const h=await harness({ua});h.click();await flush();assert.equal(h.dialog.open,true);assert.match(h.manual.textContent,pattern);assert.equal(h.nativeCalls.length,0);h.closeButton.click();assert.equal(h.dialog.open,false);}
});
test('service-worker registration failure does not prevent the installation controls or guide',async()=>{
 const h=await harness({workerFailure:true});assert.equal(h.workerCalls.length,1);h.click();await flush();assert.equal(h.dialog.open,true);assert(h.buttons.some(button=>!button.hidden));
});
test('a late userChoice result cannot resurrect controls after appinstalled',async()=>{
 const choice=deferred(),h=await harness(),event=h.before({choice:choice.promise});h.click();assert.equal(event.calls,1);h.appinstalled();choice.resolve({outcome:'dismissed'});await flush();assert(h.buttons.every(button=>button.hidden));assert.equal(h.dialog.open,false);
});

test('duplicate bootstrap does not register another worker or click handler',async()=>{
 const h=await harness();h.script.runInContext(h.context);await flush();assert.equal(h.workerCalls.length,1);const event=h.before();h.click();await flush();assert.equal(event.calls,1);
});

test('a modern native failure keeps a retry and explains the manual installation path',async()=>{
 const h=await harness({install:async()=>{throw Object.assign(new Error('Invalid manifest'),{name:'DataError'});}});h.click();await flush();assert.equal(h.dialog.open,true);assert.match(h.status.textContent,/não foi concluída/i);assert(h.buttons.some(button=>!button.hidden));assert.equal(h.nativeButton.hidden,false);h.nativeButton.click();await flush();assert.equal(h.nativeCalls.length,2);
});

test('an insecure origin offers the HTTPS address and does not invoke native installation or a worker',async()=>{
 const h=await harness({secure:false,install:async()=>{}});h.click();await flush();assert.equal(h.dialog.open,true);assert.match(h.manual.textContent,/https:\/\/app\.grupozanottohotelaria\.com\.br/);assert.equal(h.nativeCalls.length,0);assert.equal(h.workerCalls.length,0);assert.equal(h.nativeButton.hidden,true);
});

test('a confirmed beforeinstallprompt takes precedence over a generic modern API',async()=>{
 const h=await harness({install:async()=>{throw new Error('Unsupported platform');}}),event=h.before({outcome:'accepted'});h.click();assert.equal(event.calls,1);assert.equal(h.nativeCalls.length,0);await flush();assert(h.buttons.every(button=>button.hidden));
});

test('a late browser offer updates an open guide without prompting outside the next click',async()=>{
 const h=await harness();h.click();await flush();assert.equal(h.dialog.open,true);assert.equal(h.nativeButton.hidden,true);const waiting=h.readiness.textContent;
 const event=h.before();await flush();assert.equal(event.calls,0);assert.equal(h.nativeButton.hidden,false);assert(h.readiness.textContent);assert.notEqual(h.readiness.textContent,waiting);h.nativeButton.click();assert.equal(event.calls,1);await flush();assert.equal(h.dialog.open,true);
});

test('installation diagnostics copy browser readiness without account or session data',async()=>{
 const h=await harness();h.window.APP_CONFIG={apiUrl:'https://private.invalid/api',profile:{email:'qa-sensitive@example.test'},token:'TOKEN_IGNORED'};h.diagnostics.click();await flush();assert.equal(h.clipboard.length,1);const value=h.clipboard[0],report=JSON.parse(value);assert(report&&typeof report==='object');assert.match(value,/Chrome\/131/);assert.match(value,/local\.test/);assert(!value.includes('qa-sensitive@example.test'));assert(!value.includes('TOKEN_IGNORED'));assert(!value.includes('private.invalid'));assert.equal(h.report.value,value);assert.equal(h.nativeCalls.length,0);
});

test('denied clipboard access keeps a readable report for manual copying',async()=>{
 const h=await harness({clipboardFailure:true});h.diagnostics.click();await flush();assert.equal(h.clipboard.length,0);assert.equal(h.report.hidden,false);assert.doesNotThrow(()=>JSON.parse(h.report.value));assert.equal(h.nativeCalls.length,0);
});

test('diagnostics distinguish a missing browser offer from an available and then consumed prompt',async()=>{
 const h=await harness();h.diagnostics.click();await flush();let report=JSON.parse(h.clipboard.at(-1));assert.equal(report.installEventReceived,false);assert.equal(report.promptAvailable,false);
 const event=h.before();h.diagnostics.click();await flush();report=JSON.parse(h.clipboard.at(-1));assert.equal(report.installEventReceived,true);assert.equal(report.promptAvailable,true);assert.equal(event.calls,0);
 h.click();await flush();h.diagnostics.click();await flush();report=JSON.parse(h.clipboard.at(-1));assert.equal(report.installEventReceived,true);assert.equal(report.promptAvailable,false);assert.equal(event.calls,1);
});

test('diagnostics redact private route details and keep only the worker error name',async()=>{
 const h=await harness({workerFailure:true});h.window.location.pathname='/demandas/private-record-id';h.window.location.href='https://local.test/demandas/private-record-id?token=TOKEN_SECRET#private';h.diagnostics.click();await flush();const report=JSON.parse(h.clipboard[0]);assert.equal(report.page,'https://local.test/painel');assert.equal(report.serviceWorker.registrationError,'Error');assert(!h.clipboard[0].includes('private-record-id'));assert(!h.clipboard[0].includes('TOKEN_SECRET'));assert(!h.clipboard[0].includes('Worker unavailable'));
});
