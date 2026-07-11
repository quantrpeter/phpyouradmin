<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Allowed MySQL Hosts
    |--------------------------------------------------------------------------
    |
    | Comma-separated list of MySQL hosts users may connect to through the
    | portal. When empty (the default), any host is allowed, which is fine
    | for local development but should be locked down in any deployment
    | reachable by untrusted clients, since the connect endpoint can
    | otherwise be pointed at arbitrary hosts (SSRF / outbound brute-force).
    |
    | Example: PORTAL_ALLOWED_MYSQL_HOSTS="127.0.0.1,db.internal.example.com"
    |
    */

    'allowed_hosts' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('PORTAL_ALLOWED_MYSQL_HOSTS', ''))
    ))),

];
