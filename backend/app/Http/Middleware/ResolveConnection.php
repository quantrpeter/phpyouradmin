<?php

namespace App\Http\Middleware;

use App\Services\ConnectionManager;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reads the X-Connection token from the request, loads the credentials into the
 * shared ConnectionManager, and rejects the request if the token is missing or
 * invalid.
 */
class ResolveConnection
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->header('X-Connection');

        if (! $token) {
            return response()->json([
                'message' => 'Not connected. Please log in to a MySQL server.',
            ], 401);
        }

        try {
            $this->manager->useToken($token);
        } catch (\Throwable $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 401);
        }

        return $next($request);
    }
}
