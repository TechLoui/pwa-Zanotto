// Prepare a private PHP hosting bundle; never upload or modify active config.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createFrontendRelease, releaseToken } from './lib/frontend-release.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(repo, 'frontend');
const outputParent = path.resolve(repo, '../output');
const placeholder = '__API_URL_BACKEND__/api';
const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index];
  if (!['--php', '--api-url', '--domain', '--output', '--format'].includes(key) || !process.argv[index + 1]) {
    throw new Error('Use --php PATH, --api-url HTTPS_URL/api, --domain HOST, --output PATH ou --format folder|zip.');
  }
  args.set(key, process.argv[index + 1]);
}
const destination = path.resolve(repo, args.get('--output') || '../output/SUBIR-NA-PUBLIC_HTML');
const relativeDestination = path.relative(outputParent, destination);
if (!relativeDestination || relativeDestination.startsWith('..') || path.isAbsolute(relativeDestination)) {
  throw new Error('O pacote precisa ficar em uma nova subpasta de ../output, fora do Git.');
}
const archive = `${destination}.zip`;
const format = args.get('--format') || 'folder';
if (!['folder', 'zip'].includes(format)) throw new Error('Use --format folder ou --format zip.');
for (const candidate of format === 'zip' ? [destination, archive] : [destination]) {
  if (await fs.stat(candidate).catch(() => null)) throw new Error('O destino já existe. Escolha outra subpasta de ../output com --output; nenhum arquivo foi substituído.');
}
const domain = args.get('--domain') || 'app.grupozanottohotelaria.com.br';
if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(domain) || !domain.includes('.')) throw new Error('Informe somente o hostname público em --domain.');
const origin = `https://${domain.toLowerCase()}`;
let apiUrl = placeholder;
if (args.has('--api-url')) {
  const url = new URL(args.get('--api-url'));
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !/^\/api\/?$/.test(url.pathname)) {
    throw new Error('API_URL deve ser a URL HTTPS real do backend terminada em /api.');
  }
  apiUrl = url.href.replace(/\/$/, '');
}

// Read only the public Web configuration; the active file itself is not copied.
const php = args.get('--php') || (process.platform === 'win32' ? path.resolve(repo, '../tmp/php-runtime/php.exe') : 'php');
const webRead = spawnSync(php, ['-r', "$c = require $argv[1]; echo json_encode(['firebase' => $c['firebase'], 'sdkVersion' => $c['firebase_sdk_version']]);", path.join(source, 'app/config.php')], {
  encoding: 'utf8', windowsHide: true,
});
if (webRead.status !== 0) throw new Error('Não foi possível ler a configuração Web pública com o PHP indicado.');
let web;
try { web = JSON.parse(webRead.stdout); } catch { throw new Error('Configuração Web pública inválida.'); }
const firebaseFields = {
  FIREBASE_API_KEY: 'apiKey', FIREBASE_AUTH_DOMAIN: 'authDomain', FIREBASE_PROJECT_ID: 'projectId',
  FIREBASE_APP_ID: 'appId', FIREBASE_MESSAGING_SENDER_ID: 'messagingSenderId',
};
if (web.firebase?.projectId !== 'cutroom-9104a' || Object.values(firebaseFields).some(key => typeof web.firebase?.[key] !== 'string' || !web.firebase[key])) {
  throw new Error('A configuração Web deve estar completa e pertencer ao projeto cutroom-9104a.');
}
if (!/^\d+\.\d+\.\d+$/.test(web.sdkVersion)) throw new Error('Versão do SDK Firebase inválida.');

