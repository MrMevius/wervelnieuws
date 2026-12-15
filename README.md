# Wervelnieuws

[![CI](https://github.com/MrMevius/wervelnieuws/actions/workflows/ci.yml/badge.svg)](https://github.com/MrMevius/wervelnieuws/actions/workflows/ci.yml)
[![Docker Smoke Build](https://github.com/MrMevius/wervelnieuws/actions/workflows/docker-smoke.yml/badge.svg)](https://github.com/MrMevius/wervelnieuws/actions/workflows/docker-smoke.yml)

Wervelnieuws is a self-hosted communication platform for a local wind-energy project. It combines source management, AI-assisted content generation, editorial review, scheduling and publication in one application.

The application is designed for a small editorial team. Generated content remains subject to human review before publication, and factual output must be grounded in uploaded source material or explicit topic notes.

## Source availability

This repository is publicly visible for transparency and reference purposes. Public visibility does not make the project open source and does not grant permission to copy, modify, redistribute, publish, sublicense or commercially use the source code.

Unless separately agreed in writing, all rights are reserved.

## What it does

The main workflow is:

1. Create a topic and add notes or source documents.
2. Extract and index relevant information from uploaded files.
3. Generate Dutch articles, summaries and illustrations with OpenAI.
4. Review and edit the generated content.
5. Approve and schedule publication.
6. Publish through configured channels such as the website, Facebook and Mailgun.
7. Track publication state, retries, notifications, versions and audit history.

Supported source formats include PDF, DOCX, XLSX, TXT and Markdown.

## Signing in to WindWilly

Every account must set up an authenticator app the first time it signs in after this upgrade. Enter the setup key manually in the app as a time-based account, then confirm with its six-digit code. Save the eight one-time recovery codes somewhere safe. WindWilly shows them once. A recovery code can be used in place of the authenticator code at sign-in. Password resets preserve the second factor.

If a user loses their authenticator and recovery codes, another administrator can open **Admin → Gebruikers → Bewerken → Reset 2FA** after verifying the user's identity. The reset revokes the user's sessions and recovery codes and is recorded in the Admin log. The user signs in with their existing password, links a new authenticator and receives new recovery codes.

Apply the database migration before starting the updated backend. Existing sessions for accounts without an authenticator will require sign-in and enrollment. Keep the server clock synchronized and preserve the deployment's `SECRET_KEY` securely alongside its backups. WindWilly uses this value to encrypt authenticator keys. Changing it invalidates sessions and makes enrolled authenticator keys unreadable.

## Vergaderborden koppelen via MCP

WindWilly biedt een optioneel MCP-endpoint op `/api/mcp` voor clients die
Streamable HTTP met een Bearer-sleutel ondersteunen. De koppeling biedt vijf tools.

- `list_boards` toont de toegankelijke vergaderborden en hun ID's.
- `search_cards` doorzoekt actieve kaarten, berichten, transcripties en bijlagenamen.
- `read_card` toont een kaart en de nieuwste berichten.
- `post_board_message` plaatst een tekstbericht op een bestaande kaart.
- `create_board` maakt als beheerder een leeg vergaderbord aan.

1. Meld het WindWilly-account aan en rond de tweestapsverificatie af. Gebruik de
   `id` uit `GET /api/auth/me` van dat account als `BOARD_MCP_USER_ID` in de
   `.env` van de backend. Het account bepaalt de bordtoegang en wie als auteur
   wordt geregistreerd.
2. Genereer lokaal een willekeurige sleutel en de bijbehorende SHA-256-hash.

   ```sh
   python3 -c 'from hashlib import sha256; from secrets import token_urlsafe; t = token_urlsafe(32); print("Sleutel voor de MCP-client:", t); print("BOARD_MCP_TOKEN_SHA256=" + sha256(t.encode()).hexdigest())'
   ```

3. Zet alleen de regel `BOARD_MCP_TOKEN_SHA256=…` in de `.env` en maak de
   backendcontainer opnieuw aan met `docker compose up -d --build backend`.
4. Gebruik in de MCP-client de HTTPS-URL van WindWilly met `/api/mcp` en stel
   de gegenereerde sleutel in als Bearer-sleutel.

De MCP-sleutel geeft uitsluitend toegang tot bovenstaande tools. Laat één van
beide instellingen leeg om de koppeling uit te schakelen, of vervang de hash
om een nieuwe sleutel in gebruik te nemen. Maak de backendcontainer daarna
opnieuw aan.

## Technology

| Component | Technology |
| --- | --- |
| Backend | Python, FastAPI, SQLAlchemy, Alembic |
| Frontend | React, TypeScript, Vite |
| Worker | Python scheduler/worker |
| Database | SQLite in v1, structured for later PostgreSQL migration |
| Storage | Local filesystem for uploads and generated assets |
| Deployment | Docker Compose |

## Repository structure

- `backend/` — API, domain logic, integrations, migrations and backend tests
- `frontend/` — React editorial dashboard
- `worker/` — scheduled publication and retry processing
- `docs/` — architecture, operations and feature-specific documentation
- `opsx/changes/` — active change specifications
- `docker-compose.yml` — production/server Compose definition
- `docker-compose.dev.yml` — isolated local development environment
- `CONTRIBUTING.md` — development and collaboration guide
- `SECURITY.md` — vulnerability reporting guidance
- `AGENTS.md` — repository rules for AI-assisted development

## Development setup

The following instructions are intended for maintainers and explicitly approved collaborators.

### Requirements

Install:

- Git
- Docker Desktop, or Docker Engine with Docker Compose v2
- repository access appropriate to your role

No production server, production data, VPN or production credentials are required for normal development.

### Start the local environment

Clone the repository:

```bash
git clone https://github.com/MrMevius/wervelnieuws.git
cd wervelnieuws
```

Create a local environment file.

Linux/macOS:

```bash
cp .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

Set `BOOTSTRAP_ADMIN_PASSWORD` in `.env` to a unique password of 12–128 characters before the first start. Then start the development stack:

```bash
docker compose -f docker-compose.dev.yml up --build
```

The first start automatically prepares isolated local storage, applies database migrations and creates a development administrator.

Open:

- application: `http://localhost:5173`
- API documentation: `http://localhost:8001/docs`

Local development login:

- username: `admin`
- password: the value you set in `BOOTSTRAP_ADMIN_PASSWORD`

There is no built-in password. Remove `BOOTSTRAP_ADMIN_PASSWORD` from `.env` after the first successful start. Existing administrators and their passwords are left unchanged on restart; bootstrap never promotes an existing normal user.

Stop the environment while keeping local data:

```bash
docker compose -f docker-compose.dev.yml down
```

Reset the complete local development environment, including its database:

```bash
docker compose -f docker-compose.dev.yml down -v
```

The `-v` command deletes local development data.

## Development workflow

For maintainers and approved collaborators:

1. update your local `main` branch;
2. create a short-lived feature or fix branch;
3. make and test the change;
4. push the branch;
5. open a Pull Request to `main`.

The complete workflow, test commands, secrets policy and reset instructions are documented in [CONTRIBUTING.md](CONTRIBUTING.md).

## Configuration and secrets

`.env.example` documents the supported environment variables and contains development-safe defaults or empty integration values.

Do not commit:

- `.env` files;
- API keys or access tokens;
- passwords or private keys;
- local databases;
- uploaded or generated production data.

External integrations such as OpenAI, website publishing, Facebook, Mailgun, Telegram and n8n are configured through environment variables. Most are not required simply to start and inspect the local application.

## Testing and CI

Backend tests:

```bash
cd backend
pytest
```

Frontend tests and production build:

```bash
cd frontend
npm test
npm run build
```

GitHub Actions runs the main backend/frontend checks on pushes and Pull Requests. The Docker smoke workflow also validates the local development Compose configuration and production image builds.

## Production and operations

Production deployment is deliberately separate from local development. Do not use production data or credentials for development and do not use `docker-compose.dev.yml` as the production deployment definition.

Production lifecycle, migration, backup and rollback procedures are documented in [docs/docker-compose-operations.md](docs/docker-compose-operations.md). The operational database/storage rollback guidance is documented in [docs/urenregistratie.md](docs/urenregistratie.md). Release preflight requirements are documented separately in [docs/release-readiness.md](docs/release-readiness.md).

## Documentation

- [Participatiemomenten: gespreksregister en exports](docs/participatiemomenten.md)
- [Meeting-card recordings](docs/board-recordings.md)
- [Architecture](docs/architecture.md)
- [Docker Compose operations](docs/docker-compose-operations.md)
- [Release readiness](docs/release-readiness.md)
- [n8n notifications](docs/n8n-notifications.md)
- [Hour registration](docs/urenregistratie.md)
- [Changelog guidelines](docs/changelog-guidelines.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [AI-assisted repository rules](AGENTS.md)

<!-- CI/CD end-to-end deployment test 2026-09-08 -->
