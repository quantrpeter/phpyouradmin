FROM node:24-bookworm-slim AS frontend

WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
ENV BUILD_STATIC=1
ENV NEXT_PUBLIC_API_URL=/api
RUN npm run build
RUN npm run embed

FROM composer:2 AS backend-vendor

WORKDIR /app/backend

COPY backend/composer.json backend/composer.lock ./
RUN composer install \
    --no-dev \
    --no-interaction \
    --prefer-dist \
    --no-scripts \
    --no-autoloader

COPY backend/ ./
RUN composer dump-autoload --optimize --no-dev \
    && php artisan package:discover --ansi

FROM php:8.4-apache-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libicu-dev \
        libonig-dev \
        libsqlite3-dev \
        libzip-dev \
        unzip \
    && docker-php-ext-install \
        intl \
        mbstring \
        opcache \
        pdo_mysql \
        pdo_sqlite \
        zip \
    && a2enmod headers rewrite \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /var/www/html

COPY docker/apache/000-default.conf /etc/apache2/sites-available/000-default.conf
COPY --from=backend-vendor /app/backend/ ./
#COPY --from=frontend /app/frontend/out/ ./public/
COPY docker/app/entrypoint.sh /usr/local/bin/phpyouradmin-entrypoint

RUN chmod +x /usr/local/bin/phpyouradmin-entrypoint \
    && mkdir -p \
        bootstrap/cache \
        database \
        storage/framework/cache/data \
        storage/framework/sessions \
        storage/framework/testing \
        storage/framework/views \
        storage/logs \
    && touch database/database.sqlite \
    && chown -R www-data:www-data bootstrap/cache database storage

ENV APP_NAME=phpYourAdmin \
    APP_ENV=production \
    APP_DEBUG=false \
    APP_URL=http://localhost:8003 \
    FRONTEND_URL=http://localhost:8003 \
    LOG_CHANNEL=stderr \
    CACHE_STORE=file \
    SESSION_DRIVER=file \
    QUEUE_CONNECTION=sync \
    DB_CONNECTION=sqlite \
    DB_DATABASE=/var/www/html/database/database.sqlite \
    PORTAL_ALLOWED_MYSQL_HOSTS=mysql

ENTRYPOINT ["phpyouradmin-entrypoint"]
CMD ["apache2-foreground"]