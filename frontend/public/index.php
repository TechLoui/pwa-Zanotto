<?php
declare(strict_types=1);

define('ZANOTTO_PUBLIC_ROOT', __DIR__);
require __DIR__ . '/../app/includes/helpers.php';

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = '/' . trim($path, '/');
if ($path === '/app-version.json') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    header('X-Content-Type-Options: nosniff');
    try { echo json_encode(frontendRelease(), JSON_UNESCAPED_SLASHES); }
    catch (Throwable $error) { http_response_code(503); echo '{"error":"Release temporariamente indisponível."}'; }
    exit;
}
$config = require __DIR__ . '/../app/config.php';
if ($path === '/identidade') {
    header('Location: /propriedade', true, 302);
    exit;
}
if ($path === '/limpezas') {
    $query = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_QUERY);
    header('Location: /servicos' . ($query ? '?' . $query : ''), true, 302);
    exit;
}

/**
 * Rotas: caminho => [página, meta]
 * meta.public = true  -> não exige login
 * meta.roles  = [...] -> perfis que podem ver (vazio = qualquer logado)
 * A checagem de login/perfil roda no navegador (Firebase Auth) e,
 * de verdade, no backend — o front só esconde o que não é permitido.
 */
$gestao = ['super_admin', 'gestor'];
$routes = [
    '/'           => ['home',       ['title' => 'Início']],
    '/login'      => ['login',      ['title' => 'Entrar', 'public' => true]],
    '/quartos'    => ['quartos',    ['title' => 'Quartos']],
    '/usuarios'   => ['usuarios',   ['title' => 'Usuários', 'roles' => $gestao]],
    '/financeiro' => ['financeiro', ['title' => 'Financeiro']],
    '/servicos'   => ['limpezas',   ['title' => 'Serviços']],
    '/relatorios' => ['relatorios', ['title' => 'Relatórios', 'roles' => $gestao]],
    '/demandas'   => ['demandas',   ['title' => 'Demandas']],
    '/historico'  => ['employee-history', ['title' => 'Histórico', 'roles' => ['camareira']]],
    '/admin-operacional' => ['employee-admin', ['title' => 'Admin', 'roles' => ['camareira']]],
    '/gestao/demandas' => ['demandas', ['title' => 'Demandas da equipe', 'roles' => ['camareira', 'gestor', 'super_admin']]],
    '/servico-de-quarto' => ['servico-quarto', ['title' => 'Serviço de quarto']],
    '/configuracoes' => ['configuracoes', ['title' => 'Configurações', 'roles' => $gestao]],
    '/configuracoes/servicos' => ['servicos', ['title' => 'Catálogo de serviços', 'roles' => $gestao]],
    '/whatsapp'   => ['whatsapp',   ['title' => 'WhatsApp', 'roles' => $gestao]],
    '/integracao' => ['integracao', ['title' => 'Integração Artax', 'roles' => $gestao]],
    '/empresas'   => ['empresas',   ['title' => 'Empresas', 'roles' => ['super_admin']]],
    '/propriedade' => ['propriedade', ['title' => 'Perfil da propriedade', 'roles' => $gestao]],
];

if (isset($routes[$path])) {
    [$page, $meta] = $routes[$path];
    render($page, $meta);
} elseif (preg_match('#^/q/([A-Za-z0-9_-]{10,64})$#', $path, $m)) {
    // Página do hóspede (QR Code do quarto) — acesso avulso, sem login
    render('hospede', ['title' => 'Serviço de quarto', 'public' => true], ['qrToken' => $m[1]]);
} else {
    http_response_code(404);
    render('404', ['title' => 'Não encontrado', 'public' => true]);
}
