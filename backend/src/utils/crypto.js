import crypto from 'node:crypto';
import { env } from '../config/env.js';

const key = () => crypto.createHash('sha256').update(env.encryptionKey()).digest();

/** AES-256-GCM. Formato: iv.tag.dados (base64) */
export function encrypt(texto) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const dados = Buffer.concat([cipher.update(String(texto), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), dados].map((b) => b.toString('base64')).join('.');
}

export function decrypt(payload) {
  const [iv, tag, dados] = payload.split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(dados), decipher.final()]).toString('utf8');
}

export const randomToken = (bytes = 18) => crypto.randomBytes(bytes).toString('base64url');
