import { AsyncLocalStorage } from 'node:async_hooks';

const requestKeys = new AsyncLocalStorage();

export function withRequestKeys(req, res, next) {
  const read = (name) => {
    const value = req.get(name);
    return typeof value === 'string' && value.length <= 512 && /^[\x21-\x7e]+$/.test(value) ? value : '';
  };
  requestKeys.run({ gemini: read('X-SmartDine-Gemini-Key'), sarvam: read('X-SmartDine-Sarvam-Key') }, next);
}

export function getApiKeys() {
  const keys = requestKeys.getStore() || {};
  return {
    gemini: keys.gemini || process.env.GEMINI_API_KEY || '',
    sarvam: keys.sarvam || process.env.SARVAM_API_KEY || '',
  };
}
