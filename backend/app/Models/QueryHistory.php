<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class QueryHistory extends Model
{
    protected $table = 'query_history';

    public $timestamps = false;

    protected $fillable = [
        'server_host',
        'server_port',
        'username',
        'database',
        'sql',
        'sql_hash',
        'created_at',
    ];

    protected $casts = [
        'created_at' => 'datetime',
    ];
}
