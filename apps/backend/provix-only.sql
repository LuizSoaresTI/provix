SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS=0;
SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';
CREATE DATABASE IF NOT EXISTS `provix_core` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `provix_core`;

-- --------------------------------------------------------

--
-- Estrutura para tabela `audit_logs`
--

CREATE TABLE `audit_logs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `user_id` char(36) DEFAULT NULL,
  `provider_id` char(36) DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `entity` varchar(80) DEFAULT NULL,
  `entity_id` char(36) DEFAULT NULL,
  `old_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`old_data`)),
  `new_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`new_data`)),
  `ip_address` varchar(45) DEFAULT NULL,
  `user_agent` varchar(300) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `bank_accounts`
--

CREATE TABLE `bank_accounts` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `bank_name` varchar(100) NOT NULL,
  `bank_code` varchar(10) DEFAULT NULL,
  `agency` varchar(20) DEFAULT NULL,
  `account_number` varchar(30) DEFAULT NULL,
  `account_type` enum('checking','savings') NOT NULL DEFAULT 'checking',
  `pix_key` varchar(200) DEFAULT NULL,
  `pix_key_type` enum('cpf','cnpj','email','phone','random') DEFAULT NULL,
  `gateway` enum('asaas','pagbank','mercadopago','pagseguro','iugu','gerencianet','manual') DEFAULT NULL,
  `gateway_api_key` varchar(500) DEFAULT NULL,
  `gateway_account_id` varchar(200) DEFAULT NULL,
  `gateway_webhook_url` varchar(500) DEFAULT NULL,
  `boleto_instructions` text DEFAULT NULL,
  `fine_percent` decimal(5,2) NOT NULL DEFAULT 2.00,
  `interest_percent` decimal(5,2) NOT NULL DEFAULT 1.00,
  `is_default` tinyint(1) NOT NULL DEFAULT 0,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `clients`
--

CREATE TABLE `clients` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `isp_plan_id` char(36) NOT NULL,
  `type` enum('individual','company') NOT NULL DEFAULT 'individual',
  `name` varchar(150) NOT NULL,
  `cpf_cnpj` varchar(20) NOT NULL,
  `rg` varchar(30) DEFAULT NULL,
  `birth_date` date DEFAULT NULL,
  `zip_code` varchar(10) NOT NULL,
  `street` varchar(200) NOT NULL,
  `number` varchar(20) NOT NULL,
  `complement` varchar(100) DEFAULT NULL,
  `neighborhood` varchar(100) NOT NULL,
  `city` varchar(100) NOT NULL,
  `state` char(2) NOT NULL,
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `email` varchar(180) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `whatsapp` varchar(20) DEFAULT NULL,
  `contract_number` varchar(50) DEFAULT NULL,
  `contract_start` date NOT NULL,
  `contract_end` date DEFAULT NULL,
  `due_day` tinyint(4) NOT NULL DEFAULT 10,
  `pppoe_username` varchar(80) DEFAULT NULL,
  `pppoe_password` varchar(80) DEFAULT NULL,
  `status` enum('active','suspended','cancelled','blocked') NOT NULL DEFAULT 'active',
  `suspension_reason` varchar(200) DEFAULT NULL,
  `blocked_at` datetime DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by` char(36) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `client_contacts`
--

CREATE TABLE `client_contacts` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `client_id` char(36) NOT NULL,
  `name` varchar(150) NOT NULL,
  `relationship` varchar(60) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `whatsapp` varchar(20) DEFAULT NULL,
  `email` varchar(180) DEFAULT NULL,
  `is_primary` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `invoices`
--

CREATE TABLE `invoices` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `client_id` char(36) NOT NULL,
  `isp_plan_id` char(36) NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `discount` decimal(10,2) NOT NULL DEFAULT 0.00,
  `fine` decimal(10,2) NOT NULL DEFAULT 0.00,
  `interest` decimal(10,2) NOT NULL DEFAULT 0.00,
  `total` decimal(10,2) NOT NULL,
  `reference_month` char(7) NOT NULL,
  `due_date` date NOT NULL,
  `paid_at` datetime DEFAULT NULL,
  `payment_method` enum('pix','boleto','credit_card','cash','transfer','other') DEFAULT NULL,
  `payment_gateway` varchar(60) DEFAULT NULL,
  `gateway_invoice_id` varchar(200) DEFAULT NULL,
  `gateway_url` varchar(500) DEFAULT NULL,
  `pix_qrcode` text DEFAULT NULL,
  `pix_copy_paste` text DEFAULT NULL,
  `barcode` varchar(100) DEFAULT NULL,
  `status` enum('pending','paid','overdue','cancelled','refunded') NOT NULL DEFAULT 'pending',
  `bank_account_id` char(36) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by` char(36) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `ip_pools`
--

CREATE TABLE `ip_pools` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `network` varchar(50) NOT NULL,
  `gateway` varchar(45) DEFAULT NULL,
  `dns_primary` varchar(45) DEFAULT NULL,
  `dns_secondary` varchar(45) DEFAULT NULL,
  `type` enum('cgnat','public','private') NOT NULL DEFAULT 'cgnat',
  `nas_id` char(36) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `isp_audit_logs`
--

CREATE TABLE `isp_audit_logs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `user_id` char(36) DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `entity` varchar(80) DEFAULT NULL,
  `entity_id` char(36) DEFAULT NULL,
  `old_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`old_data`)),
  `new_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`new_data`)),
  `ip_address` varchar(45) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `isp_plans`
--

CREATE TABLE `isp_plans` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `slug` varchar(100) NOT NULL,
  `description` text DEFAULT NULL,
  `download_mbps` int(11) NOT NULL,
  `upload_mbps` int(11) NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `due_day` tinyint(4) NOT NULL DEFAULT 10,
  `fidelity_months` tinyint(4) NOT NULL DEFAULT 0,
  `technology` enum('fiber','radio','cable','satellite','other') NOT NULL DEFAULT 'fiber',
  `radius_profile` varchar(80) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `isp_settings`
