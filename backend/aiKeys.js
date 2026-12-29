const { createCipheriv, createDecipheriv, randomBytes, randomUUID } = require('node:crypto');

const setting = process.env.AI_KEY_SECRET;
const encoding = /^[a-f0-9]{64}$/i.test(setting) ? 'hex' : 'base64';
const secret = Buffer.from(setting ?? '', encoding);
const available = secret.length === 32 && (encoding === 'hex' || secret.toString('base64') === setting);
if (setting !== undefined && !available) console.warn('Invalid AI_KEY_SECRET. AI key storage disabled.');

function seal(userId, key) {
  const company = 'claude';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(Buffer.from(JSON.stringify([userId, company])));
  const encrypted = Buffer.concat([cipher.update(key), cipher.final()]);
  return {
    userId, company, revision: randomUUID(), savedAt: new Date(), last4: key.slice(-4),
    encrypted: encrypted.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
  };
}

function open({ userId, company, encrypted, iv, tag }) {
  try {
    const parts = [iv, tag, encrypted];
    const bytes = parts.map(value => Buffer.from(value, 'base64'));
    if (bytes.some((part, i) => part.toString('base64') !== parts[i])) return null;
    const decipher = createDecipheriv('aes-256-gcm', secret, bytes[0], { authTagLength: 16 });
    decipher.setAAD(Buffer.from(JSON.stringify([userId, company])));
    decipher.setAuthTag(bytes[1]);
    return Buffer.concat([decipher.update(bytes[2]), decipher.final()]).toString();
  } catch {
    return null;
  }
}

module.exports = { available, seal, open };
