import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_PROJECT, assertDemoFrontendConfig } from '../dev/configGuard.mjs';

const configuration = (project = DEMO_PROJECT, emulator = 'http://127.0.0.1:9099') => `<?php
return [
  'FIREBASE_PROJECT_ID' => '${project}',
  'FIREBASE_AUTH_EMULATOR_URL' => '${emulator}',
];`;
const blocked = source => assert.throws(() => assertDemoFrontendConfig(source), error =>
  error.code === 'REAL_FRONTEND_CONFIG' && error.message.includes('npm run dev:real'));

test('demo setup accepts a missing configuration or the local demonstration', () => {
  assert.doesNotThrow(() => assertDemoFrontendConfig(null));
  assert.doesNotThrow(() => assertDemoFrontendConfig(configuration()));
  assert.doesNotThrow(() => assertDemoFrontendConfig(configuration(DEMO_PROJECT, 'http://localhost:9099/')));
});

test('demo setup refuses real Firebase and unknown PHP configuration', () => {
  blocked(configuration('cutroom-9104a', ''));
  blocked(configuration('cutroom-9104a'));
  blocked('<?php return [];');
  blocked(`<?php return ['FIREBASE_PROJECT_ID' => getenv('FIREBASE_PROJECT_ID')];`);
});

test('demo project alone cannot enable demo setup without the local Auth emulator', () => {
  blocked(configuration(DEMO_PROJECT, ''));
  blocked(configuration(DEMO_PROJECT, 'https://example.test'));
});

test('commented demo examples cannot override a real configuration', () => {
  blocked(`/* ${configuration()} */\n${configuration('cutroom-9104a', '')}`);
  blocked(`// 'FIREBASE_PROJECT_ID' => '${DEMO_PROJECT}',\n${configuration('cutroom-9104a', '')}`);
});

test('duplicate project values are treated as unknown instead of selecting one', () => {
  blocked(configuration().replace('return [', `return ['FIREBASE_PROJECT_ID' => '${DEMO_PROJECT}',`));
});

test('only an explicit force bypasses real frontend protection', () => {
  assert.doesNotThrow(() => assertDemoFrontendConfig(configuration('cutroom-9104a', ''), { force: true }));
});