--

CREATE TABLE `isp_settings` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `company_name` varchar(150) NOT NULL,
  `cnpj` varchar(20) DEFAULT NULL,
  `logo_url` varchar(500) DEFAULT NULL,
  `default_due_day` tinyint(4) NOT NULL DEFAULT 10,
  `fine_percent` decimal(5,2) NOT NULL DEFAULT 2.00,
  `interest_percent` decimal(5,2) NOT NULL DEFAULT 1.00,
  `radius_host` varchar(200) DEFAULT NULL,
  `radius_port` int(11) NOT NULL DEFAULT 1812,
  `radius_secret` varchar(100) DEFAULT NULL,
  `notify_invoice_days_before` tinyint(4) NOT NULL DEFAULT 3,
  `notify_overdue` tinyint(1) NOT NULL DEFAULT 1,
  `notify_suspension` tinyint(1) NOT NULL DEFAULT 1,
  `whatsapp_api_url` varchar(300) DEFAULT NULL,
  `whatsapp_api_token` varchar(500) DEFAULT NULL,
  `smtp_host` varchar(200) DEFAULT NULL,
  `smtp_port` int(11) DEFAULT NULL,
  `smtp_user` varchar(180) DEFAULT NULL,
  `smtp_password` varchar(255) DEFAULT NULL,
  `smtp_from_name` varchar(100) DEFAULT NULL,
  `smtp_from_email` varchar(180) DEFAULT NULL,
  `auto_suspend_days` int(11) NOT NULL DEFAULT 5,
  `auto_cancel_days` int(11) NOT NULL DEFAULT 90,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `isp_users`
--

CREATE TABLE `isp_users` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(120) NOT NULL,
  `email` varchar(180) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('admin','operator','financial','support') NOT NULL DEFAULT 'operator',
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `avatar_url` varchar(500) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `permissions` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`permissions`)),
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `network_devices`
--

CREATE TABLE `network_devices` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `type` enum('mikrotik','huawei_olt','fiberhome_olt','datacom_olt','cisco','other') NOT NULL,
  `host` varchar(200) NOT NULL,
  `port` int(11) NOT NULL DEFAULT 8728,
  `api_port` int(11) DEFAULT NULL,
  `ssh_port` int(11) NOT NULL DEFAULT 22,
  `snmp_port` int(11) NOT NULL DEFAULT 161,
  `username` varchar(80) NOT NULL,
  `password` varchar(255) NOT NULL,
  `snmp_community` varchar(80) DEFAULT NULL,
  `nas_identifier` varchar(100) DEFAULT NULL,
  `nas_secret` varchar(100) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `last_seen_at` datetime DEFAULT NULL,
  `status` enum('online','offline','unknown') NOT NULL DEFAULT 'unknown',
  `location` varchar(200) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `notifications`
--

CREATE TABLE `notifications` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `client_id` char(36) DEFAULT NULL,
  `invoice_id` char(36) DEFAULT NULL,
  `type` enum('invoice_due','invoice_overdue','suspension_warning','suspended','reactivated','payment_confirmed','custom') NOT NULL,
  `channel` enum('whatsapp','email','sms','push') NOT NULL,
  `recipient` varchar(200) NOT NULL,
  `message` text NOT NULL,
  `status` enum('pending','sent','failed','delivered') NOT NULL DEFAULT 'pending',
  `sent_at` datetime DEFAULT NULL,
  `error_message` varchar(500) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `pppoe_sessions`
--

CREATE TABLE `pppoe_sessions` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `client_id` char(36) DEFAULT NULL,
  `username` varchar(80) NOT NULL,
  `nas_id` char(36) DEFAULT NULL,
  `nas_ip` varchar(45) DEFAULT NULL,
  `framed_ip` varchar(45) DEFAULT NULL,
  `session_id` varchar(100) DEFAULT NULL,
  `started_at` datetime NOT NULL,
  `ended_at` datetime DEFAULT NULL,
  `bytes_in` bigint(20) UNSIGNED NOT NULL DEFAULT 0,
  `bytes_out` bigint(20) UNSIGNED NOT NULL DEFAULT 0,
  `terminate_cause` varchar(60) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `providers`
--

CREATE TABLE `providers` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `saas_plan_id` char(36) NOT NULL,
  `company_name` varchar(150) NOT NULL,
  `trade_name` varchar(150) DEFAULT NULL,
  `cnpj` varchar(20) NOT NULL,
  `slug` varchar(80) NOT NULL,
  `zip_code` varchar(10) DEFAULT NULL,
  `street` varchar(200) DEFAULT NULL,
  `number` varchar(20) DEFAULT NULL,
  `complement` varchar(100) DEFAULT NULL,
  `neighborhood` varchar(100) DEFAULT NULL,
  `city` varchar(100) DEFAULT NULL,
  `state` char(2) DEFAULT NULL,
  `email` varchar(180) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `whatsapp` varchar(20) DEFAULT NULL,
  `website` varchar(300) DEFAULT NULL,
  `db_schema` varchar(80) NOT NULL,
  `status` enum('trial','active','suspended','cancelled') NOT NULL DEFAULT 'trial',
  `trial_ends_at` datetime DEFAULT NULL,
  `contract_starts_at` datetime DEFAULT NULL,
  `contract_ends_at` datetime DEFAULT NULL,
  `logo_url` varchar(500) DEFAULT NULL,
  `timezone` varchar(60) NOT NULL DEFAULT 'America/Fortaleza',
  `currency` char(3) NOT NULL DEFAULT 'BRL',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `providers`
--

