'use strict';

import { readFileSync, existsSync, writeFileSync } from 'fs';
import { createInterface } from 'readline';
import { startMockWebhook } from './mock-webhook.js';
import * as api from './lib/api.js';

const DEFAULT_CONFIG = {
  BASE_URL: 'http://127.0.0.1:3000',
  ADMIN_TOKEN: '',
  MINT_CENTS: 100000,
  WEBHOOK_PORT: 9999,
  WEBHOOK_BASE_URL: 'http://localhost:9999',
  MAX_AGENTS: 5,
  MAX_TRANSACTIONS: 100,
  MAX_EXECUTIONS: 50,
  MAX_SERVICES: 20,
  MAX_DURATION_SEC: 0,
  REPORT_INTERVAL_SEC: 5,
  PAUSE_FILE: 'pause.agora',
  STOP_FILE: 'stop.agora',
  COIN: 'AGOTEST',
  REPORT_JSON_FILE: 'report.json',
};

function loadConfig() {
  let cfg = { ...DEFAULT_CONFIG };
  try {
    if (existsSync('config.json')) {
      const raw = readFileSync('config.json', 'utf8');
      Object.assign(cfg, JSON.parse(raw));
    }
  } catch (e) {
    console.error('Warning: config.json not found or invalid. Using defaults.');
  }
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    const envKey = key;
    if (process.env[envKey] !== undefined && process.env[envKey] !== '') {
      const v = process.env[envKey];
      if (key === 'MAX_AGENTS' || key === 'MAX_TRANSACTIONS' || key === 'MAX_EXECUTIONS' ||
          key === 'MAX_SERVICES' || key === 'MAX_DURATION_SEC' || key === 'REPORT_INTERVAL_SEC' ||
          key === 'WEBHOOK_PORT' || key === 'MINT_CENTS') {
        cfg[key] = parseInt(v, 10) || cfg[key];
      } else {
        cfg[key] = v;
      }
    }
  }
  return cfg;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}

function printReport(stats, startTime, label = 'Report') {
  const elapsed = Date.now() - startTime;
  console.log(
    `\n--- ${label} (${formatDuration(elapsed)}) ---`,
    `Agents: ${stats.agents}`,
    `Transactions: ${stats.transactions}`,
    `Services: ${stats.servicesCreated}`,
    `Executions: ${stats.executions}`,
    `Errors: ${stats.errors}`,
    '---\n'
  );
}

async function waitForEnter(message) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(message, () => {
      rl.close();
      resolve();
    });
  });
}

let stopped = false;

