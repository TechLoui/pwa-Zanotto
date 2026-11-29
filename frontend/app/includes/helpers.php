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
    return '<img class="ui-icon icon-' . e($name) . ' ' . e($class) . '" src="' . e(asset('img/icons-modern/' . $name . '.webp')) . '" width="28" height="28" alt="" aria-hidden="true" loading="lazy" decoding="async">';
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
    require __DIR__ . '/../views/layouts/main.php';
}
