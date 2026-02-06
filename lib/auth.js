'use strict';

import crypto from 'crypto';

/**
 * Build the canonical signing payload for HMAC-SHA256.
 * Format: agentId + "\n" + timestamp + "\n" + method + "\n" + path + "\n" + bodyHash
 * path = canonical path (no query string).
 */
export function buildSigningPayload(agentId, timestamp, method, path, bodyHash) {
  return [agentId, timestamp, method, path, bodyHash || ''].join('\n');
}

/**
 * SHA-256 hex hash of a string (e.g. raw body).
 */
export function sha256Hex(str) {
  return crypto.createHash('sha256').update(str || '', 'utf8').digest('hex');
}

/**
 * HMAC-SHA256 signature (hex) of the signing payload.
 */
export function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

/**
 * Generate HMAC headers for an AGORA API request.
 * @param {string} agentId
 * @param {string} secret
 * @param {string} method - e.g. 'GET', 'POST'
 * @param {string} path - canonical path without query string (e.g. /wallet/AGOTEST/balance)
 * @param {string} rawBody - exact body string to send (use empty string for no body)
 * @returns {{ 'X-Agent-Id': string, 'X-Timestamp': string, 'X-Signature': string }}
 */
export function signRequest(agentId, secret, method, path, rawBody) {
  const pathOnly = (path || '').split('?')[0];
  const timestamp = String(Math.floor(Date.now() / 1000));
  const bodyHash = rawBody !== undefined && rawBody !== null ? sha256Hex(rawBody) : '';
  const payload = buildSigningPayload(agentId, timestamp, method.toUpperCase(), pathOnly, bodyHash);
  const signature = sign(secret, payload);
  return {
    'X-Agent-Id': agentId,
    'X-Timestamp': timestamp,
    'X-Signature': signature,
  };
}
