<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;

/**
 * Serves the statically exported Next.js frontend when it has been embedded
 * into public/ (`npm run embed` in frontend/). Falls back to the API landing
 * page when no export is present.
 */
class FrontendController extends Controller
{
    public function __invoke(Request $request)
    {
        $path = trim($request->path(), '/');

        // Never swallow unknown API routes with the SPA fallback.
        if ($path === 'api' || str_starts_with($path, 'api/')) {
            abort(404);
        }

        // $path feeds into public_path(); refuse traversal outright.
        if (str_contains($path, '..')) {
            abort(404);
        }

        if ($path !== '' && ($file = $this->find($path)) !== null) {
            return response()->file($file);
        }

        // Root, or an SPA client-side route: serve the exported index.
        if (($index = $this->find('index')) !== null) {
            return response()->file($index);
        }

        return $path === '' ? view('welcome') : abort(404);
    }

    /**
     * Static export emits either "page.html" or "page/index.html" depending
     * on the trailingSlash setting; accept both.
     */
    private function find(string $page): ?string
    {
        foreach (["{$page}.html", "{$page}/index.html"] as $candidate) {
            $file = public_path($candidate);
            if (is_file($file)) {
                return $file;
            }
        }

        return null;
    }
}