INSERT INTO `providers` (`id`, `saas_plan_id`, `company_name`, `trade_name`, `cnpj`, `slug`, `zip_code`, `street`, `number`, `complement`, `neighborhood`, `city`, `state`, `email`, `phone`, `whatsapp`, `website`, `db_schema`, `status`, `trial_ends_at`, `contract_starts_at`, `contract_ends_at`, `logo_url`, `timezone`, `currency`, `created_at`, `updated_at`) VALUES
('21e73d84-eb4c-4e36-bdea-1139a886dbc8', '69c8644c-5d10-11f1-b8dc-bc2411b3a5ee', 'BFLINK', NULL, '33.659.326/0001-84', 'bflink', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'bflink@bflink.net.br', '(84) 98745-5890', NULL, NULL, 'provix_isp_bflink', 'trial', '2026-06-15 18:44:01', NULL, NULL, NULL, 'America/Recife', 'BRL', '2026-05-31 18:44:01', '2026-05-31 18:44:01');

-- --------------------------------------------------------

--
-- Estrutura para tabela `saas_invoices`
--

CREATE TABLE `saas_invoices` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `provider_id` char(36) NOT NULL,
  `saas_plan_id` char(36) NOT NULL,
  `reference_month` char(7) NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `due_date` date NOT NULL,
  `paid_at` datetime DEFAULT NULL,
  `payment_method` enum('pix','boleto','credit_card','manual') DEFAULT NULL,
  `status` enum('pending','paid','overdue','cancelled') NOT NULL DEFAULT 'pending',
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `saas_plans`
--

CREATE TABLE `saas_plans` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(80) NOT NULL,
  `slug` varchar(80) NOT NULL,
  `description` text DEFAULT NULL,
  `price_monthly` decimal(10,2) NOT NULL DEFAULT 0.00,
  `price_yearly` decimal(10,2) NOT NULL DEFAULT 0.00,
  `max_clients` int(11) NOT NULL DEFAULT 100,
  `max_users` int(11) NOT NULL DEFAULT 3,
  `max_connections` int(11) NOT NULL DEFAULT 100,
  `features` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`features`)),
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `saas_plans`
--

INSERT INTO `saas_plans` (`id`, `name`, `slug`, `description`, `price_monthly`, `price_yearly`, `max_clients`, `max_users`, `max_connections`, `features`, `is_active`, `created_at`, `updated_at`) VALUES
('69c8644c-5d10-11f1-b8dc-bc2411b3a5ee', 'Starter', 'starter', NULL, 199.90, 1999.00, 200, 3, 200, '[\"clients\",\"invoices\",\"pix\",\"support_tickets\"]', 1, '2026-05-31 13:47:30', '2026-05-31 13:47:30'),
('69c866f9-5d10-11f1-b8dc-bc2411b3a5ee', 'Professional', 'professional', NULL, 399.90, 3999.00, 1000, 10, 1000, '[\"clients\",\"invoices\",\"pix\",\"boleto\",\"pppoe\",\"mikrotik\",\"support_tickets\",\"reports\"]', 1, '2026-05-31 13:47:30', '2026-05-31 13:47:30'),
('69c86880-5d10-11f1-b8dc-bc2411b3a5ee', 'Enterprise', 'enterprise', NULL, 799.90, 7999.00, 99999, 999, 99999, '[\"clients\",\"invoices\",\"pix\",\"boleto\",\"pppoe\",\"mikrotik\",\"olt\",\"support_tickets\",\"reports\",\"api_access\",\"white_label\"]', 1, '2026-05-31 13:47:30', '2026-05-31 13:47:30');

-- --------------------------------------------------------

--
-- Estrutura para tabela `support_tickets`
--

CREATE TABLE `support_tickets` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `client_id` char(36) NOT NULL,
  `opened_by` char(36) DEFAULT NULL,
  `category` enum('technical','financial','contract','other') NOT NULL DEFAULT 'technical',
  `priority` enum('low','medium','high','critical') NOT NULL DEFAULT 'medium',
  `subject` varchar(200) NOT NULL,
  `description` text NOT NULL,
  `status` enum('open','in_progress','waiting_client','resolved','closed') NOT NULL DEFAULT 'open',
  `resolved_at` datetime DEFAULT NULL,
  `closed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `ticket_messages`
--

CREATE TABLE `ticket_messages` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `ticket_id` char(36) NOT NULL,
  `sender_type` enum('client','operator') NOT NULL,
  `sender_id` char(36) DEFAULT NULL,
  `message` text NOT NULL,
  `attachments` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`attachments`)),
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `transactions`
--

CREATE TABLE `transactions` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `invoice_id` char(36) NOT NULL,
  `client_id` char(36) NOT NULL,
  `type` enum('payment','refund','adjustment','fine','discount') NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `method` enum('pix','boleto','credit_card','cash','transfer','other') NOT NULL,
  `gateway_tx_id` varchar(200) DEFAULT NULL,
  `gateway_status` varchar(80) DEFAULT NULL,
  `gateway_response` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`gateway_response`)),
  `notes` text DEFAULT NULL,
  `processed_by` char(36) DEFAULT NULL,
  `processed_at` datetime NOT NULL DEFAULT current_timestamp(),
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `users`
--

CREATE TABLE `users` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(120) NOT NULL,
  `email` varchar(180) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('super_admin') NOT NULL DEFAULT 'super_admin',
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `avatar_url` varchar(500) DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `users`
--

INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_active`, `avatar_url`, `last_login_at`, `created_at`, `updated_at`) VALUES
('69c5d0fb-5d10-11f1-b8dc-bc2411b3a5ee', 'Super Admin', 'admin@provix.com.br', '$2b$12$srFRyY6kYKUc31cULYTVpOAxW4Pn9Z3L5hubAu2cZhNCS6LLai1.W', 'super_admin', 1, NULL, '2026-06-02 17:06:09', '2026-05-31 13:47:30', '2026-06-02 17:06:09');

