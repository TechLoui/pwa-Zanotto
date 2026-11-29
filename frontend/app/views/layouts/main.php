<?php
/** @var array $config  @var string $title  @var string $content  @var bool $public  @var array $roles */
$clientConfig = [
    'apiUrl'     => $config['api_url'],
    'firebase'   => $config['firebase'],
    'sdkVersion' => $config['firebase_sdk_version'],
    'authEmulatorUrl' => $config['auth_emulator_url'] ?: null,
    'page'       => ['public' => $public, 'roles' => $roles],
];
?>
<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#1f6f78">
    <title><?= e($title) ?> · <?= e($config['app_name']) ?></title>
    <link rel="manifest" href="/manifest.webmanifest">
    <link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/assets/img/icon.svg">
    <link rel="stylesheet" href="<?= asset('css/app.css') ?>">
    <script>window.APP_CONFIG = <?= json_encode($clientConfig, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;</script>
</head>
<body class="<?= $public ? 'page-public' : 'page-private is-loading' ?>">

<?php if (!$public): ?>
<header class="topbar">
    <a href="/" class="brand"><?= e($config['app_name']) ?></a>
    <span class="empresa" data-bind="empresa"></span>
    <nav class="menu">
        <a href="/">Início</a>
        <a href="/quartos" data-roles="super_admin,gestor">Quartos</a>
        <a href="/limpezas" data-roles="super_admin,gestor">Limpezas</a>
        <a href="/limpezas" data-roles="camareira">Histórico</a>
        <a href="/usuarios" data-roles="super_admin,gestor">Usuários</a>
        <a href="/financeiro" data-roles="super_admin,gestor">Financeiro</a>
        <a href="/integracao" data-roles="super_admin,gestor">Artax</a>
        <a href="/empresas" data-roles="super_admin">Empresas</a>
    </nav>
    <div class="user">
        <span data-bind="usuario"></span>
        <button type="button" class="btn btn-link" data-action="logout">Sair</button>
    </div>
</header>
<?php endif; ?>

<main class="container">
    <?= $content ?>
</main>

<div id="toast" class="toast" hidden></div>

<script type="module" src="/assets/js/app.js"></script>
</body>
</html>
