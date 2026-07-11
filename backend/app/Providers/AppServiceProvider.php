<?php

namespace App\Providers;

use App\Services\ConnectionManager;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Shared across the middleware and controllers within a single request
        // so credentials resolved from the token are reused.
        $this->app->singleton(ConnectionManager::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // The connect endpoint is effectively a login form for arbitrary MySQL
        // servers, so throttle it like one: per client IP, and tighter per
        // IP + target host + username to slow credential stuffing.
        RateLimiter::for('connect', function (Request $request) {
            $target = strtolower((string) $request->input('host')).'|'.(string) $request->input('username');

            return [
                Limit::perMinute(50)->by('connect:ip:'.$request->ip()),
                Limit::perMinute(30)->by('connect:target:'.sha1($request->ip().'|'.$target)),
            ];
        });
    }
}