--
-- Índices para tabelas despejadas
--

--
-- Índices de tabela `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_audit_user` (`user_id`),
  ADD KEY `idx_audit_provider` (`provider_id`),
  ADD KEY `idx_audit_action` (`action`),
  ADD KEY `idx_audit_created` (`created_at`);

--
-- Índices de tabela `bank_accounts`
--
ALTER TABLE `bank_accounts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_bank_accounts_default` (`is_default`);

--
-- Índices de tabela `clients`
--
ALTER TABLE `clients`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `cpf_cnpj` (`cpf_cnpj`),
  ADD UNIQUE KEY `contract_number` (`contract_number`),
  ADD UNIQUE KEY `pppoe_username` (`pppoe_username`),
  ADD KEY `idx_clients_cpf_cnpj` (`cpf_cnpj`),
  ADD KEY `idx_clients_status` (`status`),
  ADD KEY `idx_clients_plan` (`isp_plan_id`),
  ADD KEY `idx_clients_pppoe` (`pppoe_username`);

--
-- Índices de tabela `client_contacts`
--
ALTER TABLE `client_contacts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_contacts_client` (`client_id`);

--
-- Índices de tabela `invoices`
--
ALTER TABLE `invoices`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_invoices_client` (`client_id`),
  ADD KEY `idx_invoices_status` (`status`),
  ADD KEY `idx_invoices_due` (`due_date`),
  ADD KEY `idx_invoices_reference` (`reference_month`),
  ADD KEY `fk_invoices_plan` (`isp_plan_id`);

--
-- Índices de tabela `ip_pools`
--
ALTER TABLE `ip_pools`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `isp_audit_logs`
--
ALTER TABLE `isp_audit_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_isp_audit_user` (`user_id`),
  ADD KEY `idx_isp_audit_entity` (`entity`,`entity_id`),
  ADD KEY `idx_isp_audit_created` (`created_at`);

--
-- Índices de tabela `isp_plans`
--
ALTER TABLE `isp_plans`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug` (`slug`),
  ADD KEY `idx_isp_plans_active` (`is_active`);

--
-- Índices de tabela `isp_settings`
--
ALTER TABLE `isp_settings`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `isp_users`
--
ALTER TABLE `isp_users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD KEY `idx_isp_users_email` (`email`),
  ADD KEY `idx_isp_users_role` (`role`);

--
-- Índices de tabela `network_devices`
--
ALTER TABLE `network_devices`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_devices_type` (`type`),
  ADD KEY `idx_devices_status` (`status`);

--
-- Índices de tabela `notifications`
--
ALTER TABLE `notifications`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_notif_client` (`client_id`),
  ADD KEY `idx_notif_status` (`status`),
  ADD KEY `idx_notif_type` (`type`);

--
-- Índices de tabela `pppoe_sessions`
--
ALTER TABLE `pppoe_sessions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sessions_client` (`client_id`),
  ADD KEY `idx_sessions_username` (`username`),
  ADD KEY `idx_sessions_started` (`started_at`),
  ADD KEY `idx_sessions_nas` (`nas_id`);

--
-- Índices de tabela `providers`
--
ALTER TABLE `providers`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `cnpj` (`cnpj`),
  ADD UNIQUE KEY `slug` (`slug`),
  ADD KEY `idx_providers_slug` (`slug`),
  ADD KEY `idx_providers_cnpj` (`cnpj`),
  ADD KEY `idx_providers_status` (`status`),
  ADD KEY `fk_providers_plan` (`saas_plan_id`);

--
-- Índices de tabela `saas_invoices`
--
ALTER TABLE `saas_invoices`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_saas_invoices_provider` (`provider_id`),
  ADD KEY `idx_saas_invoices_status` (`status`),
  ADD KEY `fk_saas_inv_plan` (`saas_plan_id`);

--
-- Índices de tabela `saas_plans`
--
ALTER TABLE `saas_plans`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug` (`slug`);

--
-- Índices de tabela `support_tickets`
--
ALTER TABLE `support_tickets`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tickets_client` (`client_id`),
  ADD KEY `idx_tickets_status` (`status`),
  ADD KEY `idx_tickets_priority` (`priority`);

--
-- Índices de tabela `ticket_messages`
--
ALTER TABLE `ticket_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ticket_msg_ticket` (`ticket_id`);

--
-- Índices de tabela `transactions`
--
ALTER TABLE `transactions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_transactions_invoice` (`invoice_id`),
  ADD KEY `idx_transactions_client` (`client_id`);

--
-- Índices de tabela `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD KEY `idx_users_email` (`email`);

--
-- AUTO_INCREMENT para tabelas despejadas
--

--
-- AUTO_INCREMENT de tabela `audit_logs`
--
ALTER TABLE `audit_logs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT de tabela `isp_audit_logs`
--
ALTER TABLE `isp_audit_logs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT de tabela `pppoe_sessions`
--
ALTER TABLE `pppoe_sessions`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- Restrições para tabelas despejadas
--

--
-- Restrições para tabelas `clients`
--
ALTER TABLE `clients`
  ADD CONSTRAINT `fk_clients_plan` FOREIGN KEY (`isp_plan_id`) REFERENCES `isp_plans` (`id`);

--
-- Restrições para tabelas `client_contacts`
--
ALTER TABLE `client_contacts`
  ADD CONSTRAINT `fk_contacts_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE CASCADE;

--
-- Restrições para tabelas `invoices`
--
ALTER TABLE `invoices`
  ADD CONSTRAINT `fk_invoices_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`),
  ADD CONSTRAINT `fk_invoices_plan` FOREIGN KEY (`isp_plan_id`) REFERENCES `isp_plans` (`id`);

