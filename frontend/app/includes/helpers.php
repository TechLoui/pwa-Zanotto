<?php

function e(?string $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function asset(string $path): string
{
    $file = __DIR__ . '/../../public/assets/' . ltrim($path, '/');
    $v = substr(frontendFileDigest($file), 0, 12);
    return '/assets/' . ltrim($path, '/') . '?v=' . $v;
}

/** Content identities survive ZIP extraction and repeated deployment of identical files. */
function frontendFileDigest(string $file): string
{
    static $digests = [];
    $key = realpath($file) ?: $file;
    return $digests[$key] ??= is_file($file) ? hash_file('sha256', $file) : hash('sha256', 'missing:' . $file);
}

/** Public release data only: no account, environment variable or session is read. */
function frontendRelease(): array
{
    static $release;
    if (isset($release)) return $release;
    $publicRoot = defined('ZANOTTO_PUBLIC_ROOT') ? ZANOTTO_PUBLIC_ROOT : dirname(__DIR__, 2) . '/public';
    $generated = $publicRoot . '/app-version.json';
    if (is_file($generated) && filesize($generated) <= 131072) {
        $data = json_decode(file_get_contents($generated), true);
        if (is_array($data) && ($data['schema'] ?? null) === 1
            && is_string($data['version'] ?? null) && preg_match('/^[a-f0-9]{64}$/D', $data['version'])
            && is_array($data['assets'] ?? null) && count($data['assets']) <= 400) {
            $assets = [];
            foreach ($data['assets'] as $entry) {
                if (!is_array($entry) || !is_string($entry['url'] ?? null) || !is_string($entry['sha256'] ?? null)
                    || !preg_match('/^[a-f0-9]{64}$/D', $entry['sha256'])
                    || !preg_match('#^/assets/[A-Za-z0-9_./-]+\?v=' . substr($entry['sha256'], 0, 12) . '$#D', $entry['url'])
                    || preg_match('#/(?:\.|\.\.)/#', $entry['url'])) { $assets = null; break; }
                $assets[] = ['url' => $entry['url'], 'sha256' => $entry['sha256']];
            }
            if (is_array($assets)) return $release = ['schema' => 1, 'version' => $data['version'], 'assets' => $assets];
        }
    }

    // Local development has no generated manifest. Hash code and delivered assets,
    // excluding private configuration, videos and the editable ImageGen masters.
    $records = [];
    $assets = [];
    $assetBytes = 0;
    $assetRoot = $publicRoot . '/assets';
    if (is_dir($assetRoot)) {
        $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($assetRoot, FilesystemIterator::SKIP_DOTS));
        foreach ($iterator as $item) {
            if (!$item->isFile() || $item->isLink()) continue;
            $file = $item->getPathname();
            $relative = str_replace('\\', '/', substr($file, strlen($publicRoot) + 1));
            $extension = strtolower(pathinfo($relative, PATHINFO_EXTENSION));
            if (!in_array($extension, ['js', 'css', 'svg', 'png', 'webp', 'jpg', 'jpeg', 'woff', 'woff2', 'mp3'], true)) continue;
            if ((preg_match('#^assets/img/icons-modern/[^/]+\.png$#', $relative) || $relative === 'assets/img/logo-horizontal.png')
                && is_file(substr($file, 0, -4) . '.webp')) continue;
            $assetBytes += $item->getSize();
            if (count($assets) >= 400 || $assetBytes > 10485760) throw new RuntimeException('Release de desenvolvimento acima do limite seguro.');
            $digest = frontendFileDigest($file);
            $records[$relative] = $digest;
            $assets[] = ['url' => '/' . $relative . '?v=' . substr($digest, 0, 12), 'sha256' => $digest];
        }
    }
    foreach (['index.php', 'sw.js', 'manifest.webmanifest', '.htaccess'] as $name) {
        if (is_file($publicRoot . '/' . $name)) $records[$name] = frontendFileDigest($publicRoot . '/' . $name);
    }
    $views = dirname(__DIR__) . '/views';
    if (is_dir($views)) {
        $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($views, FilesystemIterator::SKIP_DOTS));
        foreach ($iterator as $item) {
            if ($item->isFile() && !$item->isLink() && strtolower($item->getExtension()) === 'php') {
                $relative = 'app/views/' . str_replace('\\', '/', substr($item->getPathname(), strlen($views) + 1));
                $records[$relative] = frontendFileDigest($item->getPathname());
            }
        }
    }
    $records['app/includes/helpers.php'] = frontendFileDigest(__FILE__);
    ksort($records, SORT_STRING);
    usort($assets, static fn ($a, $b) => strcmp($a['url'], $b['url']));
    return $release = ['schema' => 1, 'version' => hash('sha256', json_encode($records, JSON_UNESCAPED_SLASHES)), 'assets' => $assets];
}

