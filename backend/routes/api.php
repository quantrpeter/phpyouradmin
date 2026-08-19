<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DatabaseController;
use App\Http\Controllers\Api\ExportController;
use App\Http\Controllers\Api\QueryController;
use App\Http\Controllers\Api\RowController;
use App\Http\Controllers\Api\ServerController;
use App\Http\Controllers\Api\StatusController;
use App\Http\Controllers\Api\StructureController;
use App\Http\Controllers\Api\TableController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

// Establish or tear down a connection. connect() returns an encrypted token.
// Throttled like a login endpoint (see RateLimiter::for('connect') in AppServiceProvider).
Route::post('auth/connect', [AuthController::class, 'connect'])->middleware('throttle:connect');
Route::post('auth/disconnect', [AuthController::class, 'disconnect']);

// Everything below requires a valid X-Connection token.
Route::middleware('connection')->group(function () {
    Route::get('server/overview', [ServerController::class, 'overview']);

    // Status: summary, live counters, all status variables, process list.
    Route::get('server/status', [StatusController::class, 'status']);
    Route::get('server/status-variables', [StatusController::class, 'variables']);
    Route::get('server/metrics', [StatusController::class, 'metrics']);
    Route::get('server/processes', [StatusController::class, 'processes']);
    Route::delete('server/processes/{id}', [StatusController::class, 'kill'])
        ->whereNumber('id');

    // User account management.
    Route::get('users', [UserController::class, 'index']);
    Route::get('users/privileges', [UserController::class, 'privileges']);
    Route::get('users/grants', [UserController::class, 'grants']);
    Route::get('users/database-privileges', [UserController::class, 'databasePrivileges']);
    Route::put('users/database-privileges', [UserController::class, 'setDatabasePrivileges']);
    Route::post('users', [UserController::class, 'store']);
    Route::put('users/password', [UserController::class, 'setPassword']);
    Route::delete('users', [UserController::class, 'destroy']);

    Route::get('databases', [DatabaseController::class, 'index']);
    Route::post('databases', [DatabaseController::class, 'store']);
    Route::get('databases/{database}', [DatabaseController::class, 'show']);
    Route::get('databases/{database}/schema', [DatabaseController::class, 'schema']);
    Route::post('databases/{database}/analyze', [DatabaseController::class, 'analyze']);
    Route::delete('databases/{database}', [DatabaseController::class, 'destroy']);
    Route::post('databases/rename', [DatabaseController::class, 'rename']);
    Route::post('databases/copy', [DatabaseController::class, 'copy']);
    Route::post('databases/collation', [DatabaseController::class, 'alterCollation']);

    // Tables within a database.
    Route::post('databases/{database}/tables', [TableController::class, 'store']);
    Route::delete('databases/{database}/tables/{table}', [TableController::class, 'destroy']);
    Route::post('databases/{database}/tables/{table}/truncate', [TableController::class, 'truncate']);
    Route::post('databases/{database}/tables/{table}/analyze', [TableController::class, 'analyze']);

    // Structure (columns + indexes).
    Route::get('databases/{database}/tables/{table}/structure', [StructureController::class, 'show']);

    // Rows: browse, insert, update (by pk), delete (by pk).
    Route::get('databases/{database}/tables/{table}/rows', [RowController::class, 'index']);
    Route::post('databases/{database}/tables/{table}/rows', [RowController::class, 'store']);
    Route::put('databases/{database}/tables/{table}/rows', [RowController::class, 'update']);
    Route::delete('databases/{database}/tables/{table}/rows', [RowController::class, 'destroy']);

    // Export a table as SQL or CSV.
    Route::get('databases/{database}/tables/{table}/export', [ExportController::class, 'table']);

    // Arbitrary SQL console.
    Route::post('query', [QueryController::class, 'run']);

    // Saved query history (per connected server account).
    Route::get('query/history', [QueryController::class, 'history']);
    Route::delete('query/history', [QueryController::class, 'deleteHistory']);
});