--
-- Restrições para tabelas `providers`
--
ALTER TABLE `providers`
  ADD CONSTRAINT `fk_providers_plan` FOREIGN KEY (`saas_plan_id`) REFERENCES `saas_plans` (`id`);

--
-- Restrições para tabelas `saas_invoices`
--
ALTER TABLE `saas_invoices`
  ADD CONSTRAINT `fk_saas_inv_plan` FOREIGN KEY (`saas_plan_id`) REFERENCES `saas_plans` (`id`),
  ADD CONSTRAINT `fk_saas_inv_provider` FOREIGN KEY (`provider_id`) REFERENCES `providers` (`id`);

--
-- Restrições para tabelas `support_tickets`
--
ALTER TABLE `support_tickets`
  ADD CONSTRAINT `fk_tickets_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`);

--
-- Restrições para tabelas `ticket_messages`
--
ALTER TABLE `ticket_messages`
  ADD CONSTRAINT `fk_ticket_msg` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets` (`id`) ON DELETE CASCADE;

--
-- Restrições para tabelas `transactions`
--
ALTER TABLE `transactions`
  ADD CONSTRAINT `fk_tx_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`),
  ADD CONSTRAINT `fk_tx_invoice` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`);
--
-- Banco de dados: `provix_isp_bflink`
--
CREATE DATABASE IF NOT EXISTS `provix_isp_bflink` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `provix_isp_bflink`;

-- --------------------------------------------------------

--
-- Estrutura para tabela `clients`
--

CREATE TABLE `clients` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(150) NOT NULL,
  `cpf_cnpj` varchar(18) DEFAULT NULL,
  `rg` varchar(20) DEFAULT NULL,
  `email` varchar(180) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `whatsapp` varchar(20) DEFAULT NULL,
  `birth_date` date DEFAULT NULL,
  `status` enum('active','inactive','suspended','cancelled') NOT NULL DEFAULT 'active',
  `address_street` varchar(200) DEFAULT NULL,
  `address_number` varchar(20) DEFAULT NULL,
  `address_complement` varchar(100) DEFAULT NULL,
  `address_neighborhood` varchar(100) DEFAULT NULL,
  `address_city` varchar(100) DEFAULT NULL,
  `address_state` char(2) DEFAULT NULL,
  `address_zip` varchar(9) DEFAULT NULL,
  `address_lat` decimal(10,7) DEFAULT NULL,
  `address_lng` decimal(10,7) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by` char(36) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `clients`
--

INSERT INTO `clients` (`id`, `name`, `cpf_cnpj`, `rg`, `email`, `phone`, `whatsapp`, `birth_date`, `status`, `address_street`, `address_number`, `address_complement`, `address_neighborhood`, `address_city`, `address_state`, `address_zip`, `address_lat`, `address_lng`, `notes`, `created_by`, `created_at`, `updated_at`) VALUES
('6b1633f9-b57d-4c18-aa44-1ad43834814f', 'Luiz Soares', '597.189.600-82', NULL, 'luizsaores01@gmail.com', '(84) 2417-2621', '(84) 2417-2621', '1990-01-31', 'active', 'Santa Clara', '224', 'Djalma Maranhão', 'Felipe Camarão', 'Natal', 'RN', '59072-220', NULL, NULL, '', '345d36a0-5d44-11f1-b8dc-bc2411b3a5ee', '2026-06-01 19:14:45', '2026-06-01 19:17:04'),
('f0653c10-3525-4e0e-b972-77af795cc8b3', 'Francisco Luiz Bezerra Soares', '07525297495', NULL, 'luizsoaresti01@gmail.com', '(84( 98104-7981', '(84( 98104-7981', '1993-04-01', 'active', 'Av Nossa Senhora do Rosário', '123', NULL, 'Felipe Camarão', 'Natal', 'RN', '59072-220', NULL, NULL, NULL, '345d36a0-5d44-11f1-b8dc-bc2411b3a5ee', '2026-06-01 15:23:52', '2026-06-01 15:23:52');

-- --------------------------------------------------------

--
-- Estrutura para tabela `comodatos`
--

CREATE TABLE `comodatos` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `contract_id` char(36) NOT NULL,
  `client_id` char(36) NOT NULL,
  `equipment_type` varchar(100) NOT NULL,
  `brand` varchar(100) DEFAULT NULL,
  `model` varchar(100) DEFAULT NULL,
  `serial_number` varchar(100) DEFAULT NULL,
  `mac_address` varchar(17) DEFAULT NULL,
  `delivered_at` date DEFAULT NULL,
  `returned_at` date DEFAULT NULL,
  `status` enum('active','returned','lost') NOT NULL DEFAULT 'active',
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `contracts`
--

CREATE TABLE `contracts` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `type` enum('residencial','residencial_comodato','empresarial') NOT NULL DEFAULT 'residencial',
  `contract_model_id` char(36) DEFAULT NULL,
  `client_id` char(36) NOT NULL,
  `service_plan_id` char(36) NOT NULL,
  `pop_id` char(36) DEFAULT NULL,
  `nas_id` char(36) DEFAULT NULL,
  `status` enum('active','suspended','cancelled') NOT NULL DEFAULT 'active',
  `due_day` tinyint(4) NOT NULL DEFAULT 10,
  `price` decimal(10,2) NOT NULL,
  `portador` varchar(100) DEFAULT NULL,
  `payment_method` enum('boleto','carne') NOT NULL DEFAULT 'boleto',
  `start_date` date NOT NULL,
  `end_date` date DEFAULT NULL,
  `pppoe_username` varchar(100) DEFAULT NULL,
  `pppoe_password` varchar(100) DEFAULT NULL,
  `ip_address` varchar(45) DEFAULT NULL,
  `mac_address` varchar(17) DEFAULT NULL,
  `installation_address` varchar(500) DEFAULT NULL,
  `reference_point` varchar(200) DEFAULT NULL,
  `installation_fee` decimal(10,2) NOT NULL DEFAULT 0.00,
  `acquisition_mode` enum('comodato','proprio','aluguel') NOT NULL DEFAULT 'comodato',
  `billing_address` varchar(500) DEFAULT NULL,
  `mikrotik_synced` tinyint(1) NOT NULL DEFAULT 0,
  `mikrotik_sync_error` text DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `contracts`
--

INSERT INTO `contracts` (`id`, `type`, `contract_model_id`, `client_id`, `service_plan_id`, `pop_id`, `nas_id`, `status`, `due_day`, `price`, `portador`, `payment_method`, `start_date`, `end_date`, `pppoe_username`, `pppoe_password`, `ip_address`, `mac_address`, `installation_address`, `reference_point`, `installation_fee`, `acquisition_mode`, `billing_address`, `mikrotik_synced`, `mikrotik_sync_error`, `notes`, `created_at`, `updated_at`) VALUES
('c8405834-3c1c-4193-b120-51a3a455492e', 'residencial', NULL, '6b1633f9-b57d-4c18-aa44-1ad43834814f', '80753ce0-53ac-42fa-b4ce-5616e4ddd4d6', 'a4cd4f39-0cdd-4725-a712-5b11db18adea', 'dd14dc50-c119-4ab8-91e8-50a43badaa5e', 'active', 10, 60.90, NULL, 'boleto', '2026-06-01', NULL, 'luiznoc', '123456', NULL, NULL, NULL, NULL, 0.00, 'comodato', NULL, 1, NULL, NULL, '2026-06-01 19:14:45', '2026-06-01 19:14:45');

-- --------------------------------------------------------

--
-- Estrutura para tabela `contract_models`
--

CREATE TABLE `contract_models` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(150) NOT NULL,
  `type` enum('residencial','empresarial','rural','outros') NOT NULL DEFAULT 'residencial',
  `contract_content` longtext DEFAULT NULL,
  `adhesion_content` longtext DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `gateway_configs`
--

CREATE TABLE `gateway_configs` (
  `id` int(10) UNSIGNED NOT NULL,
  `gateway` enum('efi','asaas') NOT NULL,
  `sandbox` tinyint(1) NOT NULL DEFAULT 1,
  `client_id` varchar(255) NOT NULL,
  `client_secret` varchar(255) NOT NULL,
  `pix_cert_path` varchar(500) DEFAULT NULL,
  `pix_key` varchar(255) DEFAULT NULL,
  `active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `invoices`
