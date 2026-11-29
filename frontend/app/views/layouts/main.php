<?php
/** @var array $config  @var string $title  @var string $content  @var bool $public  @var array $roles */
$clientConfig = [
    'apiUrl' => $config['api_url'],
    'firebase' => $config['firebase'],
    'sdkVersion' => $config['firebase_sdk_version'],
    'authEmulatorUrl' => $config['auth_emulator_url'] ?: null,
    'page' => ['public' => $public, 'roles' => $roles],
];
$currentPath = rtrim(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/', '/') ?: '/';
$navIcon = static function (string $name): string {
    $paths = [
        'home' => '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
        'rooms' => '<path d="M4 21V4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v17M2 21h20M9 21V6h6v15M12 12h.01"/>',
        'clean' => '<path d="M9 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-4m-6 8 2 2 4-4"/><rect x="9" y="2" width="6" height="4" rx="1"/>',
        'users' => '<circle cx="9" cy="7" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6M17 13a6 6 0 0 1 4 6v2"/>',
        'money' => '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18M7 15h3"/>',
        'connect' => '<path d="m10 13 4-4M8 15l-2 2a3.5 3.5 0 0 0 5 5l4-4a3.5 3.5 0 0 0 0-5M16 9l2-2a3.5 3.5 0 0 0-5-5L9 6a3.5 3.5 0 0 0 0 5" transform="translate(0 -1)"/>',
        'hotel' => '<path d="M3 21V7l9-4 9 4v14M1 21h22M9 21v-5h6v5M7 9h1M16 9h1M7 12h1M16 12h1"/>',
        'brand' => '<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1-2.5H18a3 3 0 0 0 3-3c0-5-4-9-9-9Z"/><path d="M7 10h.01M10 6h.01M15 7h.01M6 14h.01" stroke-width="3"/>',
        'logout' => '<path d="M9 4H4v16h5M14 8l4 4-4 4M8 12h10"/>',
    ];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . ($paths[$name] ?? '') . '</svg>';
};
$navigation = [
    ['/', 'Visão geral', 'home', ''],
    ['/quartos', 'Quartos', 'rooms', 'super_admin,gestor'],
    ['/limpezas', 'Limpezas', 'clean', 'super_admin,gestor'],
    ['/limpezas', 'Meu histórico', 'clean', 'camareira'],
    ['/usuarios', 'Equipe', 'users', 'super_admin,gestor'],
    ['/financeiro', 'Financeiro', 'money', 'super_admin,gestor'],
    ['/integracao', 'Integração Artax', 'connect', 'super_admin,gestor'],
    ['/identidade', 'Identidade visual', 'brand', 'super_admin,gestor'],
    ['/empresas', 'Propriedades', 'hotel', 'super_admin'],
];
?>
<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#b9470b">
    <meta name="color-scheme" content="light">
    <title><?= e($title) ?> · Casa Zanotto</title>
    <link rel="manifest" href="/manifest.webmanifest">
    <link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/assets/img/logo.webp">
    <link rel="stylesheet" href="<?= asset('css/app.css') ?>">
    <script>window.APP_CONFIG = <?= json_encode($clientConfig, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;</script>
</head>
<body class="<?= $public ? 'page-public' : 'page-private is-loading' ?> <?= $currentPath === '/login' ? 'page-login' : '' ?>">
<a class="skip-link" href="#conteudo">Pular para o conteúdo</a>

<?php if (!$public): ?>
<aside class="topbar sidebar" aria-label="Navegação do sistema">
    <a href="/" class="brand" aria-label="Página inicial">
        <img src="/assets/img/logo-horizontal.png" data-brand-logo alt="Casa Zanotto" width="210" height="70">
    </a>
    <div class="sidebar-caption">GESTÃO & HOSPITALIDADE</div>
    <div class="property-context">
        <span class="field-caption">PROPRIEDADE ATIVA</span>
        <div class="property-current"><?= $navIcon('hotel') ?><span class="empresa" data-bind="empresa">Carregando…</span></div>
    </div>
    <span class="nav-caption">ESPAÇO DE TRABALHO</span>
    <nav class="menu" aria-label="Menu principal">
    <?php foreach ($navigation as [$href, $label, $icon, $allowed]): ?>
        <a href="<?= e($href) ?>" <?= $allowed ? 'data-roles="' . e($allowed) . '" hidden' : '' ?> <?= $currentPath === $href ? 'aria-current="page"' : '' ?>><?= $navIcon($icon) ?><span><?= e($label) ?></span></a>
    <?php endforeach; ?>
    </nav>
    <div class="sidebar-bottom">
        <span class="sidebar-mark">Cuidar faz parte da nossa casa.</span>
        <div class="user">
            <span class="user-avatar" aria-hidden="true"><?= $navIcon('users') ?></span>
            <span class="user-details"><strong data-bind="usuario">Sua conta</strong><small data-bind="perfil">Acesso à equipe</small></span>
            <button type="button" class="logout-button" data-action="logout" aria-label="Sair da conta" title="Sair da conta"><?= $navIcon('logout') ?></button>
        </div>
    </div>
</aside>
<div class="workspace">
    <header class="workspace-header">
        <div class="breadcrumb"><span data-brand-name>Casa Zanotto</span><span aria-hidden="true">/</span><strong><?= e($title) ?></strong></div>
        <time class="header-date" data-header-date></time>
    </header>
<?php endif; ?>

<main class="container" id="conteudo" tabindex="-1">
    <?= $content ?>
</main>

<?php if (!$public): ?>
    <footer class="workspace-footer"><span data-brand-name>Casa Zanotto</span><span>Hospitalidade em cada detalhe.</span></footer>
</div>
<?php endif; ?>

<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
<script>
document.querySelectorAll('[data-header-date]').forEach(el => {
    const date = new Date();
    el.dateTime = date.toISOString().slice(0, 10);
    el.textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'long' }).format(date);
});
</script>
<script type="module" src="/assets/js/app.js"></script>
</body>
</html>
