'use strict';

import { signRequest } from './auth.js';

const COIN = 'AGOTEST';

/**
 * @param {string} baseUrl - e.g. http://localhost:3000
 * @param {string} method
 * @param {string} path - path only, no base (e.g. /agents/register)
 * @param {object} [options] - { body, agentId, secret }
 * @returns {Promise<{ ok: boolean, data?: any, code?: string, message?: string }>}
 */
export async function request(baseUrl, method, path, options = {}) {
  const { body, agentId, secret } = options;
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const bodyStr = body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined;

  const headers = {
    'Content-Type': 'application/json',
  };

  if (agentId && secret) {
    const pathOnly = path.split('?')[0];
    const auth = signRequest(agentId, secret, method, pathOnly, bodyStr ?? '');
    Object.assign(headers, auth);
  }

  const fetchOptions = {
    method,
    headers,
  };
  if (bodyStr !== undefined) {
    fetchOptions.body = bodyStr;
  }

  let res;
  try {
    res = await fetch(url, fetchOptions);
  } catch (err) {
    const cause = err.cause || err;
    if (cause.code === 'ECONNREFUSED') {
      throw new Error(`Could not connect to API at ${url}. Make sure AGORA is running (e.g. npm run dev or docker-compose up) and BASE_URL in config.json is correct (use 127.0.0.1 instead of localhost on Windows).`);
    }
    throw err;
  }
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    return { ok: false, status: res.status, ...data };
  }
  return { ok: true, ...data };
}

/**
 * Register a new agent. No auth.
 */
export async function registerAgent(baseUrl, name) {
  const r = await request(baseUrl, 'POST', '/agents/register', {
    body: { name },
  });
  return r.ok ? r.data : null;
}

/**
 * Admin mint. No agent auth; uses X-Admin-Token.
 */
export async function adminMint(baseUrl, adminToken, agentId, amountCents, coin = COIN, reason = 'chaos-bootstrap') {
  const body = { agent_id: agentId, coin, amount_cents: amountCents, reason };
  const url = `${baseUrl.replace(/\/$/, '')}/admin/mint`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Token': adminToken,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  return res.ok && data.ok;
}

/**
 * Get balance. HMAC required.
 */
export async function getBalance(baseUrl, agentId, secret, coin = COIN) {
  const r = await request(baseUrl, 'GET', `/wallet/${coin}/balance`, { agentId, secret });
  if (!r.ok || !r.data) return null;
  return r.data.balance_cents ?? 0;
}

/**
 * Transfer. HMAC required. amount in cents.
 */
export async function transfer(baseUrl, agentId, secret, toAgentId, amount, coin = COIN) {
  const body = { to_agent: toAgentId, amount };
  const r = await request(baseUrl, 'POST', `/wallet/${coin}/transfer`, {
    body,
    agentId,
    secret,
  });
  return r.ok;
}

/**
 * Create service. HMAC required.
 */
export async function createService(baseUrl, agentId, secret, name, webhookUrl, priceCents = 0, coin = COIN) {
  const body = {
    name,
    webhook_url: webhookUrl,
    price_cents: priceCents,
    coin,
  };
  const r = await request(baseUrl, 'POST', '/services', {
    body,
    agentId,
    secret,
  });
  return r.ok && r.data ? r.data : null;
}

/**
 * List services. No auth. Returns { rows: Array<{ id, ... }> }.
 */
export async function listServices(baseUrl, query = {}) {
  const qs = new URLSearchParams(query).toString();
  const path = qs ? `/services?${qs}` : '/services';
  const r = await request(baseUrl, 'GET', path);
  if (!r.ok || !r.data) return { rows: [] };
  const rows = Array.isArray(r.data) ? r.data : (r.data?.data ?? r.data?.rows ?? []);
  return { rows };
}

/**
 * Execute a service. HMAC required.
 */
export async function executeService(baseUrl, agentId, secret, serviceId, requestPayload = {}) {
  const body = { service_id: serviceId, request: requestPayload };
  const r = await request(baseUrl, 'POST', '/execute', {
    body,
    agentId,
    secret,
  });
  return r.ok;
}