--

CREATE TABLE `invoices` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `contract_id` char(36) NOT NULL,
  `client_id` char(36) NOT NULL,
  `reference_month` char(7) NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `discount` decimal(10,2) NOT NULL DEFAULT 0.00,
  `fine` decimal(10,2) NOT NULL DEFAULT 0.00,
  `interest` decimal(10,2) NOT NULL DEFAULT 0.00,
  `total` decimal(10,2) NOT NULL,
  `status` enum('pending','paid','overdue','cancelled') NOT NULL DEFAULT 'pending',
  `due_date` date NOT NULL,
  `paid_at` datetime DEFAULT NULL,
  `payment_method` varchar(50) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `gateway` enum('efi','asaas') DEFAULT NULL,
  `gateway_charge_id` varchar(100) DEFAULT NULL,
  `pix_qrcode` text DEFAULT NULL,
  `pix_qrcode_image` text DEFAULT NULL,
  `boleto_barcode` varchar(255) DEFAULT NULL,
  `boleto_link` varchar(500) DEFAULT NULL,
  `boleto_pdf` varchar(500) DEFAULT NULL,
  `gateway_paid_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `isp_settings`
--

CREATE TABLE `isp_settings` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `key` varchar(100) NOT NULL,
  `value` text DEFAULT NULL,
  `type` enum('string','number','boolean','json') NOT NULL DEFAULT 'string',
  `description` varchar(300) DEFAULT NULL,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `isp_settings`
--

INSERT INTO `isp_settings` (`id`, `key`, `value`, `type`, `description`, `updated_at`) VALUES
('345c4a7d-5d44-11f1-b8dc-bc2411b3a5ee', 'due_day_default', '10', 'number', 'Dia padrão de vencimento das faturas', '2026-05-31 19:58:14'),
('345c4df2-5d44-11f1-b8dc-bc2411b3a5ee', 'fine_percentage', '2.00', 'number', 'Percentual de multa por atraso', '2026-05-31 19:58:14'),
('345c4f82-5d44-11f1-b8dc-bc2411b3a5ee', 'interest_daily', '0.033', 'number', 'Juros diário por atraso (%)', '2026-05-31 19:58:14'),
('345c5007-5d44-11f1-b8dc-bc2411b3a5ee', 'invoice_days_before', '5', 'number', 'Dias antes do vencimento para gerar fatura', '2026-05-31 19:58:14'),
('345c5047-5d44-11f1-b8dc-bc2411b3a5ee', 'support_email', 'bflink@bflink.net.br', 'string', 'E-mail de suporte ao cliente', '2026-05-31 19:58:14'),
('345c507e-5d44-11f1-b8dc-bc2411b3a5ee', 'support_whatsapp', '84987455890', 'string', 'WhatsApp de suporte ao cliente', '2026-05-31 19:58:14');

-- --------------------------------------------------------

--
-- Estrutura para tabela `isp_users`
--

CREATE TABLE `isp_users` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(120) NOT NULL,
  `email` varchar(180) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('admin','operator','financial','support') NOT NULL DEFAULT 'operator',
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `avatar_url` varchar(500) DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `cpf` varchar(14) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `zip_code` varchar(9) DEFAULT NULL,
  `address` varchar(255) DEFAULT NULL,
  `address_number` varchar(10) DEFAULT NULL,
  `neighborhood` varchar(100) DEFAULT NULL,
  `city` varchar(100) DEFAULT NULL,
  `state` char(2) DEFAULT NULL,
  `job_title` varchar(100) DEFAULT NULL,
  `login` varchar(100) DEFAULT NULL,
  `permissions` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`permissions`)),
  `active` tinyint(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `isp_users`
--

INSERT INTO `isp_users` (`id`, `name`, `email`, `password_hash`, `role`, `is_active`, `avatar_url`, `last_login_at`, `created_at`, `updated_at`, `cpf`, `phone`, `zip_code`, `address`, `address_number`, `neighborhood`, `city`, `state`, `job_title`, `login`, `permissions`, `active`) VALUES
('345d36a0-5d44-11f1-b8dc-bc2411b3a5ee', 'Ramon', 'Ramon@bflink.com.br', '$2b$12$cJaeUCSU3x.a/EQj8ZdicuMD8YSPSSddPW/A2TG4Pnt6Rbf2IgbC6', 'admin', 1, NULL, '2026-06-02 17:08:08', '2026-05-31 19:58:14', '2026-06-02 17:08:08', '', '', '', '', '', '', '', '', 'Propriétario', 'ramon', NULL, 1);

-- --------------------------------------------------------

--
-- Estrutura para tabela `mikrotik_routers`
--

CREATE TABLE `mikrotik_routers` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `host` varchar(100) NOT NULL,
  `port` smallint(5) UNSIGNED NOT NULL DEFAULT 8728,
  `username` varchar(100) NOT NULL,
  `password_encrypted` varchar(500) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `last_sync_at` datetime DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `nas`
--

CREATE TABLE `nas` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `pop_id` char(36) DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  `type` enum('mikrotik_api','mikrotik_radius','huawei','cisco','juniper') NOT NULL DEFAULT 'mikrotik_api',
  `host` varchar(100) NOT NULL,
  `port` smallint(5) UNSIGNED NOT NULL DEFAULT 8728,
  `username` varchar(100) DEFAULT NULL,
  `password_encrypted` varchar(500) DEFAULT NULL,
  `radius_secret` varchar(255) DEFAULT NULL,
  `radius_port` smallint(5) UNSIGNED DEFAULT 1812,
  `blocking_profile` varchar(100) NOT NULL DEFAULT 'bloqueio',
  `blocking_pool` varchar(45) NOT NULL DEFAULT '10.24.0.0/22',
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `last_sync_at` datetime DEFAULT NULL,
  `last_check_at` datetime DEFAULT NULL,
  `last_check_status` enum('online','offline','error') DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `nas`
--

INSERT INTO `nas` (`id`, `pop_id`, `name`, `type`, `host`, `port`, `username`, `password_encrypted`, `radius_secret`, `radius_port`, `blocking_profile`, `blocking_pool`, `is_active`, `last_sync_at`, `last_check_at`, `last_check_status`, `notes`, `created_at`, `updated_at`) VALUES
('dd14dc50-c119-4ab8-91e8-50a43badaa5e', 'a4cd4f39-0cdd-4725-a712-5b11db18adea', 'BFLINK-BNG-JC', 'mikrotik_api', '10.0.0.170', 8728, 'provix', '4080bab87772d10569f0b5fffb98868f:db3593e182030f4ccff8745c70f6189f', NULL, 1812, 'bloqueio', '10.24.0.0/22', 1, '2026-06-01 14:40:38', '2026-06-02 17:12:42', 'online', 'RouterBoard 4011', '2026-06-01 01:05:26', '2026-06-02 17:12:42');

-- --------------------------------------------------------

--
-- Estrutura para tabela `network_nodes`
--

CREATE TABLE `network_nodes` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `type` enum('olt','onu','switch','router','cto','ceo','other') NOT NULL DEFAULT 'other',
  `brand` varchar(80) DEFAULT NULL,
  `model` varchar(80) DEFAULT NULL,
  `ip_address` varchar(45) DEFAULT NULL,
  `mac_address` varchar(17) DEFAULT NULL,
  `address_street` varchar(200) DEFAULT NULL,
  `address_number` varchar(20) DEFAULT NULL,
  `address_city` varchar(100) DEFAULT NULL,
  `address_lat` decimal(10,7) DEFAULT NULL,
  `address_lng` decimal(10,7) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `pops`
--

CREATE TABLE `pops` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `description` text DEFAULT NULL,
  `address` varchar(300) DEFAULT NULL,
  `city` varchar(100) DEFAULT NULL,
  `lat` decimal(10,7) DEFAULT NULL,
  `lng` decimal(10,7) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `pops`
--

INSERT INTO `pops` (`id`, `name`, `description`, `address`, `city`, `lat`, `lng`, `is_active`, `created_at`, `updated_at`) VALUES
('a4cd4f39-0cdd-4725-a712-5b11db18adea', 'CENTRAL', 'Pop central João Câmara', 'Rua Sem fim', 'João Câmara', NULL, NULL, 1, '2026-06-01 01:02:18', '2026-06-01 01:02:18');

-- --------------------------------------------------------

--
-- Estrutura para tabela `service_orders`
--

CREATE TABLE `service_orders` (
  `id` int(10) UNSIGNED NOT NULL,
  `contract_id` char(36) DEFAULT NULL,
  `client_id` char(36) NOT NULL,
  `type` enum('instalacao','manutencao','suspensao','reativacao','mudanca_endereco','troca_equipamento') NOT NULL DEFAULT 'instalacao',
  `status` enum('aberta','em_andamento','concluida','cancelada') NOT NULL DEFAULT 'aberta',
  `priority` enum('normal','urgente','critica') NOT NULL DEFAULT 'normal',
  `technician_id` char(36) DEFAULT NULL,
  `technician_name` varchar(120) DEFAULT NULL,
  `scheduled_at` datetime DEFAULT NULL,
  `concluded_at` datetime DEFAULT NULL,
  `description` text DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `service_orders`
--

INSERT INTO `service_orders` (`id`, `contract_id`, `client_id`, `type`, `status`, `priority`, `technician_id`, `technician_name`, `scheduled_at`, `concluded_at`, `description`, `notes`, `created_at`, `updated_at`) VALUES
(1, 'c8405834-3c1c-4193-b120-51a3a455492e', '6b1633f9-b57d-4c18-aa44-1ad43834814f', 'instalacao', 'aberta', 'normal', '345d36a0-5d44-11f1-b8dc-bc2411b3a5ee', 'Ramon', '2026-06-01 19:14:00', NULL, NULL, NULL, '2026-06-01 19:14:45', '2026-06-01 19:14:45');

-- --------------------------------------------------------

--
-- Estrutura para tabela `service_plans`
--

CREATE TABLE `service_plans` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `name` varchar(100) NOT NULL,
  `description` text DEFAULT NULL,
  `download_mbps` int(11) NOT NULL DEFAULT 0,
  `upload_mbps` int(11) NOT NULL DEFAULT 0,
  `price` decimal(10,2) NOT NULL DEFAULT 0.00,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `promo_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `promo_price` decimal(10,2) DEFAULT NULL,
  `promo_months` int(11) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Despejando dados para a tabela `service_plans`
