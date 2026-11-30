<?php

function e(?string $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function asset(string $path): string
{
    $file = __DIR__ . '/../../public/assets/' . ltrim($path, '/');
    $v = file_exists($file) ? filemtime($file) : time();
    return '/assets/' . ltrim($path, '/') . '?v=' . $v;
}

/** Família exclusiva gerada com ImageGen; WebP de entrega com a transparência da fonte PNG. */
function icon(string $name, string $class = ''): string
{
    $allowed = ['overview', 'rooms', 'housekeeping', 'team', 'finance', 'properties', 'brand', 'more', 'integration', 'clean', 'progress', 'pending', 'services', 'whatsapp', 'settings', 'logout', 'demands', 'areas', 'room-service', 'message-templates', 'send-test', 'notifications', 'history', 'reports', 'schedule', 'arrumacao', 'payment-received', 'camera-proof', 'restaurant', 'reception', 'deck', 'outdoor-furniture'];
    if (!in_array($name, $allowed, true)) return '';
    $filename = $name === 'finance' ? 'finance-dollar' : $name;
    return '<img class="ui-icon icon-' . e($name) . ' ' . e($class) . '" src="' . e(asset('img/icons-modern/' . $filename . '.webp')) . '" width="28" height="28" alt="" aria-hidden="true" loading="lazy" decoding="async">';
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