async function collect(directory, extensions) {
  const files = [];
  for (const item of await fs.readdir(path.join(source, directory), { withFileTypes: true })) {
    const relative = `${directory}/${item.name}`;
    if (item.isSymbolicLink()) throw new Error('O pacote não aceita links simbólicos.');
    if (item.isDirectory()) files.push(...await collect(relative, extensions));
    else if (item.isFile() && extensions.has(path.extname(item.name).toLowerCase())) files.push(relative);
  }
  return files;
}
const sourceFiles = [
  'app/includes/helpers.php', ...await collect('app/views', new Set(['.php'])),
  'public/index.php', 'public/manifest.webmanifest', 'public/sw.js',
  ...await collect('public/assets', new Set(['.css', '.js', '.svg', '.png', '.webp', '.jpg', '.jpeg', '.woff', '.woff2', '.mp3', '.mp4'])),
  ...await collect('public/assets/fonts', new Set(['.txt'])),
  ...await collect('public/assets/vendor', new Set(['.txt'])),
];
// Keep ImageGen masters in Git; ship only their verified UI delivery variants.
const sourcePaths = new Set(sourceFiles);
const files = sourceFiles.filter(file => {
  if (!/^public\/assets\/img\/icons-modern\/[^/]+\.png$/.test(file) && file !== 'public/assets/img/logo-horizontal.png') return true;
  if (!sourcePaths.has(file.replace(/\.png$/, '.webp'))) throw new Error(`Falta a versão WebP de entrega para ${file}.`);
  return false;
});
await fs.mkdir(destination, { recursive: true });
for (const file of files) {
  // The archive is extracted directly into public_html: no nested public/ folder.
  const target = path.join(destination, file.replace(/^public\//, ''));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(path.join(source, file), target);
}
const indexSource = await fs.readFile(path.join(source, 'public/index.php'), 'utf8');
const rootIndex = indexSource.replaceAll("__DIR__ . '/../app/", "__DIR__ . '/app/");
if (rootIndex === indexSource || rootIndex.includes("__DIR__ . '/../app/")) throw new Error('Revise os caminhos do index.php para a raiz public_html.');
await fs.writeFile(path.join(destination, 'index.php'), rootIndex);
const helpersSource = await fs.readFile(path.join(source, 'app/includes/helpers.php'), 'utf8');
const rootHelpers = helpersSource.replace("__DIR__ . '/../../public/assets/'", "__DIR__ . '/../../assets/'");
if (rootHelpers === helpersSource) throw new Error('Revise o caminho de assets do pacote public_html.');
await fs.writeFile(path.join(destination, 'app/includes/helpers.php'), rootHelpers);

// Production bundle has no localhost API fallback or Auth Emulator setting.
const sourceConfig = await fs.readFile(path.join(source, 'app/config.php'), 'utf8');
const productionConfig = sourceConfig
  .replace("$env('API_URL', 'http://localhost:3000/api')", `$env('API_URL', '${placeholder}')`)
  .replace("'auth_emulator_url' => $env('FIREBASE_AUTH_EMULATOR_URL', ''),", "'auth_emulator_url' => '',")
  .replace(/^\s*\/\/ Só em desenvolvimento:.*\r?\n/m, '\n');
if (productionConfig === sourceConfig || productionConfig.includes("'auth_emulator_url' => $env(") || productionConfig.includes('http://localhost:3000/api')) {
  throw new Error('A configuração de origem mudou; revise o empacotamento de produção.');
}
await fs.writeFile(path.join(destination, 'app/config.php'), productionConfig);
const phpString = value => "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const publicConfig = {
  APP_NAME: 'Zanotto Hub', API_URL: apiUrl,
  ...Object.fromEntries(Object.entries(firebaseFields).map(([env, key]) => [env, web.firebase[key]])),
  FIREBASE_SDK_VERSION: web.sdkVersion,
};
await fs.writeFile(path.join(destination, 'app/config.local.php'), '<?php\n// Generated for PHP hosting. Public Firebase Web settings only.\nreturn [\n'
  + Object.entries(publicConfig).map(([key, value]) => `    ${phpString(key)} => ${phpString(value)},`).join('\n') + '\n];\n');
await fs.writeFile(path.join(destination, 'app/.htaccess'), 'Require all denied\n');
await fs.writeFile(path.join(destination, '.htaccess'), `Options -Indexes
DirectoryIndex index.php

<IfModule mod_mime.c>
    AddType application/manifest+json .webmanifest
    AddType audio/mpeg .mp3
    AddType video/mp4 .mp4
</IfModule>

RewriteEngine On
# app/ stays private even though this one-folder bundle lives in public_html.
RewriteRule ^app(?:/|$) - [F,L,NC]
RewriteRule ^(?:MANIFEST[.]json|INSTALACAO[.]md)$ - [F,L,NC]
RewriteCond %{REQUEST_FILENAME} -f [OR]
RewriteCond %{REQUEST_FILENAME} -d
RewriteRule ^ - [L]
RewriteRule ^ index.php [QSA,L]

<IfModule mod_headers.c>
    Header always set X-Content-Type-Options "nosniff"
    <FilesMatch "\\.(png|webp|jpe?g|woff2?|css|js|mp3|mp4)$">
        Header set Cache-Control "public, max-age=604800"
    </FilesMatch>
    <FilesMatch "\\.php$">
        Header always set Cache-Control "no-store"
    </FilesMatch>
    <Files "sw.js">
        Header set Service-Worker-Allowed "/"
        Header set Cache-Control "no-cache"
    </Files>
    <Files "app-version.json">
        Header always set Cache-Control "no-store, max-age=0"
    </Files>
    <Files "manifest.webmanifest">
        Header always set Cache-Control "no-cache"
    </Files>
</IfModule>
`);
const hostingGuide = await fs.readFile(path.join(repo, 'docs/FRONTEND-HOSTING.md'), 'utf8');
await fs.writeFile(path.join(destination, 'INSTALACAO.md'), hostingGuide
  .replaceAll('app.grupozanottohotelaria.com.br', domain.toLowerCase()));

async function bundleFiles(directory = '') {
  const result = [];
  for (const item of await fs.readdir(path.join(destination, directory), { withFileTypes: true })) {
    const name = directory ? `${directory}/${item.name}` : item.name;
    if (item.isDirectory()) result.push(...await bundleFiles(name));
    else result.push(name);
  }
  return result.sort();
}
// Publish this descriptor last during upload: only a complete version should be
// advertised to already installed applications. The ID is independent of mtimes.
const releaseFiles = await bundleFiles();
const release = createFrontendRelease(await Promise.all(releaseFiles.map(async name => ({
  path: name, bytes: await fs.readFile(path.join(destination, name)),
}))));
const workerSource = await fs.readFile(path.join(destination, 'sw.js'), 'utf8');
if (!workerSource.includes(releaseToken)) throw new Error('O service worker precisa do identificador de release para atualização automática.');
await fs.writeFile(path.join(destination, 'sw.js'), workerSource.replaceAll(releaseToken, release.version));
await fs.writeFile(path.join(destination, 'app-version.json'), JSON.stringify(release) + '\n');
const packagedFiles = await bundleFiles();
for (const file of packagedFiles) {
  if (/(^|\/)(backend|node_modules|\.git)(\/|$)|(^|\/)\.env|service.?account|adminsdk|ACESSOS-|router\.php/i.test(file)) {
    throw new Error('Arquivo não permitido no pacote do frontend.');
  }
  if (/\.(php|js|json|md|webmanifest|htaccess|css)$/.test(file) || file.endsWith('.htaccess')) {
    const text = await fs.readFile(path.join(destination, file), 'utf8');
    if (/-----BEGIN (?:RSA )?PRIVATE KEY-----|ARTAX_CLIENT_SECRET|FIREBASE_SERVICE_ACCOUNT|CASA_ADMIN_PASSWORD|DEV_SENHA_|demo-camareira|demo-key|127\.0\.0\.1:9099/.test(text)) {
      throw new Error(`Foi encontrada configuração privada ou de demonstração no arquivo ${file}.`);
    }
  }
}
const manifest = {
  frontendOrigin: origin, firebaseProject: 'cutroom-9104a', apiUrlConfigured: apiUrl !== placeholder,
  backendReachabilityVerified: false,
  apiUrl, generatedConfig: 'app/config.local.php', documentRoot: '/', uploadTarget: 'public_html/', frontendVersion: release.version,
  files: await Promise.all(packagedFiles.map(async file => {
    const bytes = await fs.readFile(path.join(destination, file));
    return { path: file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  })),
};
await fs.writeFile(path.join(destination, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n');

if (format === 'folder') {
  console.log(JSON.stringify({ destination, archive: null, files: packagedFiles.length + 1, apiUrlConfigured: manifest.apiUrlConfigured, frontendOrigin: origin, privateFilesExcluded: true }));
} else {
// .NET includes dotfiles such as .htaccess. Refuse to overwrite an existing ZIP.
if (process.platform !== 'win32') throw new Error('Pacote auditado preparado. A etapa ZIP deste script usa PowerShell/.NET no Windows.');
const ps = value => "'" + value.replace(/'/g, "''") + "'";
// The public descriptor is the last archive entry, after every advertised file.
const zipScript = `Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundleRoot=${ps(destination)}
$archiveWriter=[System.IO.Compression.ZipFile]::Open(${ps(archive)}, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  $zipItems=Get-ChildItem -LiteralPath $bundleRoot -Recurse -File -Force | Sort-Object @{Expression={if($_.FullName -eq (Join-Path $bundleRoot 'app-version.json')){1}else{0}}},FullName
  foreach($zipItem in $zipItems){
    $entryName=$zipItem.FullName.Substring($bundleRoot.Length+1).Replace('\\','/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archiveWriter,$zipItem.FullName,$entryName,[System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
} finally { $archiveWriter.Dispose() }
$archiveCheck=[System.IO.Compression.ZipFile]::OpenRead(${ps(archive)})
try {
  if($archiveCheck.Entries[-1].FullName -ne 'app-version.json'){throw 'O descritor de versão precisa ser o último arquivo do ZIP.'}
  ConvertTo-Json -InputObject @($archiveCheck.Entries | ForEach-Object { $_.FullName.Replace('\\','/') }) -Compress
} finally { $archiveCheck.Dispose() }`;
const zipped = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', zipScript], { encoding: 'utf8', windowsHide: true });
if (zipped.status !== 0) throw new Error('O pacote foi preparado, mas a criação/verificação do ZIP falhou.');
const archiveFiles = JSON.parse(zipped.stdout).sort();
const expectedFiles = [...packagedFiles, 'MANIFEST.json'].sort();
if (JSON.stringify(archiveFiles) !== JSON.stringify(expectedFiles)) throw new Error('A lista de arquivos do ZIP não corresponde ao pacote auditado.');
console.log(JSON.stringify({ destination, archive, files: expectedFiles.length, apiUrlConfigured: manifest.apiUrlConfigured, frontendOrigin: origin, privateFilesExcluded: true }));
}