--

INSERT INTO `service_plans` (`id`, `name`, `description`, `download_mbps`, `upload_mbps`, `price`, `is_active`, `promo_enabled`, `promo_price`, `promo_months`, `created_at`, `updated_at`) VALUES
('80753ce0-53ac-42fa-b4ce-5616e4ddd4d6', '100 MB', '100 de Download por 50 de Upload', 100, 50, 60.90, 1, 0, NULL, NULL, '2026-06-01 14:40:28', '2026-06-01 14:40:28');

-- --------------------------------------------------------

--
-- Estrutura para tabela `support_tickets`
--

CREATE TABLE `support_tickets` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `client_id` char(36) DEFAULT NULL,
  `opened_by` char(36) DEFAULT NULL,
  `assigned_to` char(36) DEFAULT NULL,
  `title` varchar(200) NOT NULL,
  `description` text NOT NULL,
  `category` enum('technical','financial','commercial','other') NOT NULL DEFAULT 'technical',
  `priority` enum('low','medium','high','critical') NOT NULL DEFAULT 'medium',
  `status` enum('open','in_progress','waiting','resolved','closed') NOT NULL DEFAULT 'open',
  `resolved_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estrutura para tabela `ticket_messages`
--

CREATE TABLE `ticket_messages` (
  `id` char(36) NOT NULL DEFAULT uuid(),
  `ticket_id` char(36) NOT NULL,
  `author_id` char(36) DEFAULT NULL,
  `author_type` enum('staff','client') NOT NULL DEFAULT 'staff',
  `message` text NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Índices para tabelas despejadas
--

--
-- Índices de tabela `clients`
--
ALTER TABLE `clients`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_clients_status` (`status`),
  ADD KEY `idx_clients_cpf_cnpj` (`cpf_cnpj`);

