<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">

        <title>{{ config('app.name', 'Laravel') }}</title>

        <style>
            :root {
                --bg: #f6f7f9;
                --bg-accent: radial-gradient(ellipse 80% 60% at 50% -10%, rgba(59, 130, 246, 0.10), transparent);
                --surface: #ffffff;
                --border: #e4e6eb;
                --text: #1a1d23;
                --text-muted: #6b7280;
                --accent: #2563eb;
                --accent-soft: rgba(37, 99, 235, 0.08);
                --code-bg: #f1f3f6;
                --ok: #16a34a;
                --shadow: 0 1px 2px rgba(16, 24, 40, 0.04), 0 8px 24px rgba(16, 24, 40, 0.06);
            }

            @media (prefers-color-scheme: dark) {
                :root {
                    --bg: #0b0d10;
                    --bg-accent: radial-gradient(ellipse 80% 60% at 50% -10%, rgba(59, 130, 246, 0.12), transparent);
                    --surface: #14171c;
                    --border: #262b33;
                    --text: #e7e9ec;
                    --text-muted: #9aa1ab;
                    --accent: #60a5fa;
                    --accent-soft: rgba(96, 165, 250, 0.10);
                    --code-bg: #1c2027;
                    --ok: #4ade80;
                    --shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.35);
                }
            }

            * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }

            body {
                font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                background: var(--bg);
                background-image: var(--bg-accent);
                background-repeat: no-repeat;
                color: var(--text);
                min-height: 100vh;
                display: flex;
                flex-direction: column;
                align-items: center;
                padding: 1.5rem;
                -webkit-font-smoothing: antialiased;
                line-height: 1.6;
            }

            code {
                font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
                font-size: 0.85em;
                background: var(--code-bg);
                border: 1px solid var(--border);
                border-radius: 6px;
                padding: 0.1rem 0.4rem;
            }

            header {
                width: 100%;
                max-width: 44rem;
                display: flex;
                justify-content: flex-end;
                gap: 0.75rem;
                margin-bottom: 2rem;
                font-size: 0.875rem;
            }

            header a {
                color: var(--text);
                text-decoration: none;
                padding: 0.35rem 1rem;
                border: 1px solid transparent;
                border-radius: 8px;
                transition: border-color 0.15s ease;
            }

            header a:hover {
                border-color: var(--border);
            }

            header a.outlined {
                border-color: var(--border);
            }

            main {
                width: 100%;
                max-width: 44rem;
                margin: auto 0;
                text-align: center;
            }

            .badge {
                display: inline-flex;
                align-items: center;
                gap: 0.45rem;
                font-size: 0.8rem;
                font-weight: 500;
                color: var(--accent);
                background: var(--accent-soft);
                border-radius: 999px;
                padding: 0.3rem 0.9rem;
                margin-bottom: 1.25rem;
            }

            .badge .dot {
                width: 0.5rem;
                height: 0.5rem;
                border-radius: 50%;
                background: var(--ok);
            }

            h1 {
                font-size: clamp(2.2rem, 6vw, 3.25rem);
                font-weight: 700;
                letter-spacing: -0.03em;
                line-height: 1.1;
                margin-bottom: 1rem;
            }

            .tagline {
                font-size: 1.05rem;
                color: var(--text-muted);
                max-width: 36rem;
                margin: 0 auto 2.5rem;
            }

            .card {
                background: var(--surface);
                border: 1px solid var(--border);
                border-radius: 14px;
                box-shadow: var(--shadow);
                padding: 1.5rem 1.75rem;
                text-align: left;
            }

            .card h2 {
                font-size: 0.8rem;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.08em;
                color: var(--text-muted);
                margin-bottom: 1rem;
            }

            .endpoints {
                list-style: none;
                display: flex;
                flex-direction: column;
            }

            .endpoints li {
                display: flex;
                align-items: baseline;
                gap: 0.75rem;
                padding: 0.55rem 0;
                border-top: 1px solid var(--border);
                font-size: 0.9rem;
            }

            .endpoints li:first-child {
                border-top: none;
            }

            .endpoints .method {
                font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
                font-size: 0.72rem;
                font-weight: 600;
                min-width: 3.2rem;
                text-align: center;
                padding: 0.1rem 0;
                border-radius: 6px;
                color: var(--accent);
                background: var(--accent-soft);
            }

            .endpoints .desc {
                color: var(--text-muted);
                margin-left: auto;
                font-size: 0.82rem;
                text-align: right;
            }

            .hint {
                margin-top: 1.25rem;
                font-size: 0.85rem;
                color: var(--text-muted);
            }

            footer {
                width: 100%;
                max-width: 44rem;
                margin-top: 2.5rem;
                text-align: center;
                font-size: 0.8rem;
                color: var(--text-muted);
            }

            @media (max-width: 560px) {
                .endpoints .desc {
                    display: none;
                }
            }
        </style>
    </head>
    <body>
        <header>
            @if (Route::has('login'))
                <nav style="display: flex; gap: 0.75rem;">
                    @auth
                        <a href="{{ url('/dashboard') }}" class="outlined">Dashboard</a>
                    @else
                        <a href="{{ route('login') }}">Log in</a>

                        @if (Route::has('register'))
                            <a href="{{ route('register') }}" class="outlined">Register</a>
                        @endif
                    @endauth
                </nav>
            @endif
        </header>

        <main>
            <div class="badge"><span class="dot"></span> API backend &mdash; up and running</div>

            <h1>{{ config('app.name') }}</h1>

            <p class="tagline">
                A web-based MySQL administration portal. This Laravel service is the
                API-only backend &mdash; connect through the Next.js frontend, which talks
                to the REST API under <code>/api</code> using a stateless, encrypted
                connection token.
            </p>

            <div class="card">
                <h2>API at a glance</h2>
                <ul class="endpoints">
                    <li>
                        <span class="method">POST</span>
                        <code>/api/auth/connect</code>
                        <span class="desc">Validate MySQL credentials, get a token</span>
                    </li>
                    <li>
                        <span class="method">GET</span>
                        <code>/api/server/overview</code>
                        <span class="desc">Server version, user, databases</span>
                    </li>
                    <li>
                        <span class="method">GET</span>
                        <code>/api/databases/{database}</code>
                        <span class="desc">Tables with rows, engine, size</span>
                    </li>
                    <li>
                        <span class="method">GET</span>
                        <code>/api/databases/{database}/tables/{table}/rows</code>
                        <span class="desc">Browse &amp; edit rows</span>
                    </li>
                    <li>
                        <span class="method">POST</span>
                        <code>/api/query</code>
                        <span class="desc">Run arbitrary SQL</span>
                    </li>
                </ul>
                <p class="hint">
                    All routes except <code>auth/*</code> require an <code>X-Connection</code>
                    token header. See the project README for the full endpoint list.
                </p>
            </div>
        </main>

        <footer>
            {{ config('app.name') }} &mdash; MySQL administration in your browser
        </footer>
    </body>
</html>
