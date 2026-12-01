import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createFrontendRelease,releaseToken} from '../../scripts/lib/frontend-release.mjs';

const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
const php=process.env.PHP_BIN||(process.platform==='win32'?path.resolve(root,'../tmp/php-runtime/php.exe'):'php');
const sourceHelper=await fs.readFile(path.join(root,'frontend/app/includes/helpers.php'),'utf8');
const sourceIndex=await fs.readFile(path.join(root,'frontend/public/index.php'),'utf8');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixtureFiles=[
 {path:'assets/js/app.js',bytes:'export const example = true;'},
 {path:'assets/css/app.css',bytes:'body{color:#c40}'},
 {path:'assets/video/intro.mp4',bytes:'fixture-video'},
 {path:'app/views/layouts/main.php',bytes:'<main>Example</main>'},
 {path:'sw.js',bytes:`const RELEASE='${releaseToken}';`},
];

test('release identity is deterministic and detects PHP and asset changes independently of timestamps',()=>{
 const first=createFrontendRelease(fixtureFiles),reordered=createFrontendRelease([...fixtureFiles].reverse());
 assert.deepEqual(first,reordered);assert.match(first.version,/^[a-f0-9]{64}$/);
 for(const target of ['app/views/layouts/main.php','assets/js/app.js']){
  const changed=createFrontendRelease(fixtureFiles.map(file=>file.path===target?{...file,bytes:file.bytes+' changed'}:file));
  assert.notEqual(changed.version,first.version);
 }
 assert.deepEqual(first.assets.map(asset=>asset.url),[
  '/assets/css/app.css?v='+hash(fixtureFiles[1].bytes).slice(0,12),
  '/assets/js/app.js?v='+hash(fixtureFiles[0].bytes).slice(0,12),
 ]);
});

test('the descriptor and installation guide do not feed their own identities back into a built release',()=>{
 const release=createFrontendRelease(fixtureFiles);
 const built=fixtureFiles.map(file=>file.path==='sw.js'?{...file,bytes:file.bytes.replace(releaseToken,release.version)}:file);
 built.push({path:'app-version.json',bytes:JSON.stringify(release)},{path:'INSTALACAO.md',bytes:'Generated instructions'},{path:'MANIFEST.json',bytes:'Generated hashes'});
 assert.deepEqual(createFrontendRelease(built),release);
 assert.equal(release.assets.some(asset=>asset.url.includes('.mp4')),false);
});

test('unsafe paths, duplicate entries and excessive update payloads are rejected before publishing',()=>{
 assert.throws(()=>createFrontendRelease([{path:'assets/../secret.js',bytes:''}]),/inválido/);
 assert.throws(()=>createFrontendRelease([fixtureFiles[0],fixtureFiles[0]]),/inválido/);
 assert.throws(()=>createFrontendRelease([{path:'assets/js/large.js',bytes:Buffer.alloc(10*1024*1024+1)}]),/limite seguro/);
 assert.throws(()=>createFrontendRelease(Array.from({length:401},(_,i)=>({path:`assets/js/fixture-${i}.js`,bytes:''}))),/limite seguro/);
});

async function fixture(t){
 const temporaryRoot=await fs.realpath(os.tmpdir());
 const directory=await fs.mkdtemp(path.join(temporaryRoot,'zanotto-release-'));
 t.after(async()=>{assert.equal(path.dirname(await fs.realpath(directory)),temporaryRoot);assert(path.basename(directory).startsWith('zanotto-release-'));await fs.rm(directory,{recursive:true});});
 const publicRoot=path.join(directory,'public'),appRoot=path.join(directory,'app');
 await fs.mkdir(path.join(publicRoot,'assets/js'),{recursive:true});await fs.mkdir(path.join(appRoot,'includes'),{recursive:true});await fs.mkdir(path.join(appRoot,'views/layouts'),{recursive:true});
 await fs.writeFile(path.join(appRoot,'includes/helpers.php'),sourceHelper);await fs.writeFile(path.join(publicRoot,'index.php'),sourceIndex);
 await fs.writeFile(path.join(publicRoot,'assets/js/app.js'),'export const fixture=true;');await fs.writeFile(path.join(appRoot,'views/layouts/main.php'),'<main>Fixture</main>');
 await fs.writeFile(path.join(appRoot,'config.php'),"<?php throw new RuntimeException('PRIVATE_CONFIG_MUST_NOT_BE_READ');");
 const execute=script=>{const child=spawnSync(php,['-r',script,publicRoot],{encoding:'utf8',windowsHide:true});assert.equal(child.status,0,child.stderr||child.stdout);return child.stdout;};
 const release=()=>JSON.parse(execute("define('ZANOTTO_PUBLIC_ROOT',$argv[1]);require $argv[1].'/../app/includes/helpers.php';echo json_encode(frontendRelease());"));
 const asset=()=>execute("require $argv[1].'/../app/includes/helpers.php';echo asset('js/app.js');");
 return{directory,publicRoot,appRoot,execute,release,asset};
}

test('PHP asset URLs use content hashes and remain correct when extraction preserves or changes mtimes',async t=>{
 const h=await fixture(t),file=path.join(h.publicRoot,'assets/js/app.js');
 const initial=h.asset(),original=(await fs.stat(file)).mtime;
 await fs.utimes(file,new Date(100000),new Date(100000));assert.equal(h.asset(),initial);
 await fs.writeFile(file,'export const fixture=false;');await fs.utimes(file,original,original);
 assert.notEqual(h.asset(),initial);assert.equal(h.asset(),'/assets/js/app.js?v='+hash('export const fixture=false;').slice(0,12));
});

test('the source release endpoint detects templates but never loads private config or exposes file contents',async t=>{
 const h=await fixture(t),first=h.release();
 assert.equal(first.assets.length,1);assert.deepEqual(Object.keys(first).sort(),['assets','schema','version']);
 const response=h.execute("$_SERVER['REQUEST_URI']='/app-version.json';require $argv[1].'/index.php';");
 assert.deepEqual(JSON.parse(response),first);assert(!response.includes('PRIVATE_CONFIG_MUST_NOT_BE_READ'));assert(!response.includes('export const'));
 await fs.writeFile(path.join(h.appRoot,'config.local.php'),"<?php return ['PASSWORD'=>'FIXTURE_PRIVATE_NEVER_SENT'];");assert.equal(h.release().version,first.version);
 await fs.writeFile(path.join(h.appRoot,'views/layouts/main.php'),'<main>New template</main>');assert.notEqual(h.release().version,first.version);
});

test('a generated descriptor serves only the documented public shape and rejects unsafe asset origins',async t=>{
 const h=await fixture(t),generated=createFrontendRelease(fixtureFiles);
 await fs.writeFile(path.join(h.publicRoot,'app-version.json'),JSON.stringify({...generated,secret:'SHOULD_NEVER_BE_EMITTED'}));
 assert.deepEqual(h.release(),generated);
 await fs.writeFile(path.join(h.publicRoot,'app-version.json'),JSON.stringify({...generated,assets:[{url:'https://other.invalid/asset.js',sha256:'a'.repeat(64)}]}));
 const safe=h.release();assert.notEqual(safe.version,generated.version);assert(safe.assets.every(asset=>asset.url.startsWith('/assets/')));
});