--
-- Índices de tabela `comodatos`
--
ALTER TABLE `comodatos`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_comodatos_contract` (`contract_id`),
  ADD KEY `idx_comodatos_client` (`client_id`);

--
-- Índices de tabela `contracts`
--
ALTER TABLE `contracts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_contracts_client` (`client_id`),
  ADD KEY `idx_contracts_status` (`status`);

--
-- Índices de tabela `contract_models`
--
ALTER TABLE `contract_models`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `gateway_configs`
--
ALTER TABLE `gateway_configs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_gateway` (`gateway`);

--
-- Índices de tabela `invoices`
--
ALTER TABLE `invoices`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_invoices_client` (`client_id`),
  ADD KEY `idx_invoices_status` (`status`),
  ADD KEY `idx_invoices_due_date` (`due_date`);

--
-- Índices de tabela `isp_settings`
--
ALTER TABLE `isp_settings`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_isp_settings_key` (`key`);

--
-- Índices de tabela `isp_users`
--
ALTER TABLE `isp_users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_isp_users_email` (`email`);

--
-- Índices de tabela `mikrotik_routers`
--
ALTER TABLE `mikrotik_routers`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `nas`
--
ALTER TABLE `nas`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_nas_pop` (`pop_id`),
  ADD KEY `idx_nas_type` (`type`);

--
-- Índices de tabela `network_nodes`
--
ALTER TABLE `network_nodes`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `pops`
--
ALTER TABLE `pops`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `service_orders`
--
ALTER TABLE `service_orders`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_os_client` (`client_id`),
  ADD KEY `idx_os_contract` (`contract_id`),
  ADD KEY `idx_os_status` (`status`);

--
-- Índices de tabela `service_plans`
--
ALTER TABLE `service_plans`
  ADD PRIMARY KEY (`id`);

--
-- Índices de tabela `support_tickets`
--
ALTER TABLE `support_tickets`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tickets_status` (`status`),
  ADD KEY `idx_tickets_client` (`client_id`);

--
-- Índices de tabela `ticket_messages`
--
ALTER TABLE `ticket_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ticket_messages_ticket` (`ticket_id`);

--
-- AUTO_INCREMENT para tabelas despejadas
--

--
-- AUTO_INCREMENT de tabela `gateway_configs`
--
ALTER TABLE `gateway_configs`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT de tabela `service_orders`
--
ALTER TABLE `service_orders`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;
COMMIT;
SET FOREIGN_KEY_CHECKS=1;
