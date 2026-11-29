export const DEMO_PROJECT = 'demo-camareira';

/** Inspect configuration literals without executing PHP or exposing their values. */
function configLiteral(source, name) {
  // Preserve quoted URLs while removing comments, including old demo examples.
  const code = source.replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|#[^\r\n]*/g,
    (_match, literal) => literal || ' ');
  const pattern = new RegExp(`(?:'${name}'|"${name}")\\s*=>\\s*(?:'([^'\\r\\n]*)'|"([^"\\r\\n]*)")\\s*(?=,|\\])`, 'g');
  const matches = [...code.matchAll(pattern)];
  return matches.length === 1 ? (matches[0][1] ?? matches[0][2]) : null;
}

/** Refuse a real or unknown frontend paired with the demonstration backend. */
export function assertDemoFrontendConfig(source, { force = false } = {}) {
  if (source == null || force) return;
  const project = configLiteral(source, 'FIREBASE_PROJECT_ID');
  const emulator = configLiteral(source, 'FIREBASE_AUTH_EMULATOR_URL');
  if (project === DEMO_PROJECT && /^http:\/\/(?:localhost|127\.0\.0\.1):9099\/?$/.test(emulator || '')) return;
  const error = new Error('A configuração PHP existente não é a demonstração local. Nenhum arquivo foi alterado. '
    + 'Use npm run dev:real no diretório backend (ou npm --prefix backend run dev:real na raiz). '
    + 'Para substituir intencionalmente a configuração por uma demonstração, execute node dev/setup.mjs --force no backend.');
  error.code = 'REAL_FRONTEND_CONFIG';
  throw error;
}
