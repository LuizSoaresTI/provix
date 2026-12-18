const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { getProvixRoot } = require('./connection');

const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$';

function generateAdminPassword(length = 12) {
  const bytes = crypto.randomBytes(length);
  let password = '';
  for (let i = 0; i < length; i++) {
    password += PASSWORD_CHARS[bytes[i] % PASSWORD_CHARS.length];
  }
  return password;
}

async function createSchema(conn, slug) {
  const schema = `provix_isp_${slug}`;
  console.log(`Criando schema: ${schema}`);

  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${schema}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );

  const tables = [
    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`isp_users\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(150) NOT NULL,
      \`cpf\` VARCHAR(14) NULL,
      \`email\` VARCHAR(150) NOT NULL,
      \`phone\` VARCHAR(20) NULL,
      \`zip_code\` VARCHAR(9) NULL,
      \`address\` VARCHAR(255) NULL,
      \`address_number\` VARCHAR(10) NULL,
      \`neighborhood\` VARCHAR(100) NULL,
      \`city\` VARCHAR(100) NULL,
      \`state\` CHAR(2) NULL,
      \`role\` VARCHAR(30) NOT NULL DEFAULT 'attendant',
      \`job_title\` VARCHAR(100) NULL,
      \`login\` VARCHAR(100) NOT NULL,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`permissions\` JSON NULL,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`avatar_url\` VARCHAR(500) NULL,
      \`last_login_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_login\` (\`login\`),
      UNIQUE KEY \`uq_email\` (\`email\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`clients\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(150) NOT NULL,
      \`cpf_cnpj\` VARCHAR(18) NULL,
      \`rg\` VARCHAR(30) NULL,
      \`person_type\` ENUM('pf','pj','uso_proprio') NULL,
      \`email\` VARCHAR(180) NULL,
      \`phone\` VARCHAR(20) NULL,
      \`whatsapp\` VARCHAR(20) NULL,
      \`birth_date\` DATE NULL,
      \`status\` ENUM('active','inactive','suspended','cancelled') NOT NULL DEFAULT 'active',
      \`address_street\` VARCHAR(200) NULL,
      \`address_number\` VARCHAR(20) NULL,
      \`address_complement\` VARCHAR(100) NULL,
      \`address_neighborhood\` VARCHAR(100) NULL,
      \`address_city\` VARCHAR(100) NULL,
      \`address_state\` CHAR(2) NULL,
      \`address_ibge_code\` VARCHAR(7) NULL,
      \`address_zone\` ENUM('urbana','rural') NULL,
      \`address_zip\` VARCHAR(9) NULL,
      \`address_lat\` DECIMAL(10,7) NULL,
      \`address_lng\` DECIMAL(10,7) NULL,
      \`asaas_customer_id\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`inscricao_estadual\` VARCHAR(20) NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_clients_status\` (\`status\`),
      KEY \`idx_clients_cpf_cnpj\` (\`cpf_cnpj\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`client_pre_registrations\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(150) NOT NULL,
      \`cpf_cnpj\` VARCHAR(18) NOT NULL,
      \`person_type\` ENUM('pf','pj','uso_proprio') NULL,
      \`rg\` VARCHAR(30) NULL,
      \`inscricao_estadual\` VARCHAR(20) NULL,
      \`email\` VARCHAR(180) NULL,
      \`phone\` VARCHAR(20) NULL,
      \`whatsapp\` VARCHAR(20) NULL,
      \`birth_date\` DATE NULL,
      \`address_street\` VARCHAR(200) NULL,
      \`address_number\` VARCHAR(20) NULL,
      \`address_complement\` VARCHAR(100) NULL,
      \`address_neighborhood\` VARCHAR(100) NULL,
      \`address_city\` VARCHAR(100) NULL,
      \`address_state\` CHAR(2) NULL,
      \`address_ibge_code\` VARCHAR(7) NULL,
      \`address_zone\` ENUM('urbana','rural') NULL,
      \`address_zip\` VARCHAR(9) NULL,
      \`address_lat\` DECIMAL(10,7) NULL,
      \`address_lng\` DECIMAL(10,7) NULL,
      \`notes\` TEXT NULL,
      \`service_plan_id\` INT UNSIGNED NULL,
      \`due_day\` TINYINT UNSIGNED NULL,
      \`payment_method\` ENUM('boleto','carne') NOT NULL DEFAULT 'carne',
      \`portal_password\` VARCHAR(6) NULL,
      \`status\` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      \`rejection_reason\` VARCHAR(500) NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`contract_id\` INT UNSIGNED NULL,
      \`reviewed_by\` INT UNSIGNED NULL,
      \`reviewed_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_client_pre_registrations_status\` (\`status\`),
      KEY \`idx_client_pre_registrations_cpf\` (\`cpf_cnpj\`),
      KEY \`idx_client_pre_registrations_client\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contract_signatures\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`token\` CHAR(64) NOT NULL,
      \`status\` ENUM('pending','submitted','signed','rejected') NOT NULL DEFAULT 'pending',
      \`include_comodato\` TINYINT(1) NOT NULL DEFAULT 0,
      \`channel\` ENUM('whatsapp','email') NULL,
      \`destination\` VARCHAR(180) NULL,
      \`sent_by\` INT UNSIGNED NULL,
      \`photo_key\` VARCHAR(255) NULL,
      \`photo_sha256\` CHAR(64) NULL,
      \`photo_mime\` VARCHAR(40) NULL,
      \`photo_bytes\` INT UNSIGNED NULL,
      \`document_photo_key\` VARCHAR(255) NULL,
      \`document_photo_sha256\` CHAR(64) NULL,
      \`document_photo_mime\` VARCHAR(40) NULL,
      \`document_photo_bytes\` INT UNSIGNED NULL,
      \`signer_ip\` VARCHAR(80) NULL,
      \`signer_user_agent\` VARCHAR(400) NULL,
      \`signer_latitude\` DECIMAL(10,7) NULL,
      \`signer_longitude\` DECIMAL(10,7) NULL,
      \`signer_accuracy_m\` INT UNSIGNED NULL,
      \`signature_image_key\` VARCHAR(255) NULL,
      \`signature_image_sha256\` CHAR(64) NULL,
      \`signature_image_mime\` VARCHAR(40) NULL,
      \`signature_image_bytes\` INT UNSIGNED NULL,
      \`sent_at\` DATETIME NULL,
      \`submitted_at\` DATETIME NULL,
      \`reviewed_by\` INT UNSIGNED NULL,
      \`reviewed_at\` DATETIME NULL,
      \`rejection_reason\` VARCHAR(300) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_contract_signatures_token\` (\`token\`),
      KEY \`idx_contract_signatures_contract\` (\`contract_id\`, \`deleted_at\`, \`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`signature_notifications\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`kind\` ENUM('submitted','confirmed') NOT NULL,
      \`message\` VARCHAR(400) NOT NULL,
      \`read_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_signature_notifications_user\` (\`user_id\`, \`read_at\`, \`deleted_at\`, \`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`service_plans\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(100) NOT NULL,
      \`description\` TEXT NULL,
      \`download_mbps\` INT NOT NULL DEFAULT 0,
      \`upload_mbps\` INT NOT NULL DEFAULT 0,
      \`price\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      \`mikrotik_profile\` VARCHAR(100) NULL,
      \`contract_template\` LONGTEXT NULL,
      \`promo_enabled\` TINYINT(1) NOT NULL DEFAULT 0,
      \`promo_price\` DECIMAL(10,2) NULL,
      \`promo_months\` INT NULL,
      \`early_payment_discount\` DECIMAL(10,2) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contract_models\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(150) NOT NULL,
      \`type\` ENUM('residencial','empresarial','rural','outros') NOT NULL DEFAULT 'residencial',
      \`contract_content\` LONGTEXT NULL,
      \`adhesion_content\` LONGTEXT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`pops\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(100) NOT NULL,
      \`description\` TEXT NULL,
      \`address\` VARCHAR(300) NULL,
      \`city\` VARCHAR(100) NULL,
      \`lat\` DECIMAL(10,7) NULL,
      \`lng\` DECIMAL(10,7) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`service_plan_pops\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`service_plan_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_plan_pop\` (\`service_plan_id\`, \`pop_id\`),
      KEY \`idx_spp_pop\` (\`pop_id\`),
      CONSTRAINT \`fk_spp_plan\` FOREIGN KEY (\`service_plan_id\`)
        REFERENCES \`${schema}\`.\`service_plans\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_spp_pop\` FOREIGN KEY (\`pop_id\`)
        REFERENCES \`${schema}\`.\`pops\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`nas\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`pop_id\` INT UNSIGNED NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`type\` ENUM('mikrotik_api','mikrotik_radius','huawei','cisco','juniper') NOT NULL DEFAULT 'mikrotik_api',
      \`host\` VARCHAR(100) NOT NULL,
      \`port\` SMALLINT UNSIGNED NOT NULL DEFAULT 8728,
      \`username\` VARCHAR(100) NULL,
      \`password_encrypted\` VARCHAR(500) NULL,
      \`radius_secret\` VARCHAR(255) NULL,
      \`radius_port\` SMALLINT UNSIGNED DEFAULT 1812,
      \`blocking_profile\` VARCHAR(100) NOT NULL DEFAULT 'bloqueio',
      \`blocking_pool\` VARCHAR(45) NOT NULL DEFAULT '10.24.0.0/22',
      \`radius_bloqueio_cidr\` VARCHAR(20) NULL DEFAULT '10.24.0.0/22',
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`last_sync_at\` DATETIME NULL,
      \`last_check_at\` DATETIME NULL,
      \`last_check_status\` ENUM('online','offline','error') NULL,
      \`mikrotik_last_log_id\` VARCHAR(50) NULL DEFAULT NULL,
      \`notes\` TEXT NULL,
      \`fixed_ip_range_start\` VARCHAR(15) NULL,
      \`fixed_ip_range_end\` VARCHAR(15) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`nas_pops\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`nas_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_nas_pop\` (\`nas_id\`, \`pop_id\`),
      KEY \`idx_np_pop\` (\`pop_id\`),
      CONSTRAINT \`fk_np_nas\` FOREIGN KEY (\`nas_id\`)
        REFERENCES \`${schema}\`.\`nas\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_np_pop\` FOREIGN KEY (\`pop_id\`)
        REFERENCES \`${schema}\`.\`pops\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contracts\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('residencial','residencial_comodato','empresarial') NOT NULL DEFAULT 'residencial',
      \`contract_model_id\` INT UNSIGNED NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`service_plan_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NULL,
      \`nas_id\` INT UNSIGNED NULL,
      \`status\` ENUM('inactive','active','suspended','cancelled') NOT NULL DEFAULT 'inactive',
      \`due_day\` TINYINT NOT NULL DEFAULT 10,
      \`price\` DECIMAL(10,2) NOT NULL,
      \`portador\` VARCHAR(100) NULL,
      \`gateway\` ENUM('efi','asaas','internal','sicoob') NULL,
      \`payment_method\` ENUM('boleto','carne') NOT NULL DEFAULT 'boleto',
      \`payment_type\` ENUM('boleto','carne') NULL,
      \`start_date\` DATE NOT NULL,
      \`end_date\` DATE NULL,
      \`pppoe_username\` VARCHAR(100) NULL,
      \`pppoe_password\` VARCHAR(100) NULL,
      \`ip_address\` VARCHAR(45) NULL,
      \`mac_address\` VARCHAR(17) NULL,
      \`installation_address\` VARCHAR(500) NULL,
      \`install_address_street\` VARCHAR(200) NULL,
      \`install_address_number\` VARCHAR(20) NULL,
      \`install_address_complement\` VARCHAR(100) NULL,
      \`install_address_neighborhood\` VARCHAR(100) NULL,
      \`install_address_city\` VARCHAR(100) NULL,
      \`install_address_state\` CHAR(2) NULL,
      \`install_address_ibge_code\` VARCHAR(7) NULL,
      \`install_address_zone\` ENUM('urbana','rural') NULL,
      \`install_address_zip\` VARCHAR(9) NULL,
      \`install_address_lat\` DECIMAL(10,7) NULL,
      \`install_address_lng\` DECIMAL(10,7) NULL,
      \`install_address_same_as_client\` TINYINT(1) NOT NULL DEFAULT 1,
      \`reference_point\` VARCHAR(200) NULL,
      \`installation_fee\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      \`acquisition_mode\` ENUM('comodato','proprio','aluguel') NOT NULL DEFAULT 'comodato',
      \`billing_address\` VARCHAR(500) NULL,
      \`skip_auto_billing\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Se 1, nao gera fatura (automatica ou manual) nem suspende automaticamente este contrato',
      \`unified_billing_parent_id\` INT UNSIGNED NULL COMMENT 'Se preenchido, este ponto nao gera boleto; o valor entra na cobranca do contrato principal (mais antigo do grupo)',
      \`mikrotik_synced\` TINYINT(1) NOT NULL DEFAULT 0,
      \`mikrotik_sync_error\` TEXT NULL,
      \`notes\` TEXT NULL,
      \`access_medium\` VARCHAR(40) NULL,
      \`access_technology\` VARCHAR(40) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_contracts_client\` (\`client_id\`),
      KEY \`idx_contracts_status\` (\`status\`),
      KEY \`idx_contracts_unified_parent\` (\`unified_billing_parent_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`comodatos\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`equipment_type\` VARCHAR(100) NOT NULL,
      \`brand\` VARCHAR(100) NULL,
      \`model\` VARCHAR(100) NULL,
      \`serial_number\` VARCHAR(100) NULL,
      \`mac_address\` VARCHAR(17) NULL,
      \`delivered_at\` DATE NULL,
      \`returned_at\` DATE NULL,
      \`status\` ENUM('active','returned','lost') NOT NULL DEFAULT 'active',
      \`notes\` TEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_comodatos_contract\` (\`contract_id\`),
      KEY \`idx_comodatos_client\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`invoices\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`reference_month\` CHAR(7) NOT NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`discount\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      \`fine\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      \`interest\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      \`total\` DECIMAL(10,2) NOT NULL,
      \`status\` ENUM('pending','paid','overdue','cancelled') NOT NULL DEFAULT 'pending',
      \`due_date\` DATE NOT NULL,
      \`paid_at\` DATETIME NULL,
      \`paid_by\` VARCHAR(150) NULL,
      \`paid_by_id\` INT UNSIGNED NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`gateway\` ENUM('efi','asaas','internal','sicoob') NULL,
      \`gateway_charge_id\` VARCHAR(100) NULL,
      \`pix_qrcode\` TEXT NULL,
      \`pix_qrcode_image\` TEXT NULL,
      \`boleto_barcode\` VARCHAR(255) NULL,
      \`boleto_link\` VARCHAR(500) NULL,
      \`boleto_pdf\` LONGTEXT NULL,
      \`gateway_paid_at\` DATETIME NULL,
      \`cancelled_at\` DATETIME NULL COMMENT 'Data do cancelamento do titulo',
      \`cancelled_by\` VARCHAR(150) NULL COMMENT 'Usuario que cancelou',
      \`cancelled_by_id\` INT UNSIGNED NULL COMMENT 'ID do usuario que cancelou',
      \`cancellation_reason\` VARCHAR(500) NULL COMMENT 'Motivo do cancelamento',
      \`agreement_at\` DATETIME NULL COMMENT 'Data em que o titulo de acordo foi gerado',
      \`agreement_invoice_id\` INT UNSIGNED NULL COMMENT 'Titulo de acordo que substituiu este titulo',
      \`notes\` TEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_invoices_client\` (\`client_id\`),
      KEY \`idx_invoices_status\` (\`status\`),
      KEY \`idx_invoices_due_date\` (\`due_date\`),
      KEY \`idx_invoices_agreement_at\` (\`agreement_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`pppoe_sessions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`pppoe_username\` VARCHAR(100) NOT NULL,
      \`nas_id\` INT UNSIGNED NULL,
      \`ip_address\` VARCHAR(45) NULL,
      \`ipv6_prefix\` VARCHAR(80) NULL,
      \`ipv6_pd\` VARCHAR(80) NULL,
      \`interface\` VARCHAR(100) NULL,
      \`interface_name\` VARCHAR(100) NULL,
      \`service\` VARCHAR(100) NULL,
      \`profile\` VARCHAR(100) NULL,
      \`connected_at\` DATETIME NOT NULL,
      \`disconnected_at\` DATETIME NULL,
      \`duration_seconds\` INT UNSIGNED NULL,
      \`bytes_in\` BIGINT UNSIGNED NULL DEFAULT 0,
      \`bytes_out\` BIGINT UNSIGNED NULL DEFAULT 0,
      \`disconnect_reason\` VARCHAR(255) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_contract_id\` (\`contract_id\`),
      KEY \`idx_pppoe_username\` (\`pppoe_username\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`service_orders\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NULL,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`type\` ENUM('instalacao','manutencao','suspensao','reativacao','mudanca_endereco','troca_equipamento') NOT NULL DEFAULT 'instalacao',
      \`status\` ENUM('aberta','em_andamento','concluida','cancelada') NOT NULL DEFAULT 'aberta',
      \`priority\` ENUM('normal','urgente','critica') NOT NULL DEFAULT 'normal',
      \`technician_id\` INT UNSIGNED NULL,
      \`technician_name\` VARCHAR(120) NULL,
      \`scheduled_at\` DATETIME NULL,
      \`concluded_at\` DATETIME NULL,
      \`description\` TEXT NULL,
      \`notes\` TEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`occurrences\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`number\` VARCHAR(20) NOT NULL,
      \`type\` ENUM('remote','presential') NOT NULL DEFAULT 'remote',
      \`title\` VARCHAR(255) NOT NULL,
      \`description\` TEXT NOT NULL,
      \`status\` ENUM('open','in_progress','closed') NOT NULL DEFAULT 'open',
      \`opened_by\` INT UNSIGNED NULL,
      \`opened_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`closed_at\` DATETIME NULL,
      \`closed_by\` INT UNSIGNED NULL,
      \`resolution\` TEXT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_number\` (\`number\`),
      KEY \`idx_contract_id\` (\`contract_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`occurrence_service_orders\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`occurrence_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NOT NULL,
      \`number\` VARCHAR(20) NOT NULL,
      \`reason\` VARCHAR(255) NOT NULL,
      \`complaint\` TEXT NULL,
      \`technician_id\` INT UNSIGNED NULL,
      \`scheduled_at\` DATETIME NULL,
      \`vehicle\` VARCHAR(100) NULL,
      \`vehicle_km\` VARCHAR(20) NULL,
      \`entry_time\` TIME NULL,
      \`exit_time\` TIME NULL,
      \`tech_observation\` TEXT NULL,
      \`client_observation\` TEXT NULL,
      \`services_done\` JSON NULL,
      \`equipment\` JSON NULL,
      \`status\` ENUM('open','in_progress','closed') NOT NULL DEFAULT 'open',
      \`opened_by\` INT UNSIGNED NULL,
      \`closed_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_number\` (\`number\`),
      KEY \`idx_occurrence_id\` (\`occurrence_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`gateway_configs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`gateway\` ENUM('efi','asaas','sicoob') NOT NULL,
      \`sandbox\` TINYINT(1) NOT NULL DEFAULT 1,
      \`client_id\` VARCHAR(255) NOT NULL,
      \`client_secret\` VARCHAR(255) NOT NULL,
      \`pix_cert_path\` VARCHAR(500) NULL,
      \`sicoob_cert_path\` VARCHAR(500) NULL,
      \`sicoob_cert_password\` VARCHAR(500) NULL,
      \`sicoob_numero_cooperativa\` VARCHAR(20) NULL,
      \`sicoob_numero_conta\` VARCHAR(20) NULL,
      \`sicoob_conta_cedente\` VARCHAR(20) NULL,
      \`sicoob_pix_key\` VARCHAR(255) NULL,
      \`sicoob_numero_contrato_cobranca\` VARCHAR(20) NULL COMMENT 'Numero do contrato de cobranca Sicoob',
      \`pix_key\` VARCHAR(255) NULL,
      \`auto_boleto\` TINYINT(1) NOT NULL DEFAULT 0,
      \`auto_boleto_months\` TINYINT UNSIGNED NOT NULL DEFAULT 6,
      \`block_days_after_due\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_gateway\` (\`gateway\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`internal_billing_config\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`pix_key\` VARCHAR(255) NOT NULL,
      \`pix_key_type\` ENUM('cpf','cnpj','email','phone','evp') NOT NULL,
      \`merchant_name\` VARCHAR(25) NOT NULL,
      \`merchant_city\` VARCHAR(15) NOT NULL,
      \`fine_percent\` DECIMAL(5,2) NOT NULL DEFAULT 2.00,
      \`daily_interest_percent\` DECIMAL(6,3) NOT NULL DEFAULT 0.033,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`company_settings\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`logo_url\` VARCHAR(500) NULL,
      \`logo_collapsed_url\` VARCHAR(500) NULL,
      \`logo_print_url\` VARCHAR(500) NULL,
      \`boleto_footer_message\` TEXT NULL,
      \`boleto_address\` VARCHAR(255) NULL,
      \`os_default_note\` TEXT NULL,
      \`allowed_due_days\` VARCHAR(100) NULL,
      \`signature_module_enabled\` TINYINT(1) NOT NULL DEFAULT 0,
      \`signature_cert_path\` VARCHAR(255) NULL,
      \`signature_cert_password\` TEXT NULL,
      \`signature_cert_pfx\` MEDIUMBLOB NULL,
      \`signature_cert_subject\` VARCHAR(255) NULL,
      \`signature_cert_not_after\` DATETIME NULL,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`client_documents\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NULL,
      \`filename\` VARCHAR(255) NOT NULL,
      \`filepath\` VARCHAR(500) NOT NULL,
      \`fileurl\` VARCHAR(500) NOT NULL,
      \`filetype\` VARCHAR(50) NOT NULL,
      \`filesize\` INT UNSIGNED NULL,
      \`description\` TEXT NULL,
      \`uploaded_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_client_id\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`client_notes\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`client_id\` INT UNSIGNED NOT NULL,
      \`contract_id\` INT UNSIGNED NULL,
      \`note\` TEXT NOT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_client_id\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`activity_logs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`client_id\` INT UNSIGNED NULL,
      \`contract_id\` INT UNSIGNED NULL,
      \`application\` VARCHAR(100) NOT NULL DEFAULT 'provix',
      \`user_id\` INT UNSIGNED NULL,
      \`user_name\` VARCHAR(150) NULL,
      \`related_object\` VARCHAR(255) NULL,
      \`action\` TEXT NOT NULL,
      \`ip_address\` VARCHAR(45) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_client_id\` (\`client_id\`),
      KEY \`idx_created_at\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`access_logs\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`user_name\` VARCHAR(150) NOT NULL,
      \`action\` ENUM('login_ok', 'login_failed', 'logout') NOT NULL,
      \`ip\` VARCHAR(45) NULL,
      \`device\` VARCHAR(50) NULL COMMENT 'Desktop ou Mobile',
      \`os\` VARCHAR(80) NULL,
      \`browser\` VARCHAR(80) NULL,
      \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_user_id\` (\`user_id\`),
      KEY \`idx_action\` (\`action\`),
      KEY \`idx_created_at\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`user_sessions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`logged_in_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`logged_out_at\` DATETIME NULL,
      \`last_seen_at\` DATETIME NULL,
      \`ip\` VARCHAR(45) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_user_active\` (\`user_id\`, \`logged_out_at\`),
      KEY \`idx_user_id\` (\`user_id\`),
      KEY \`idx_logged_out_at\` (\`logged_out_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`isp_settings\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`key\` VARCHAR(100) NOT NULL,
      \`value\` TEXT NULL,
      \`type\` ENUM('string','number','boolean','json') NOT NULL DEFAULT 'string',
      \`description\` VARCHAR(300) NULL,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_isp_settings_key\` (\`key\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`support_tickets\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`client_id\` INT UNSIGNED NULL,
      \`opened_by\` INT UNSIGNED NULL,
      \`assigned_to\` INT UNSIGNED NULL,
      \`title\` VARCHAR(200) NOT NULL,
      \`description\` TEXT NOT NULL,
      \`category\` ENUM('technical','financial','commercial','other') NOT NULL DEFAULT 'technical',
      \`priority\` ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
      \`status\` ENUM('open','in_progress','waiting','resolved','closed') NOT NULL DEFAULT 'open',
      \`resolved_at\` DATETIME NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`ticket_messages\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`ticket_id\` INT UNSIGNED NOT NULL,
      \`author_id\` INT UNSIGNED NULL,
      \`author_type\` ENUM('staff','client') NOT NULL DEFAULT 'staff',
      \`message\` TEXT NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_categories\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(100) NOT NULL,
      \`type\` ENUM('expense', 'revenue') NOT NULL,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = categoria fixa do sistema',
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_expense_subtypes\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`category_id\` INT UNSIGNED NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_expense_subtypes_category\` (\`category_id\`),
      CONSTRAINT \`fk_fin_expense_subtypes_category\`
        FOREIGN KEY (\`category_id\`) REFERENCES \`${schema}\`.\`fin_categories\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_accounts_payable\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`category_id\` INT UNSIGNED NOT NULL,
      \`subtype_id\` INT UNSIGNED NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`supplier\` VARCHAR(150) NULL COMMENT 'Nome do fornecedor',
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`due_date\` DATE NOT NULL,
      \`status\` ENUM('pending', 'paid', 'overdue', 'cancelled') NOT NULL DEFAULT 'pending',
      \`paid_at\` DATETIME NULL,
      \`paid_amount\` DECIMAL(10,2) NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_accounts_payable_category\` (\`category_id\`),
      KEY \`idx_fin_accounts_payable_status\` (\`status\`),
      KEY \`idx_fin_accounts_payable_due_date\` (\`due_date\`),
      CONSTRAINT \`fk_fin_accounts_payable_category\`
        FOREIGN KEY (\`category_id\`) REFERENCES \`${schema}\`.\`fin_categories\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_accounts_receivable\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('equipment_sale', 'service', 'other') NOT NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`client_id\` INT UNSIGNED NULL COMMENT 'Opcional — vinculo com cliente',
      \`client_name\` VARCHAR(150) NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`due_date\` DATE NOT NULL,
      \`status\` ENUM('pending', 'received', 'overdue', 'cancelled') NOT NULL DEFAULT 'pending',
      \`received_at\` DATETIME NULL,
      \`received_amount\` DECIMAL(10,2) NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_accounts_receivable_status\` (\`status\`),
      KEY \`idx_fin_accounts_receivable_due_date\` (\`due_date\`),
      KEY \`idx_fin_accounts_receivable_client\` (\`client_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_transactions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('income', 'expense') NOT NULL,
      \`category_id\` INT UNSIGNED NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`transaction_date\` DATE NOT NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_transactions_type\` (\`type\`),
      KEY \`idx_fin_transactions_date\` (\`transaction_date\`),
      KEY \`idx_fin_transactions_category\` (\`category_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_financing\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`type\` ENUM('vehicle', 'equipment', 'loan') NOT NULL
        COMMENT 'vehicle=Veiculo, equipment=Equipamento de Rede, loan=Emprestimo Bancario',
      \`description\` VARCHAR(255) NOT NULL,
      \`total_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Valor total financiado',
      \`down_payment\` DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT 'Valor de entrada',
      \`interest_rate\` DECIMAL(5,4) NOT NULL COMMENT 'Taxa de juros mensal ex: 0.0199 = 1.99%',
      \`iof\` DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT 'Valor do IOF',
      \`installments_count\` INT UNSIGNED NOT NULL COMMENT 'Numero de parcelas',
      \`start_date\` DATE NOT NULL COMMENT 'Data da primeira parcela',
      \`status\` ENUM('active', 'paid_off', 'cancelled') NOT NULL DEFAULT 'active',
      \`notes\` TEXT NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_financing_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_financing_installments\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`financing_id\` INT UNSIGNED NOT NULL,
      \`installment_number\` INT UNSIGNED NOT NULL COMMENT 'Numero da parcela ex: 1, 2, 3',
      \`due_date\` DATE NOT NULL,
      \`principal_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Valor do principal',
      \`interest_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Valor dos juros',
      \`total_amount\` DECIMAL(10,2) NOT NULL COMMENT 'Principal + juros',
      \`remaining_balance\` DECIMAL(10,2) NOT NULL COMMENT 'Saldo devedor apos pagamento',
      \`status\` ENUM('pending', 'paid', 'overdue') NOT NULL DEFAULT 'pending',
      \`paid_at\` DATETIME NULL,
      \`paid_amount\` DECIMAL(10,2) NULL,
      \`payment_method\` VARCHAR(50) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_fin_financing_installments_financing\` (\`financing_id\`),
      KEY \`idx_fin_financing_installments_status\` (\`status\`),
      KEY \`idx_fin_financing_installments_due_date\` (\`due_date\`),
      CONSTRAINT \`fk_fin_financing_installments_financing\`
        FOREIGN KEY (\`financing_id\`) REFERENCES \`${schema}\`.\`fin_financing\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_user_cashboxes\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`user_name\` VARCHAR(150) NOT NULL,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_fin_user_cashboxes_user\` (\`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`fin_user_cashbox_entries\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`cashbox_id\` INT UNSIGNED NOT NULL,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`invoice_id\` INT UNSIGNED NULL,
      \`client_id\` INT UNSIGNED NULL,
      \`client_name\` VARCHAR(150) NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`payment_method\` VARCHAR(50) NOT NULL,
      \`description\` VARCHAR(255) NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_fin_user_cashbox_entries_invoice_method\` (\`invoice_id\`, \`payment_method\`),
      KEY \`idx_fin_user_cashbox_entries_cashbox\` (\`cashbox_id\`),
      KEY \`idx_fin_user_cashbox_entries_user\` (\`user_id\`),
      KEY \`idx_fin_user_cashbox_entries_created\` (\`created_at\`),
      CONSTRAINT \`fk_fin_user_cashbox_entries_cashbox\`
        FOREIGN KEY (\`cashbox_id\`) REFERENCES \`${schema}\`.\`fin_user_cashboxes\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`invoice_manual_payment_parts\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`invoice_id\` INT UNSIGNED NOT NULL,
      \`payment_method\` VARCHAR(50) NOT NULL,
      \`amount\` DECIMAL(10,2) NOT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_invoice_manual_payment_parts\` (\`invoice_id\`, \`payment_method\`),
      KEY \`idx_invoice_manual_payment_parts_invoice\` (\`invoice_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`cpe_managers\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`vendor\` VARCHAR(32) NOT NULL DEFAULT 'genieacs',
      \`description\` VARCHAR(200) NOT NULL,
      \`url\` VARCHAR(500) NOT NULL,
      \`token_encrypted\` TEXT NULL,
      \`username_paths\` JSON NOT NULL,
      \`debug\` TINYINT(1) NOT NULL DEFAULT 0,
      \`show_wifi_password\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_enabled\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_wifi\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_dns\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_ping\` TINYINT(1) NOT NULL DEFAULT 0,
      \`portal_speedtest\` TINYINT(1) NOT NULL DEFAULT 0,
      \`filter_by_pop\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
      \`deleted_at\` DATETIME NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_cpe_managers_active\` (\`is_active\`, \`deleted_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${schema}\`.\`cpe_manager_pops\` (
      \`cpe_manager_id\` INT UNSIGNED NOT NULL,
      \`pop_id\` INT UNSIGNED NOT NULL,
      PRIMARY KEY (\`cpe_manager_id\`, \`pop_id\`),
      KEY \`idx_cpe_manager_pops_pop\` (\`pop_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of tables) {
    await conn.query(sql);
  }

  const [settingsCount] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`isp_settings\``,
  );
  if (settingsCount[0].c === 0) {
    await conn.query(`
      INSERT INTO \`${schema}\`.\`isp_settings\` (\`key\`, \`value\`, \`type\`, \`description\`) VALUES
        ('due_day_default', '10', 'number', 'Dia padrao de vencimento das faturas'),
        ('fine_percentage', '2.00', 'number', 'Percentual de multa por atraso'),
        ('interest_daily', '0.033', 'number', 'Juros diario por atraso (%)'),
        ('invoice_days_before', '5', 'number', 'Dias antes do vencimento para gerar fatura'),
        ('skip_weekend_blocking', '0', 'boolean', 'Se 1, nao suspende contratos em sabado/domingo'),
        ('support_email', '', 'string', 'E-mail de suporte ao cliente'),
        ('support_whatsapp', '', 'string', 'WhatsApp de suporte ao cliente')
    `);
  }

  const [finCatCount] = await conn.query(
    `SELECT COUNT(*) AS c FROM \`${schema}\`.\`fin_categories\``,
  );
  if (finCatCount[0].c === 0) {
    await conn.query(`
      INSERT INTO \`${schema}\`.\`fin_categories\` (\`name\`, \`type\`, \`is_default\`) VALUES
        ('Energia', 'expense', 1),
        ('Aluguel de Postes', 'expense', 1),
        ('Financiamento', 'expense', 1),
        ('Infraestrutura', 'expense', 1),
        ('Pessoal', 'expense', 1),
        ('Material e Equipamento', 'expense', 1),
        ('Servicos', 'expense', 1),
        ('Impostos', 'expense', 1),
        ('Outros', 'expense', 1),
        ('Venda de Equipamento', 'revenue', 1),
        ('Servico Avulso', 'revenue', 1),
        ('Outras Receitas', 'revenue', 1)
    `);
    await conn.query(`
      INSERT INTO \`${schema}\`.\`fin_expense_subtypes\` (\`category_id\`, \`name\`, \`is_default\`)
      SELECT id, 'Veiculo', 1 FROM \`${schema}\`.\`fin_categories\`
      WHERE name = 'Financiamento' AND is_default = 1
    `);
    await conn.query(`
      INSERT INTO \`${schema}\`.\`fin_expense_subtypes\` (\`category_id\`, \`name\`, \`is_default\`)
      SELECT id, 'Equipamento de Rede', 1 FROM \`${schema}\`.\`fin_categories\`
      WHERE name = 'Financiamento' AND is_default = 1
    `);
    await conn.query(`
      INSERT INTO \`${schema}\`.\`fin_expense_subtypes\` (\`category_id\`, \`name\`, \`is_default\`)
      SELECT id, 'Emprestimo Bancario', 1 FROM \`${schema}\`.\`fin_categories\`
      WHERE name = 'Financiamento' AND is_default = 1
    `);
  }

  const [existingAdmin] = await conn.query(
    `SELECT id FROM \`${schema}\`.isp_users WHERE role = 'admin' LIMIT 1`,
  );
  if (existingAdmin.length === 0) {
    const adminPassword = process.env.PROVIX_ADMIN_PASSWORD || generateAdminPassword();
    const hash = await bcrypt.hash(adminPassword, 10);
    const [result] = await conn.query(
      `
      INSERT INTO \`${schema}\`.isp_users
        (name, email, role, job_title, login, password_hash)
      VALUES ('Administrador', ?, 'admin', 'Administrador do Sistema', ?, ?)
    `,
      [`admin@${slug}.local`, `admin.${slug}`, hash],
    );
    console.log(`  Admin criado (id=${result.insertId}): login=admin.${slug}`);
    if (!process.env.PROVIX_ADMIN_PASSWORD) {
      console.log(`  Senha gerada: ${adminPassword}`);
    }
    console.log('  TROCAR A SENHA NO PRIMEIRO ACESSO!');
    await conn.query(
      `
      INSERT INTO \`${schema}\`.\`fin_user_cashboxes\` (\`user_id\`, \`user_name\`)
      VALUES (?, 'Administrador')
      `,
      [result.insertId],
    );
  }

  const root = getProvixRoot();
  fs.mkdirSync(path.join(root, 'uploads', slug, 'documentos'), { recursive: true });
  fs.mkdirSync(path.join(root, 'uploads', slug, 'empresa'), { recursive: true });
  console.log(`  Pastas de upload criadas para: ${slug}`);
}

module.exports = { createSchema };
