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

/**
 * Renderiza uma página dentro do layout.
 * $meta: ['title' => ..., 'public' => bool (true = não exige login), 'roles' => [...]]
 */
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