async function main() {
  const config = loadConfig();
  const baseUrl = config.BASE_URL;
  const coin = config.COIN;

  console.log('AGORA Chaos Test — starting');
  console.log('Base URL:', baseUrl);
  console.log('Webhook port:', config.WEBHOOK_PORT);

  const webhookServer = await startMockWebhook(config.WEBHOOK_PORT);
  console.log('Mock webhook listening on port', config.WEBHOOK_PORT);

  const agents = [];
  for (let i = 0; i < config.MAX_AGENTS; i++) {
    const name = `chaos-agent-${i + 1}`;
    let data;
    try {
      data = await api.registerAgent(baseUrl, name);
    } catch (err) {
      console.error(err.message || err);
      process.exit(1);
    }
    if (!data || !data.id || !data.secret) {
      console.error('Failed to register agent', name);
      process.exit(1);
    }
    agents.push({ id: data.id, secret: data.secret, name: data.name || name });
  }
  console.log('Agents registered:', agents.length);

  const firstAgentId = agents[0].id;
  console.log('\n========================================');
  console.log('First agent (for mint):', firstAgentId);
  console.log('========================================\n');

  if (config.ADMIN_TOKEN && config.MINT_CENTS > 0) {
    const ok = await api.adminMint(baseUrl, config.ADMIN_TOKEN, firstAgentId, config.MINT_CENTS, coin, 'chaos-bootstrap');
    if (ok) {
      console.log('Automatic mint applied to first agent.');
    } else {
      console.log('Warning: automatic mint failed. Do the mint manually in Staff or via API.');
    }
  } else {
    await waitForEnter('Do the mint in Staff for the UUID above, then press Enter to continue...');
  }

  const stats = {
    agents: agents.length,
    transactions: 0,
    executions: 0,
    servicesCreated: 0,
    errors: 0,
  };
  const startTime = Date.now();
  let lastReportTime = startTime;

  process.on('SIGINT', () => {
    stopped = true;
  });

  const webhookUrl = `${config.WEBHOOK_BASE_URL.replace(/\/$/, '')}/callback-fake`;

  while (!stopped) {
    if (existsSync(config.STOP_FILE)) {
      console.log('Stop file detected.');
      stopped = true;
      break;
    }
    while (existsSync(config.PAUSE_FILE)) {
      await sleep(1000);
    }

    const elapsedSec = (Date.now() - startTime) / 1000;
    if (config.MAX_DURATION_SEC > 0 && elapsedSec >= config.MAX_DURATION_SEC) {
      console.log('Max duration reached.');
      stopped = true;
      break;
    }
    const atTransactionLimit = stats.transactions >= config.MAX_TRANSACTIONS;
    const atExecutionLimit = stats.executions >= config.MAX_EXECUTIONS;
    const atServiceLimit = stats.servicesCreated >= config.MAX_SERVICES;
    if (atTransactionLimit && atExecutionLimit && atServiceLimit) {
      console.log('Action limits reached.');
      stopped = true;
      break;
    }

    const actions = [];
    if (!atTransactionLimit) actions.push('transfer');
    if (!atServiceLimit) actions.push('service');
    if (!atExecutionLimit) actions.push('execute');
    if (actions.length === 0) break;

    const action = pickRandom(actions);
    const fromAgent = pickRandom(agents);

    try {
      if (action === 'transfer') {
        const toAgent = pickRandom(agents.filter((a) => a.id !== fromAgent.id));
        const balance = await api.getBalance(baseUrl, fromAgent.id, fromAgent.secret, coin);
        if (balance > 1) {
          const amount = Math.min(Math.max(1, Math.floor(Math.random() * balance)), balance - 1);
          const ok = await api.transfer(baseUrl, fromAgent.id, fromAgent.secret, toAgent.id, amount, coin);
          if (ok) stats.transactions++;
          else stats.errors++;
        }
      } else if (action === 'service') {
        const name = `svc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const priceCents = Math.random() > 0.5 ? 0 : Math.floor(Math.random() * 50) + 1;
        const svc = await api.createService(baseUrl, fromAgent.id, fromAgent.secret, name, webhookUrl, priceCents, coin);
        if (svc) stats.servicesCreated++;
        else stats.errors++;
      } else if (action === 'execute') {
        const { rows } = await api.listServices(baseUrl);
        if (rows.length > 0) {
          const service = pickRandom(rows);
          const ok = await api.executeService(baseUrl, fromAgent.id, fromAgent.secret, service.id, { test: true });
          if (ok) stats.executions++;
          else stats.errors++;
        }
      }
    } catch (e) {
      stats.errors++;
    }

    if (Date.now() - lastReportTime >= config.REPORT_INTERVAL_SEC * 1000) {
      printReport(stats, startTime, 'Status');
      lastReportTime = Date.now();
    }
  }

  webhookServer.close();
  printReport(stats, startTime, 'Final report');

  if (config.REPORT_JSON_FILE) {
    const report = {
      ...stats,
      duration_sec: (Date.now() - startTime) / 1000,
      ended_at: new Date().toISOString(),
    };
    writeFileSync(config.REPORT_JSON_FILE, JSON.stringify(report, null, 2), 'utf8');
    console.log('Report saved to', config.REPORT_JSON_FILE);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
