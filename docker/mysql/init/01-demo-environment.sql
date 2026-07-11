CREATE DATABASE IF NOT EXISTS `demo` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS `readonly_reporting` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS `readonly_archive` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `demo`.`customers` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(190) NOT NULL,
    `status` ENUM('active', 'paused') NOT NULL DEFAULT 'active',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `customers_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `demo`.`orders` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `total` DECIMAL(10, 2) NOT NULL,
    `status` ENUM('draft', 'paid', 'shipped') NOT NULL DEFAULT 'draft',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `orders_customer_id_index` (`customer_id`),
    CONSTRAINT `orders_customer_id_foreign` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `readonly_reporting`.`monthly_revenue` (
    `month` DATE NOT NULL,
    `gross_revenue` DECIMAL(12, 2) NOT NULL,
    `order_count` INT UNSIGNED NOT NULL,
    PRIMARY KEY (`month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `readonly_archive`.`legacy_customers` (
    `legacy_id` BIGINT UNSIGNED NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `last_order_at` DATE NULL,
    PRIMARY KEY (`legacy_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `demo`.`customers` (`id`, `name`, `email`, `status`) VALUES
    (1, 'Ada Lovelace', 'ada@example.test', 'active'),
    (2, 'Grace Hopper', 'grace@example.test', 'active'),
    (3, 'Katherine Johnson', 'katherine@example.test', 'paused')
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `email` = VALUES(`email`),
    `status` = VALUES(`status`);

INSERT INTO `demo`.`orders` (`id`, `customer_id`, `total`, `status`) VALUES
    (1, 1, 149.50, 'paid'),
    (2, 2, 89.99, 'shipped'),
    (3, 1, 39.00, 'draft')
ON DUPLICATE KEY UPDATE
    `customer_id` = VALUES(`customer_id`),
    `total` = VALUES(`total`),
    `status` = VALUES(`status`);

INSERT INTO `readonly_reporting`.`monthly_revenue` (`month`, `gross_revenue`, `order_count`) VALUES
    ('2026-04-01', 14320.75, 182),
    ('2026-05-01', 15880.10, 204),
    ('2026-06-01', 17242.35, 219)
ON DUPLICATE KEY UPDATE
    `gross_revenue` = VALUES(`gross_revenue`),
    `order_count` = VALUES(`order_count`);

INSERT INTO `readonly_archive`.`legacy_customers` (`legacy_id`, `name`, `last_order_at`) VALUES
    (9001, 'Northwind Traders', '2025-11-18'),
    (9002, 'Contoso Retail', '2026-01-09')
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `last_order_at` = VALUES(`last_order_at`);

CREATE USER IF NOT EXISTS 'demo'@'%' IDENTIFIED BY 'demo';
GRANT SELECT, SHOW VIEW ON *.* TO 'demo'@'%';
GRANT ALL PRIVILEGES ON `demo`.* TO 'demo'@'%';
FLUSH PRIVILEGES;