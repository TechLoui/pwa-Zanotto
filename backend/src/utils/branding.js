import { badRequest } from './httpError.js';

// Logos compactas ficam junto da propriedade: nenhuma leitura extra no Storage.
export const MAX_LOGO_BYTES = 180 * 1024;
const DEFAULT_PRIMARY_COLOR = '#b9470b';

export function validarMarca(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest('Identidade visual inválida');
  const { primaryColor, logoDataUrl } = value;
  const hasLogo = logoDataUrl !== null && logoDataUrl !== undefined;
  if ((hasLogo || primaryColor !== undefined)
    && (typeof primaryColor !== 'string' || !/^#[\da-f]{6}$/i.test(primaryColor))) {
    throw badRequest('Não foi possível validar as cores da logo');
  }
  if (hasLogo) {
    if (typeof logoDataUrl !== 'string') throw badRequest('Logo inválida');
    const match = logoDataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match || match[2].length > Math.ceil(MAX_LOGO_BYTES / 3) * 4) throw badRequest('Envie uma logo PNG, JPEG ou WebP de até 180 KB');
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > MAX_LOGO_BYTES || bytes.toString('base64') !== match[2]) throw badRequest('Logo inválida');
    const valid = match[1] === 'png'
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : match[1] === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    if (!valid) throw badRequest('O conteúdo da logo não corresponde à imagem');
  }
  return { primaryColor: hasLogo ? primaryColor.toLowerCase() : DEFAULT_PRIMARY_COLOR, logoDataUrl: logoDataUrl || null };
}
