<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('query_history', function (Blueprint $table) {
            $table->id();
            // Which MySQL server + account ran the query (history is scoped to it).
            $table->string('server_host');
            $table->unsignedInteger('server_port')->default(3306);
            $table->string('username');
            $table->string('database')->nullable();
            $table->text('sql');
            // sha256 of database + sql, used to dedupe re-runs of the same query.
            $table->char('sql_hash', 64);
            $table->timestamp('created_at');

            $table->index(['server_host', 'server_port', 'username']);
            $table->index('sql_hash');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('query_history');
    }
};
