<?php
/**
 * Configuração do front.
 * Valores vêm de variáveis de ambiente; para desenvolvimento local,
 * copie config.local.example.php para config.local.php e preencha.
 */

$local = file_exists(__DIR__ . '/config.local.php') ? require __DIR__ . '/config.local.php' : [];

$env = static function (string $key, $default = '') use ($local) {
    if (array_key_exists($key, $local)) return $local[$key];
    $v = getenv($key);
    return $v === false ? $default : $v;
};

return [
    'app_name' => $env('APP_NAME', 'Zanotto Hub'),
    'api_url'  => rtrim($env('API_URL', 'http://localhost:3000/api'), '/'),

    // Config WEB do Firebase (Console > Configurações do projeto > Seus apps > Web).
    // Estes dados são públicos por natureza; a segurança fica nas regras + backend.
    'firebase' => [
        'apiKey'            => $env('FIREBASE_API_KEY'),
        'authDomain'        => $env('FIREBASE_AUTH_DOMAIN'),
        'projectId'         => $env('FIREBASE_PROJECT_ID'),
        'appId'             => $env('FIREBASE_APP_ID'),
        'messagingSenderId' => $env('FIREBASE_MESSAGING_SENDER_ID'),
    ],
    // Includes the suspended IndexedDB authentication startup fix (#10540).
    'firebase_sdk_version' => $env('FIREBASE_SDK_VERSION', '13.3.0'),
    // Só em desenvolvimento: ex. http://127.0.0.1:9099 (emulador do Firebase Auth)
    'auth_emulator_url' => $env('FIREBASE_AUTH_EMULATOR_URL', ''),
];