/** Família exclusiva gerada com ImageGen; WebP de entrega com a transparência da fonte PNG. */
function icon(string $name, string $class = ''): string
{
    $allowed = ['overview', 'rooms', 'housekeeping', 'team', 'finance', 'properties', 'brand', 'more', 'integration', 'clean', 'progress', 'pending', 'services', 'whatsapp', 'settings', 'logout', 'demands', 'areas', 'room-service', 'message-templates', 'send-test', 'notifications', 'history', 'reports', 'schedule', 'arrumacao', 'payment-received', 'camera-proof', 'restaurant', 'reception', 'deck', 'outdoor-furniture'];
    if (!in_array($name, $allowed, true)) return '';
    $filename = $name === 'finance' ? 'finance-dollar' : $name;
    return '<img class="ui-icon icon-' . e($name) . ' ' . e($class) . '" src="' . e(asset('img/icons-modern/' . $filename . '.webp')) . '" width="28" height="28" alt="" aria-hidden="true" loading="lazy" decoding="async">';
}

/** Initial controllers wait for the shared auth/API modules; route transitions
 * retain their data-page-module marker and continue using the page runtime. */
function deferStartupModules(string $html): string
{
    return preg_replace('#<script\s+type="module"([^>]*)>#i', '<script type="application/zanotto-module" data-startup-module$1>', $html);
}

/** Keep page controllers mountable while the verified application shell stays alive. */
function mountablePageModules(string $html): string
{
    $route = $_SERVER['REQUEST_URI'] ?? '/';
    return preg_replace_callback('#<script\s+type="module"\s*>([\s\S]*?)</script>#i', static function ($match) use ($route) {
        $imports = [];
        $names = [];
        $body = preg_replace_callback('/^[\t ]*import\s*\{([^}]+)\}\s*from\s*([\'"][^\'"]+[\'"])\s*;[\t ]*\r?\n?/m', static function ($item) use (&$imports, &$names) {
            $imports[] = $item[0];
            foreach (explode(',', $item[1]) as $entry) {
                $parts = preg_split('/\s+as\s+/', trim($entry));
                $name = trim(end($parts));
                if (preg_match('/^[A-Za-z_$][\w$]*$/', $name)) $names[$name] = true;
            }
            return '';
        }, $match[1]);
        if (!$names) return $match[0];
        $body = preg_replace('/\bimport\s*\(/', 'scope.importModule(', $body);
        $getters = implode(',', array_map(static fn ($name) => 'get ' . $name . '(){return ' . $name . ';}', array_keys($names)));
        $bindings = implode("\n", array_map(static fn ($name) => 'const ' . $name . '=scope.bind(' . json_encode($name) . ',_pageImports.' . $name . ');', array_keys($names)));
        $runtime = json_encode(asset('js/page-router.js'), JSON_UNESCAPED_SLASHES);
        $routeJson = json_encode($route, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES);
        return '<script type="module" data-page-module>' . "\n" . implode("\n", $imports)
            . "\nimport {registerPageModule} from " . $runtime . ";\nconst _pageImports={" . $getters . "};\n"
            . 'registerPageModule(' . $routeJson . ',async(scope)=>{' . "\n"
            . 'const {document,window}=scope;' . "\n"
            . 'const setTimeout=scope.setTimeout.bind(scope),clearTimeout=scope.clearTimeout.bind(scope),setInterval=scope.setInterval.bind(scope),clearInterval=scope.clearInterval.bind(scope),requestAnimationFrame=scope.requestAnimationFrame.bind(scope),cancelAnimationFrame=scope.cancelAnimationFrame.bind(scope);' . "\n"
            . $bindings . "\n" . $body . "\n},'__PAGE_SCOPE_ID__');\n</script>";
    }, $html);
}

/** Renderiza a página no layout; $meta define título, acesso público e perfis. */
function render(string $page, array $meta = [], array $data = []): void
{
    global $config;
    $pageFile = __DIR__ . '/../views/pages/' . $page . '.php';
    if (!file_exists($pageFile)) {
        http_response_code(404);
        $pageFile = __DIR__ . '/../views/pages/404.php';
    }

    extract($data, EXTR_SKIP);
    ob_start();
    require $pageFile;
    $content = ob_get_clean();

    $title  = $meta['title'] ?? $config['app_name'];
    $public = $meta['public'] ?? false;
    $roles  = $meta['roles'] ?? [];
    if (!$public) $content = mountablePageModules($content);
    require __DIR__ . '/../views/layouts/main.php';
}
