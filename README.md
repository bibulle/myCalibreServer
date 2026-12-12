# MyCalibreServer
my own calibre server

## 🚀 Quick Start

### Prerequisites
- Node.js 24 LTS (use `.nvmrc` with `nvm use`)
- npm 10+
- A Calibre library

### Installation

1. Clone the repository
```bash
git clone https://github.com/bibulle/myCalibreServer.git
cd myCalibreServer
```

2. Install dependencies
```bash
npm install
```

3. Configure environment variables
```bash
cp .env.example .env
```

Edit `.env` and set your configuration:
- **SESSION_SECRET** (REQUIRED): Strong random string for session encryption
- **AUTHENT_JWT_SECRET** (REQUIRED): Strong random string for JWT tokens
- **PATH_BOOKS**: Path to your Calibre library
- **PATH_MY_CALIBRE**: Path for cache storage
- Google/Facebook OAuth credentials (optional)

You can generate secure secrets with:
```bash
openssl rand -base64 32
```

4. Start the application (2 terminals)

```bash
# Terminal 1: API NestJS
npm run start:api

# Terminal 2: Frontend Angular (avec proxy /api)
npm run start:frontend
```

## 🔧 Configuration

### Required Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `SESSION_SECRET` | Secret for session encryption (REQUIRED) | `your-random-secret-32-chars` |
| `AUTHENT_JWT_SECRET` | Secret for JWT token signing (REQUIRED) | `your-jwt-secret-32-chars` |
| `PORT` | Server port | `3333` |
| `PATH_BOOKS` | Path to Calibre library | `/path/to/calibre/library` |
| `PATH_MY_CALIBRE` | Cache directory | `/path/to/cache` |
| `LOG_LEVEL` | Logging level | `LOG`, `DEBUG`, `VERBOSE` |

### Optional Environment Variables (background jobs)

| Variable | Description | Default |
|----------|-------------|---------|
| `CRON_CACHE_RECURRING` | Cron of the JSON cache refresh (rebuilt only when `metadata.db` changed) | `0 */10 * * * *` (every 10 min) |
| `CRON_Thumbnail_RECURRING` | Cron of the thumbnails/sprites job. Each run only stats `metadata.db`: a full pass (one read of the library, then thumbnails and sprites) happens only when the Calibre database changed, and at least once an hour anyway (e.g. to rebuild deleted cache files). A cover that cannot be resized is logged and skipped. | `*/1 * * * *` (every minute) |
| `SHARP_CONCURRENCY` | Threads libvips may use per image (sharp). libvips otherwise uses one thread per CPU core of the *node*, ignoring the container CPU limit | `1` |
| `SHARP_CACHE_MEMORY_MB` | Memory of the libvips operation cache, in MB (`0` disables it; no file handle is ever cached) | `16` |

The Docker image also sets `MALLOC_ARENA_MAX=2` (limits glibc memory fragmentation caused by the libvips threads, as recommended by sharp) and `LOG_LEVEL=LOG`; both can be overridden in the deployment (e.g. `LOG_LEVEL=DEBUG` to troubleshoot).

**HTTP error logging** (global `HttpExceptionFilter`): `5xx` errors are logged at `error` level with their stack trace; `404` (mostly bots probing paths such as `/.env` or `/.git/config`) at `debug` level, so they only show with `LOG_LEVEL=DEBUG`; other `4xx` as a single `warn` line without stack trace. Sensitive query parameters (`id_token`, `access_token`, `refresh_token`, `token`, `code`, `password`, `secret`) are replaced by `[REDACTED]` in the logs, and a rejected Google ID token is logged without its decoded payload (name, email).

`GET /api/health` answers with the status of each dependency: `calibreStatus`, `cacheStatus` and `mongoStatus` (`OK` or `KO : <reason>`). The API keeps running while MongoDB is unreachable (user-related requests fail until it is back, the connection is retried automatically).

The API never stores a session for requests that don't use one (authentication is JWT-based): probes and anonymous clients no longer accumulate sessions in memory.

### Optional Environment Variables (OAuth)

| Variable | Description |
|----------|-------------|
| `AUTHENT_GOOGLE_CLIENT_ID` | Google OAuth Client ID |
| `AUTHENT_GOOGLE_CLIENT_SECRET` | Google OAuth Client Secret |
| `AUTHENT_FACEBOOK_APP_ID` | Facebook App ID |
| `AUTHENT_FACEBOOK_APP_SECRET` | Facebook App Secret |

### Security Best Practices

⚠️ **Never commit your `.env` file to version control!**

- Use strong, randomly generated secrets for `SESSION_SECRET` and `AUTHENT_JWT_SECRET`
- Rotate secrets regularly in production
- Use different secrets for development and production environments
- Store production secrets securely (e.g., using secret management tools)

## 📚 Book formats

Which Calibre formats can be downloaded, and which ones Amazon accepts for
Send-to-Kindle, is described in a single registry shared by the API and the
frontend: `libs/api-interfaces/src/lib/book-format.ts`.

| Format | Extension | Content-Type | Priority | Send to Kindle |
|---|---|---|---|---|
| EPUB | `.epub` | `application/epub+zip` | 1 | yes |
| PDF | `.pdf` | `application/pdf` | 2 | yes |
| MOBI | `.mobi` | `application/x-mobipocket-ebook` | 3 | no (dropped by Amazon in 2023) |

The priority decides which single format is used when the user does not pick
one: the quick download button of a list card, and the file mailed to a Kindle.

Downloads go through `GET /api/book/:id/download/:format` (`:format` is the
extension above, case-insensitive), after a temporary token has been obtained
from `GET /api/book/:id/:format/url`. The older `/api/book/:id/epub` and
`/api/book/:id/mobi` routes are kept as aliases so URLs already cached by the
service worker keep working.

**Adding a format** means adding one entry to `BOOK_FORMATS` plus its
`labelKey` in `apps/frontend/src/assets/i18n/{fr,en}.json`. Nothing else
enumerates formats: the API route, the book page, the list card and the Kindle
selection all read the registry.

## 🧪 Testing

### Unit Tests

Run backend unit tests (using Jest):

```bash
# Run all tests
npx nx test api

# Run specific test file
npx nx test api --testPathPattern=health

# Run tests in watch mode
npx nx test api --watch
```

### E2E Tests (Playwright)

Full-stack integration tests that run in a real browser, against the real
API and frontend dev servers:

```bash
npm run e2e:playwright
```

**What E2E tests cover:**

- ✅ Application loading, rendering, and responsive design (mobile, tablet, desktop)
- ✅ Backend API health checks (`/api/health`, `/api/version`)
- ✅ Authentication (login, roles, protected routes)
- ✅ Books, series, authors, and tags browsing, search, filtering, and sorting
- ✅ Book ratings

No MongoDB instance is required to run this suite, anywhere: the API's
`mongodb` driver is swapped for a small in-memory stub pre-seeded with test
users (see `apps/frontend-e2e-playwright/README.md` for details). This is
the only e2e suite in this workspace — it replaced an earlier Cypress suite
that needed a real local MongoDB.

### Running Tests in CI/CD

```bash
# Run all tests (frontend + backend)
npm run test

# Run all tests with a coverage report (frontend + backend)
npm run test:coverage
```

