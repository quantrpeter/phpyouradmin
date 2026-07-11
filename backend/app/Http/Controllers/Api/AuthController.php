<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

class AuthController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Validate MySQL credentials and, on success, return an encrypted token the
     * client stores and sends back via the X-Connection header.
     */
    public function connect(Request $request): JsonResponse
    {
        $data = $request->validate([
            'host' => ['required', 'string'],
            'port' => ['nullable', 'integer', 'min:1', 'max:65535'],
            'username' => ['required', 'string'],
            'password' => ['nullable', 'string'],
            'database' => ['nullable', 'string'],
        ]);

        $credentials = [
            'host' => $data['host'],
            'port' => (int) ($data['port'] ?? 3306),
            'username' => $data['username'],
            'password' => $data['password'] ?? '',
            'database' => $data['database'] ?? null,
        ];

        if (! $this->hostIsAllowed($credentials['host'])) {
            return response()->json([
                'message' => 'Connections to this host are not permitted.',
            ], 403);
        }

        // Short lockout after repeated failed attempts against the same
        // host+username from the same IP, on top of the route throttle.
        $failureKey = 'connect-failures:'.sha1(implode('|', [
            $request->ip(),
            strtolower($credentials['host']),
            $credentials['username'],
        ]));

        if (RateLimiter::tooManyAttempts($failureKey, 50)) {
            return response()->json([
                'message' => 'Too many failed connection attempts. Try again in '.RateLimiter::availableIn($failureKey).' seconds.',
            ], 429);
        }

        try {
            $this->manager->useCredentials($credentials)->test();
        } catch (\Throwable $e) {
            RateLimiter::hit($failureKey, 300);

            return response()->json([
                'message' => 'Could not connect: '.($e->getPrevious()?->getMessage() ?? $e->getMessage()),
            ], 401);
        }

        RateLimiter::clear($failureKey);

        $version = $this->manager->connection()->select('SELECT VERSION() AS v')[0]->v ?? null;

        return response()->json([
            'token' => ConnectionManager::issueToken($credentials),
            'server' => [
                'host' => $credentials['host'],
                'port' => $credentials['port'],
                'username' => $credentials['username'],
                'version' => $version,
            ],
        ]);
    }

    /**
     * Stateless logout: the client simply discards its token. This endpoint
     * exists so the frontend has a clear action and future revocation hook.
     */
    public function disconnect(): JsonResponse
    {
        return response()->json(['message' => 'Disconnected.']);
    }

    /**
     * An empty allow-list (the default) permits any host; set
     * PORTAL_ALLOWED_MYSQL_HOSTS to restrict targets in production.
     */
    protected function hostIsAllowed(string $host): bool
    {
        $allowed = config('portal.allowed_hosts', []);

        if ($allowed === []) {
            return true;
        }

        return in_array(strtolower($host), array_map('strtolower', $allowed), true);
    }
}
