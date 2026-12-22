<?php
/** @var array $config @var string $title @var string $content @var bool $public @var array $roles */
$clientConfig = [
    'frontendVersion' => frontendRelease()['version'],
    'apiUrl' => $config['api_url'], 'firebase' => $config['firebase'],
    'sdkVersion' => $config['firebase_sdk_version'],
    'authEmulatorUrl' => $config['auth_emulator_url'] ?: null,
    'brandModuleUrl' => asset('js/brand.js'),
    'motionModuleUrl' => asset('js/motion.js'),
    'apiModuleUrl' => asset('js/api.js'),
    'requestSignalModuleUrl' => asset('js/request-signal.js'),
    'appModuleUrl' => asset('js/app.js'),
    'authModuleUrl' => asset('js/auth.js'),
    'employeePolicyModuleUrl' => asset('js/employee-policy.js'),
    'propertySwitcherModuleUrl' => asset('js/property-switcher.js'),
    'roomServiceModuleUrl' => asset('js/room-service.js'),
    'servicePickerModuleUrl' => asset('js/service-picker.js'),
    'pendingServiceEditorModuleUrl' => asset('js/pending-service-editor.js'),
    'refreshCooldownModuleUrl' => asset('js/refresh-cooldown.js'),
    'activeWorkModuleUrl' => asset('js/active-work.js'),
    'workScreenModuleUrl' => asset('js/work-screen.js'),
    'workMinibarModuleUrl' => asset('js/work-minibar.js'),
    'serviceTimerModuleUrl' => asset('js/service-timer.js'),
    'workHelpModuleUrl' => asset('js/work-help.js'),
    'roomServiceFeedModuleUrl' => asset('js/room-service-feed.js'),
    'operationLiveModuleUrl' => asset('js/operation-live.js'),
    'cancellationNoticesModuleUrl' => asset('js/cancellation-notices.js'),
    'roomServiceSoundModuleUrl' => asset('js/room-service-sound.js'),
    'roomServiceSoundUrl' => asset('audio/room-service-bell.mp3'),
    'pushNotificationsModuleUrl' => asset('js/push-notifications.js'),
    'pwaIntroVideoUrl' => asset('video/zanotto-hub-intro-mobile.mp4'),
    'roomWaitModuleUrl' => asset('js/room-wait.js'),
    'roomServicePriorityModuleUrl' => asset('js/room-service-priority.js'),
    'wizardModuleUrl' => asset('js/wizard.js'),
    'productivityReportModuleUrl' => asset('js/productivity-report.js'),
    'productivityPdfModuleUrl' => asset('js/productivity-pdf.js'),
    'reportsDashboardModuleUrl' => asset('js/reports-dashboard.js'),
    'pdfLibraryUrl' => asset('vendor/jspdf.umd.min.js'),
    'page' => ['public' => $public, 'roles' => $roles],
    'pageRuntimeModuleUrl' => asset('js/page-router.js'),
    'pageScopeModuleUrl' => asset('js/page-scope.js'),
];
$currentPath = rtrim(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/', '/') ?: '/';
$installablePage = !$public || $currentPath === '/login';
if ($installablePage) $content = deferStartupModules($content);
$management = 'super_admin,gestor';
$primary = [
    ['/', 'Início', 'overview', $management],
    ['/quartos', 'Quartos', 'rooms', $management],
    ['/servicos', 'Serviços', 'services', $management],
    ['/demandas', 'Demandas', 'demands', 'camareira'],
    ['/admin-operacional', 'Admin', 'settings', 'camareira'],
    ['/historico', 'Histórico', 'history', 'camareira'],
    ['/usuarios', 'Equipe', 'team', $management],
];
$secondary = [
    ['/demandas', 'Demandas', 'demands', $management, 'Áreas e tarefas da equipe'],
    ['/financeiro', 'Financeiro', 'finance', $management, 'Pagamentos, saldos e histórico da equipe'],
    ['/relatorios', 'Relatórios', 'reports', $management, 'Indicadores, gráficos e relatórios PDF'],
    ['/servico-de-quarto', 'Serviço de quarto', 'room-service', $management, 'Pedidos dos hóspedes'],
    ['/configuracoes', 'Configurações', 'settings', $management, 'Conferência, serviços e preferências'],
    ['/whatsapp', 'WhatsApp', 'whatsapp', $management, 'Conexão e avisos para a equipe'],
    ['/empresas', 'Propriedades', 'properties', 'super_admin', 'As casas do grupo'],
    ['/integracao', 'Integração Artax', 'integration', $management, 'Monitoramento da sincronização'],
];
$secondaryActive = in_array($currentPath, array_column($secondary, 0), true) || str_starts_with($currentPath, '/configuracoes/');
$navLink = static function (array $item, string $class = '') use ($currentPath): void {
    [$href, $label, $name, $allowed] = $item;
    ?>
    <a class="<?= e($class) ?>" href="<?= e($href) ?>" <?= $allowed ? 'data-roles="' . e($allowed) . '" hidden' : '' ?> <?= ($currentPath === $href || ($href === '/configuracoes' && str_starts_with($currentPath, '/configuracoes/'))) ? 'aria-current="page"' : '' ?>>
        <?= icon($name) ?><span><?= e($label) ?></span>
    </a>
    <?php
};
?>
<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#f3f0eb">
    <meta name="color-scheme" content="light">
    <meta name="application-name" content="Zanotto Hub">
    <meta name="apple-mobile-web-app-title" content="Zanotto Hub">
    <style data-app-critical>
        html,body{margin:0;background:#f3f0eb;color:#2a211c}body{min-height:100svh;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}[hidden]{display:none!important}
        .page-private.is-loading main,.page-private.is-loading .desktop-nav,.page-private.is-loading .bottom-nav{visibility:hidden}.sidebar-brand-emblem{display:none}.page-loading{display:none}
        .page-private.is-loading .page-loading{display:grid;position:fixed;inset:96px 20px 104px;z-index:1;max-width:1100px;margin-inline:auto;align-content:start;gap:16px;overflow:hidden;pointer-events:none}
        .page-loading>p{margin:0;color:#746b63;font-size:13px}.page-loading-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.page-loading-stats>span{display:block;height:112px;border:1px solid #e9e3dc;border-radius:22px;background:#fffdfa}
        .page-loading-panel{display:grid;align-content:start;gap:15px;min-height:220px;padding:24px;border:1px solid #e9e3dc;border-radius:24px;background:#fffdfa}.page-loading-panel>span{display:block;height:20px;border-radius:6px;background:#f0ebe5}
        @media(max-width:960px){.page-loading-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.page-loading-stats>span:last-child{display:none}}
    </style>
    <title><?= e($title) ?> · Zanotto Hub</title>
    <?php if (!$public): ?><script>(() => { try { if (localStorage.getItem('zanotto:sidebar:collapsed') === 'true') document.documentElement.dataset.sidebarCollapsed = 'true'; } catch {} })();</script><?php endif; ?>
    <link rel="manifest" href="/manifest.webmanifest">
    <link rel="icon" href="/assets/img/pwa/zanotto-hub-192.png" type="image/png">
    <link rel="apple-touch-icon" href="/assets/img/pwa/zanotto-hub-apple-touch.png" sizes="180x180">
    <link rel="preload" href="/assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
    <?php if ($currentPath === '/login'): ?><link rel="preload" href="/assets/fonts/cormorant-garamond-latin.woff2" as="font" type="font/woff2" crossorigin><?php endif; ?>
    <?php if (!$public || $currentPath === '/login'): ?>
    <link rel="preconnect" href="https://www.gstatic.com" crossorigin>
    <link rel="preconnect" href="<?= e(parse_url($config['api_url'], PHP_URL_SCHEME) . '://' . parse_url($config['api_url'], PHP_URL_HOST) . (parse_url($config['api_url'], PHP_URL_PORT) ? ':' . parse_url($config['api_url'], PHP_URL_PORT) : '')) ?>" crossorigin>
    <link rel="modulepreload" href="<?= asset('js/app.js') ?>">
    <link rel="modulepreload" href="<?= asset('js/auth.js') ?>">
    <link rel="modulepreload" href="<?= asset('js/api.js') ?>">
    <link rel="modulepreload" href="<?= asset('js/brand.js') ?>">
    <?php endif; ?>
    <link rel="stylesheet" href="<?= asset('css/fonts.css') ?>">
    <link rel="stylesheet" href="<?= asset('css/app.css') ?>">
    <link rel="stylesheet" href="<?= asset('css/casa-ui.css') ?>">
    <link rel="stylesheet" href="<?= asset('css/pages.css') ?>">
    <?php if (!$public || $currentPath === '/login'): ?><link rel="stylesheet" href="<?= asset('css/session.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/login'): ?><link rel="stylesheet" href="<?= asset('css/login-session-choice.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/sidebar.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/cancellation-notices.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/property-switcher.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/servicos', '/relatorios', '/empresas', '/usuarios', '/configuracoes/servicos', '/demandas', '/gestao/demandas', '/servico-de-quarto', '/whatsapp'], true) || str_starts_with($currentPath, '/q/')): ?><link rel="stylesheet" href="<?= asset('css/wizard.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/servicos', '/relatorios'], true)): ?><link rel="stylesheet" href="<?= asset('css/productivity-report.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/relatorios'): ?><link rel="stylesheet" href="<?= asset('css/reports-dashboard.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/demandas', '/gestao/demandas'], true)): ?><link rel="stylesheet" href="<?= asset('css/demandas.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/demandas', '/gestao/demandas'], true)): ?><link rel="stylesheet" href="<?= asset('css/recurring-demands.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/whatsapp'): ?><link rel="stylesheet" href="<?= asset('css/whatsapp.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/whatsapp'): ?><link rel="stylesheet" href="<?= asset('css/whatsapp-modelos.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/quartos'): ?><link rel="stylesheet" href="<?= asset('css/room-filters.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/quartos'], true)): ?><link rel="stylesheet" href="<?= asset('css/maid-rooms.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/servicos', '/configuracoes/servicos', '/demandas', '/gestao/demandas'], true)): ?><link rel="stylesheet" href="<?= asset('css/service-timer.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/quartos', '/servico-de-quarto'], true) || str_starts_with($currentPath, '/q/')): ?><link rel="stylesheet" href="<?= asset('css/room-service.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/quartos', '/admin-operacional', '/servicos'], true) || str_starts_with($currentPath, '/q/')): ?><link rel="stylesheet" href="<?= asset('css/service-picker.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/servicos'): ?><link rel="stylesheet" href="<?= asset('css/service-reports.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/financeiro'): ?><link rel="stylesheet" href="<?= asset('css/finance-overview.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/admin-operacional'): ?><link rel="stylesheet" href="<?= asset('css/operational-room-admin.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/integracao'): ?><link rel="stylesheet" href="<?= asset('css/artax-monitor.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/configuracoes'): ?><link rel="stylesheet" href="<?= asset('css/settings.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/maid-portal.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/employee-scope.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/financeiro'): ?><link rel="stylesheet" href="<?= asset('css/maid-finance.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/servicos'): ?><link rel="stylesheet" href="<?= asset('css/maid-history.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/configuracoes/servicos'): ?><link rel="stylesheet" href="<?= asset('css/service-pricing.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/usuarios'): ?><link rel="stylesheet" href="<?= asset('css/employee-team.css') ?>"><?php endif; ?>
    <link rel="stylesheet" href="<?= asset('css/motion.css') ?>">
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/icon-hierarchy.css') ?>"><?php endif; ?>
    <?php if (!$public || str_starts_with($currentPath, '/q/')): ?><link rel="stylesheet" href="<?= asset('css/mobile-flow.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/work-help.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/active-work.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/work-screen.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/room-service-sound.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/push-notifications.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/quartos'], true)): ?><link rel="stylesheet" href="<?= asset('css/room-service-priority.css') ?>"><?php endif; ?>
    <link rel="stylesheet" href="<?= asset('css/layout.css') ?>">
    <?php if ($currentPath === '/demandas'): ?><link rel="stylesheet" href="<?= asset('css/employee-tasks.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/historico'): ?><link rel="stylesheet" href="<?= asset('css/employee-history.css') ?>"><?php endif; ?>
    <?php if (in_array($currentPath, ['/', '/quartos', '/admin-operacional'], true)): ?><link rel="stylesheet" href="<?= asset('css/maid-assignee-picker.css') ?>"><?php endif; ?>
    <?php if ($currentPath === '/admin-operacional'): ?><link rel="stylesheet" href="<?= asset('css/operational-admin.css') ?>"><?php endif; ?>
    <?php if (!$public): ?><link rel="stylesheet" href="<?= asset('css/room-wait.css') ?>"><?php endif; ?>
    <?php if ($installablePage): ?>
    <link rel="stylesheet" href="<?= asset('css/pwa-install.css') ?>">
    <link rel="stylesheet" href="<?= asset('css/pwa-intro.css') ?>">
    <script defer src="<?= asset('js/pwa-update.js') ?>"></script>
    <script defer src="<?= asset('js/pwa-install.js') ?>"></script>
    <script defer src="<?= asset('js/pwa-intro.js') ?>"></script>
    <?php endif; ?>
    <script>window.APP_CONFIG = <?= json_encode($clientConfig, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;</script>
</head>
<body class="<?= $public ? 'page-public' : 'page-private is-loading' ?> <?= $currentPath === '/login' ? 'page-login' : '' ?>">
<a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
<?php if (!$public): ?>
<aside class="app-sidebar" id="app-sidebar" aria-label="Navegação do sistema">
    <button type="button" class="app-brand brand-lockup" data-brand-lockup data-property-trigger aria-label="Início" disabled><img class="sidebar-brand-horizontal" src="/assets/img/logo-horizontal.webp" data-brand-logo alt="Casa Zanotto" width="210" height="70"><span class="sidebar-brand-emblem" data-brand-emblem data-emblem-casa="true" aria-hidden="true"><img src="/assets/img/logo.webp" alt="" width="447" height="559"></span></button>
    <span class="app-brand-caption">GESTÃO & HOSPITALIDADE</span>
    <nav class="desktop-nav" id="sidebar-navigation" aria-label="Menu principal">
        <span class="nav-group-label">O dia a dia</span>
        <?php foreach ($primary as $item) $navLink($item); ?>
        <span class="nav-group-label" data-roles="<?= e($management) ?>" hidden>Gestão da casa</span>
        <?php foreach ($secondary as $item) $navLink($item); ?>
    </nav>
    <button type="button" class="pwa-install-button pwa-install-sidebar" data-pwa-install aria-label="Instalar aplicativo" title="Instalar aplicativo"><img src="/assets/img/pwa/zanotto-hub-192.png" alt="" width="28" height="28"><span>Instalar aplicativo</span></button>
    <button type="button" class="push-settings-sidebar" data-push-settings hidden><?= icon('notifications') ?><span>Notificações</span></button>
    <div class="sidebar-account">
        <span class="account-initial" data-bind="inicial" data-sidebar-account role="img" tabindex="-1" aria-label="Sua conta">C</span>
        <span class="account-copy"><strong data-bind="usuario">Sua conta</strong><small data-bind="perfil">Sua equipe</small></span>
        <button type="button" class="account-logout" data-action="logout" aria-label="Sair"><?= icon('logout') ?><span>Sair</span></button>
    </div>
</aside>
<button type="button" class="sidebar-toggle" id="sidebar-toggle" aria-controls="app-sidebar" aria-expanded="true" aria-label="Recolher menu lateral"><span class="sidebar-toggle-panel" aria-hidden="true"></span></button>
<div class="app-workspace">
    <header class="app-header brand-header">
        <button type="button" class="mobile-brand brand-lockup" data-brand-lockup data-property-trigger aria-label="Início" disabled><img src="/assets/img/logo-horizontal.webp" data-brand-logo alt="Casa Zanotto" width="148" height="49"></button>
        <button type="button" class="push-settings-header" data-push-settings hidden aria-label="Ativar notificações"><?= icon('notifications') ?></button>
        <button type="button" class="pwa-install-button pwa-install-header" data-pwa-install aria-label="Instalar aplicativo"><img src="/assets/img/pwa/zanotto-hub-192.png" alt="" width="28" height="28"><span>Instalar</span></button>
    </header>
    <div class="page-loading" role="status" aria-live="polite"><p>Carregando…</p><div class="page-loading-stats" aria-hidden="true"><span></span><span></span><span></span></div><div class="page-loading-panel" aria-hidden="true"><span></span><span></span><span></span><span></span></div></div>
<?php endif; ?>
<main class="container" id="conteudo" tabindex="-1"<?= !$public ? ' inert aria-busy="true"' : '' ?>><?= $content ?></main>
<?php if (!$public): ?>
    <footer class="app-footer"><span data-brand-name>Casa Zanotto</span><span>Cuidar faz parte da nossa casa.</span></footer>
</div>
<div class="more-backdrop" data-close-more hidden></div>
<section class="more-panel" id="more-panel" role="dialog" aria-label="Outros acessos" aria-modal="false" tabindex="-1" hidden>
    <div class="more-panel-heading"><button class="more-close" type="button" data-close-more aria-label="Fechar outros acessos"><span aria-hidden="true"></span></button></div>
    <nav class="more-links" aria-label="Outros acessos">
    <?php foreach ($secondary as [$href, $label, $name, $allowed, $description]): ?>
        <a href="<?= e($href) ?>" data-roles="<?= e($allowed) ?>" hidden <?= ($currentPath === $href || ($href === '/configuracoes' && str_starts_with($currentPath, '/configuracoes/'))) ? 'aria-current="page"' : '' ?>><?= icon($name) ?><span><strong><?= e($label) ?></strong><small><?= e($description) ?></small></span></a>
    <?php endforeach; ?>
    </nav>
    <div class="more-account"><span class="account-initial" data-bind="inicial" aria-hidden="true">C</span><span class="account-copy"><strong data-bind="usuario">Sua conta</strong><small data-bind="perfil">Sua equipe</small></span><button type="button" class="account-logout" data-action="logout">Sair</button></div>
</section>
<nav class="bottom-nav" aria-label="Navegação principal no celular">
    <?php foreach ($primary as $item) $navLink($item, 'bottom-nav-item'); ?>
    <button type="button" class="bottom-nav-item more-trigger <?= $secondaryActive ? 'is-current' : '' ?>" data-roles="<?= e($management) ?>" hidden data-toggle-more aria-controls="more-panel" aria-expanded="false" aria-haspopup="dialog"><?= icon('more') ?><span>Mais</span></button>
</nav>
<?php endif; ?>
<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
<?php if ($installablePage): ?>
<dialog id="pwa-install-dialog" class="dialog compact-form-dialog pwa-install-dialog" aria-labelledby="pwa-install-title">
    <div class="dialog-heading"><h2 id="pwa-install-title">Instalar aplicativo</h2><button type="button" class="btn btn-link" data-pwa-close aria-label="Fechar instruções"><span aria-hidden="true">×</span></button></div>
    <div class="pwa-install-app"><img src="/assets/img/pwa/zanotto-hub-192.png" alt="" width="62" height="62"><div><strong>Zanotto Hub</strong><span>Grupo Zanotto Hotelaria</span></div></div>
    <p class="pwa-install-readiness" data-pwa-readiness role="status" hidden></p>
    <div data-pwa-manual></div>
    <p data-pwa-install-status role="status" hidden></p>
    <div class="pwa-install-actions"><button type="button" class="btn btn-primary" data-pwa-native-install hidden>Instalar agora</button><button type="button" class="btn btn-secundario" data-pwa-close>Entendi</button></div>
    <details class="pwa-install-diagnostics"><summary>Não aparece no Chrome?</summary><p>Copie o diagnóstico para conferirmos a instalação neste aparelho.</p><button type="button" class="btn btn-outline" data-pwa-diagnostics>Copiar diagnóstico</button><textarea data-pwa-report readonly rows="7" aria-label="Diagnóstico da instalação" hidden></textarea></details>
</dialog>
<?php endif; ?>
<?php if (!$public): ?><div class="navigation-progress" aria-hidden="true"><span></span></div><?php endif; ?>
<?php if (!$public || $currentPath === '/login'): ?>
<script data-startup-guard>
// This classic script also runs when a module or Firebase restoration stalls.
(() => {
    const privatePage = document.body.classList.contains('page-private');
    let timer = null, finished = false, surface = null;
    const allowedComponents = new Set(['bootstrap', 'auth', 'api', 'brand', 'policy', 'runtime', 'app', 'page', 'session', 'token', 'profile', 'work-module', 'work']);
    const allowedStatuses = new Set(['pending', 'ready', 'failed']);
    const components = Object.create(null), failureKinds = Object.create(null);
    const started = Date.now();
    components.bootstrap = 'pending';
    const ready = () => components.bootstrap !== 'pending' && components.bootstrap !== 'failed' && components.page !== 'pending' && components.page !== 'failed' && (privatePage ? !document.body.classList.contains('is-loading')
        : document.querySelector('#form-login [type="submit"]')?.disabled === false);
    const applicationRecovery = () => document.querySelector('#session-recovery:not([hidden])');
    function report() {
        const version = window.APP_CONFIG?.frontendVersion;
        return JSON.stringify({
            schema: 'zanotto-startup/1',
            frontendVersion: /^[a-f0-9]{64}$/.test(version || '') ? version : 'unknown',
            page: privatePage ? 'private' : 'login',
            elapsedMs: Math.min(86400000, Math.max(0, Date.now() - started)),
            online: typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
            visible: !document.hidden,
            loading: document.body.classList.contains('is-loading'),
            contentInert: document.querySelector('#conteudo')?.inert === true,
            standalone: navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true,
            workerControlled: Boolean(navigator.serviceWorker?.controller),
            components: { ...components }, failureKinds: { ...failureKinds },
        }, null, 2);
    }
    function mark(component, status) {
        if (!allowedComponents.has(component) || !allowedStatuses.has(status)) return;
        if (status === 'ready' && components[component] === 'failed') return;
        components[component] = status;
        if (status === 'pending') delete failureKinds[component];
        if (ready()) finish();
    }
    function fail(component, error) {
        if (!allowedComponents.has(component)) return;
        components[component] = 'failed';
        // Never retain arbitrary messages, URLs, stacks, identities or configuration.
        const kinds = new Set(['TypeError', 'SyntaxError', 'AbortError', 'TimeoutError', 'SecurityError', 'QuotaExceededError']);
        const codes = { 'auth/network-request-failed': 'auth-network', SESSION_READ_ABORTED: 'session-read-aborted' };
        failureKinds[component] = error?.authInitializationFailed === true ? 'auth-initialization'
            : Object.prototype.hasOwnProperty.call(codes, error?.code) ? codes[error.code] : kinds.has(error?.name) ? error.name : 'error';
        if (!ready() && !document.hidden) reveal();
    }
    window.__zanottoStartup = Object.freeze({ mark, fail, report });
    function addDiagnostics(host) {
        if (host.querySelector('[data-startup-diagnostics]')) return;
        const details = document.createElement('details');
        details.setAttribute('data-startup-diagnostics', ''); details.className = 'pwa-install-diagnostics';
        details.innerHTML = '<summary>Diagnóstico do acesso</summary><p>Copie estas informações para conferirmos onde a abertura parou.</p><button type="button" class="btn btn-outline" data-startup-copy>Copiar diagnóstico</button><textarea data-startup-report readonly rows="10" aria-label="Diagnóstico da inicialização" style="width:100%;box-sizing:border-box" hidden></textarea>';
        const button = details.querySelector('[data-startup-copy]'), field = details.querySelector('[data-startup-report]');
        button.addEventListener('click', () => {
            field.value = report(); field.hidden = false; field.focus(); field.select();
            field.setSelectionRange?.(0, field.value.length);
            // The selectable fallback is ready even if clipboard access rejects or hangs.
            try { navigator.clipboard?.writeText?.(field.value)?.catch?.(() => {}); } catch {}
        });
        host.appendChild(details);
    }
    function addReopen(host) {
        if (host.querySelector('[data-startup-reopen]')) return;
        const actions = document.createElement('div'); actions.className = 'form-actions'; actions.setAttribute('data-startup-reopen', '');
        actions.innerHTML = '<button type="button" class="btn btn-primary" data-startup-retry>Reabrir aplicativo</button>';
        actions.querySelector('button').addEventListener('click', () => {
            const target = new URL(location.href);
            target.searchParams.set('_startup_retry', String(Date.now()));
            location.replace(target.href);
        });
        host.appendChild(actions);
    }
    function enhanceRecovery(recovery, timedOut = false) {
        const host = recovery.querySelector('.session-recovery-card') || recovery;
        addDiagnostics(host);
        const actionable = recovery.querySelector('[data-session-retry]')?.disabled === false;
        if (timedOut && !actionable) addReopen(host);
        return actionable;
    }
    function finish() {
        if (finished) return;
        finished = true; clearTimeout(timer); observer.disconnect(); surface?.remove();
        window.removeEventListener('zanotto:resume', check);
        window.removeEventListener('zanotto:boot-recovery', check);
        window.removeEventListener('zanotto:startup-failed', reveal);
        document.removeEventListener('visibilitychange', schedule);
        window.removeEventListener('pageshow', schedule);
        window.removeEventListener('pagehide', pause);
    }
    function pause() { clearTimeout(timer); timer = null; }
    function reveal() {
        pause();
        if (finished || document.hidden) return;
        if (ready()) return finish();
        const recovery = applicationRecovery();
        if (recovery) {
            surface?.remove(); surface = null; enhanceRecovery(recovery, true); return;
        }
        if (surface) return;
        surface = document.createElement('section');
        surface.className = 'session-recovery'; surface.id = 'startup-recovery';
        surface.setAttribute('role', 'alert'); surface.setAttribute('aria-label', 'Reabrir aplicativo');
        surface.innerHTML = '<div class="session-recovery-card"><h2>Vamos reabrir o aplicativo</h2><p>A conexão ou a recuperação do acesso demorou mais que o esperado. Seu acesso salvo e seus serviços serão preservados.</p></div>';
        const host = surface.querySelector('.session-recovery-card');
        addReopen(host); addDiagnostics(host);
        document.body.appendChild(surface);
        surface.querySelector('button').focus();
    }
    function check() {
        if (finished) return;
        if (ready()) return finish();
        const recovery = applicationRecovery();
        if (recovery) {
            surface?.remove(); surface = null;
            if (enhanceRecovery(recovery)) return pause();
        }
        if (!document.hidden && !surface && timer === null) timer = setTimeout(reveal, 18000);
    }
    function schedule() { pause(); check(); }
    const observer = new MutationObserver(check);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class', 'disabled', 'hidden'] });
    window.addEventListener('zanotto:resume', check);
    window.addEventListener('zanotto:boot-recovery', check);
    window.addEventListener('zanotto:startup-failed', reveal);
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('pageshow', schedule);
    window.addEventListener('pagehide', pause);
    schedule();
})();
</script>
<?php endif; ?>
<script type="module" src="<?= asset('js/navigation.js') ?>"></script>
<?php if (!$public): ?><script type="module" src="<?= asset('js/sidebar.js') ?>"></script><?php endif; ?>
<script type="module" src="<?= asset('js/motion.js') ?>"></script>
<?php if ($installablePage): ?><script defer src="<?= asset('js/startup-bootstrap.js') ?>"></script><?php endif; ?>
</body>
</html>
