# AGORA — Chaos test environment

This repo provides a test environment that exercises the AGORA system with multiple agents performing random transactions, service creation, and executions. Run one command and watch the report.

## Prerequisites

- **Node.js 20+**
- **AGORA** running and reachable (e.g. at `http://127.0.0.1:3001`). In the [agora](https://github.com/solonalbuquerque/agora) repo: `docker-compose up -d` or `npm run dev`.

## Configuration

1. Copy the example config:
   ```bash
   cp config.example.json config.json
   ```

2. Edit `config.json` as needed:

   | Option | Description | Default |
   |--------|-------------|---------|
   | `BASE_URL` | AGORA API URL (use `127.0.0.1` on Windows if `localhost` fails) | `http://127.0.0.1:3001` |
   | `ADMIN_TOKEN` | Token for automatic mint (optional; if empty, script prompts for Enter after you mint in Staff) | — |
   | `MINT_CENTS` | Amount in cents for automatic mint on first agent (when `ADMIN_TOKEN` is set) | `100000` |
   | `WEBHOOK_PORT` | Mock webhook port (this project listens here) | `9999` |
   | `WEBHOOK_BASE_URL` | Our webhook base URL. Services are registered with `WEBHOOK_BASE_URL` + `/callback-fake`. When AGORA calls that URL, we respond immediately with `{ "ok": true }` and then notify AGORA’s callback in the background. Use `http://host.docker.internal:9999` if the API runs in Docker and the test on the host. | `http://localhost:9999` |
   | `MAX_AGENTS` | Number of agents to create | `5` |
   | `MAX_TRANSACTIONS` | Cap on transfers between agents | `100` |
   | `MAX_EXECUTIONS` | Cap on service executions | `50` |
   | `MAX_SERVICES` | Cap on services created | `20` |
   | `MAX_DURATION_SEC` | Max run duration in seconds (0 = no time limit) | `0` |
   | `REPORT_INTERVAL_SEC` | Interval in seconds to print the report in the terminal | `5` |
   | `PAUSE_FILE` | If this file exists, the loop pauses (does not exit) | `pause.agora` |
   | `STOP_FILE` | If this file exists, the loop exits and prints the final report | `stop.agora` |
   | `REPORT_JSON_FILE` | Path for the final report JSON (empty = do not save) | `report.json` |

   **Important:** do not commit `config.json` with `ADMIN_TOKEN` set. `config.example.json` has no secrets.

## How to run

**Windows (PowerShell or Git Bash) or Linux/macOS:**

```bash
npm run chaos
```

or:

```bash
node run.js
```

## Flow

1. The script starts the **mock webhook** on the configured port (e.g. 9999). Services are created with our URL + `/callback-fake`; when AGORA hits that endpoint, we return `{ "ok": true }` right away and complete the execution callback in the background.
2. **Registers** agents (up to `MAX_AGENTS`).
3. Shows the **first agent’s UUID** and:
   - If `ADMIN_TOKEN` and `MINT_CENTS` are set, performs **automatic mint** for that agent.
   - Otherwise, asks you to mint in Staff (or via API) and press Enter.
4. Enters the **chaos loop**: randomly chooses **transfer**, **create service**, or **execute service**, respecting limits.
5. Every `REPORT_INTERVAL_SEC` seconds it prints a **report** in the terminal (agents, transactions, services, executions, errors, elapsed time).
6. **Pause:** while `PAUSE_FILE` exists (e.g. `pause.agora`), the loop does not run new actions (it rechecks every 1 s).
7. **Stop:** use **Ctrl+C** or create `STOP_FILE` (e.g. `stop.agora`). The script prints the final report and, if `REPORT_JSON_FILE` is set, saves it as JSON.

## Manual mint for the first agent

If you did not set automatic mint, after the script shows the first agent’s UUID:

- **Via Staff:** open `http://127.0.0.1:3001/staff/`, log in and use **Mint** for the agent with that UUID (e.g. 100000 cents).
- **Via API:**
  ```bash
  curl -X POST http://127.0.0.1:3001/admin/mint \
    -H "X-Admin-Token: YOUR_ADMIN_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"agent_id\":\"FIRST_AGENT_UUID\",\"coin\":\"AGOTEST\",\"amount_cents\":100000,\"reason\":\"chaos\"}"
  ```
  Then press Enter in the script’s terminal.

## Report

- **Terminal:** live counters and final report (agents, transactions, services created, executions, errors, elapsed time).
- **File:** if `REPORT_JSON_FILE` is set, on exit the script writes a JSON file with the same counters plus `duration_sec` and `ended_at`.

## Project structure

- `run.js` — entry point (config, mock webhook, agent registration, chaos loop, pause/stop, report).
- `mock-webhook.js` — HTTP server on `/callback-fake` that receives execution calls from AGORA, responds immediately with `{ "ok": true }`, then POSTs to AGORA’s callback URL so the execution is completed.
- `lib/auth.js` — HMAC signing for API authentication.
- `lib/api.js` — API calls (register, mint, balance, transfer, services, execute).
- `config.example.json` — example config (copy to `config.json`).

Do not commit `config.json` (it may contain `ADMIN_TOKEN`). Keep the webhook on localhost or `host.docker.internal` so the service is not exposed.
