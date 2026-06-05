import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class SchemaService {
  async createProviderSchema(slug: string, dataSource: DataSource): Promise<void> {
    const schema = `provix_isp_${slug}`;

    await dataSource.query(
      `CREATE DATABASE IF NOT EXISTS \`${schema}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );

    await dataSource.query(
      `GRANT ALL PRIVILEGES ON \`${schema}\`.* TO 'provix'@'localhost'`,
    );
    await dataSource.query(`FLUSH PRIVILEGES`);

    // isp_users
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`isp_users\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`name\` VARCHAR(120) NOT NULL,
        \`email\` VARCHAR(180) NOT NULL,
        \`password_hash\` VARCHAR(255) NOT NULL,
        \`role\` ENUM('admin','operator','financial','support') NOT NULL DEFAULT 'operator',
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`avatar_url\` VARCHAR(500) NULL,
        \`last_login_at\` DATETIME NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_isp_users_email\` (\`email\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // clients
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`clients\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`name\` VARCHAR(150) NOT NULL,
        \`cpf_cnpj\` VARCHAR(18) NULL,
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
        \`address_zip\` VARCHAR(9) NULL,
        \`address_lat\` DECIMAL(10,7) NULL,
        \`address_lng\` DECIMAL(10,7) NULL,
        \`notes\` TEXT NULL,
        \`created_by\` CHAR(36) NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_clients_status\` (\`status\`),
        KEY \`idx_clients_cpf_cnpj\` (\`cpf_cnpj\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // service_plans
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`service_plans\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`name\` VARCHAR(100) NOT NULL,
        \`description\` TEXT NULL,
        \`download_mbps\` INT NOT NULL DEFAULT 0,
        \`upload_mbps\` INT NOT NULL DEFAULT 0,
        \`price\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        \`mikrotik_profile\` VARCHAR(100) NULL COMMENT 'Nome do profile PPPoE no Mikrotik',
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // contracts
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`contracts\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`client_id\` CHAR(36) NOT NULL,
        \`service_plan_id\` CHAR(36) NOT NULL,
        \`status\` ENUM('inactive','active','suspended','cancelled') NOT NULL DEFAULT 'inactive',
        \`due_day\` TINYINT NOT NULL DEFAULT 10,
        \`price\` DECIMAL(10,2) NOT NULL,
        \`start_date\` DATE NOT NULL,
        \`end_date\` DATE NULL,
        \`pppoe_username\` VARCHAR(100) NULL,
        \`pppoe_password\` VARCHAR(100) NULL,
        \`ip_address\` VARCHAR(45) NULL,
        \`mac_address\` VARCHAR(17) NULL,
        \`notes\` TEXT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_contracts_client\` (\`client_id\`),
        KEY \`idx_contracts_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`pppoe_sessions\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`contract_id\` CHAR(36) NOT NULL,
        \`pppoe_username\` VARCHAR(100) NOT NULL,
        \`nas_id\` CHAR(36) NULL,
        \`ip_address\` VARCHAR(45) NULL,
        \`interface\` VARCHAR(100) NULL,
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
        KEY \`idx_pppoe_username\` (\`pppoe_username\`),
        KEY \`idx_connected_at\` (\`connected_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // invoices
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`invoices\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`contract_id\` CHAR(36) NOT NULL,
        \`client_id\` CHAR(36) NOT NULL,
        \`reference_month\` CHAR(7) NOT NULL COMMENT 'YYYY-MM',
        \`amount\` DECIMAL(10,2) NOT NULL,
        \`discount\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        \`fine\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        \`interest\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        \`total\` DECIMAL(10,2) NOT NULL,
        \`status\` ENUM('pending','paid','overdue','cancelled') NOT NULL DEFAULT 'pending',
        \`due_date\` DATE NOT NULL,
        \`paid_at\` DATETIME NULL,
        \`payment_method\` VARCHAR(50) NULL,
        \`notes\` TEXT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_invoices_client\` (\`client_id\`),
        KEY \`idx_invoices_status\` (\`status\`),
        KEY \`idx_invoices_due_date\` (\`due_date\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // support_tickets
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`support_tickets\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`client_id\` CHAR(36) NULL,
        \`opened_by\` CHAR(36) NULL,
        \`assigned_to\` CHAR(36) NULL,
        \`title\` VARCHAR(200) NOT NULL,
        \`description\` TEXT NOT NULL,
        \`category\` ENUM('technical','financial','commercial','other') NOT NULL DEFAULT 'technical',
        \`priority\` ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
        \`status\` ENUM('open','in_progress','waiting','resolved','closed') NOT NULL DEFAULT 'open',
        \`resolved_at\` DATETIME NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_tickets_status\` (\`status\`),
        KEY \`idx_tickets_client\` (\`client_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // ticket_messages
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`ticket_messages\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`ticket_id\` CHAR(36) NOT NULL,
        \`author_id\` CHAR(36) NULL,
        \`author_type\` ENUM('staff','client') NOT NULL DEFAULT 'staff',
        \`message\` TEXT NOT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_ticket_messages_ticket\` (\`ticket_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // mikrotik_routers
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`mikrotik_routers\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`name\` VARCHAR(100) NOT NULL,
        \`host\` VARCHAR(100) NOT NULL,
        \`port\` SMALLINT UNSIGNED NOT NULL DEFAULT 8728,
        \`username\` VARCHAR(100) NOT NULL,
        \`password_encrypted\` VARCHAR(500) NOT NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`last_sync_at\` DATETIME NULL,
        \`notes\` TEXT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // network_nodes
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`network_nodes\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`name\` VARCHAR(100) NOT NULL,
        \`type\` ENUM('olt','onu','switch','router','cto','ceo','other') NOT NULL DEFAULT 'other',
        \`brand\` VARCHAR(80) NULL,
        \`model\` VARCHAR(80) NULL,
        \`ip_address\` VARCHAR(45) NULL,
        \`mac_address\` VARCHAR(17) NULL,
        \`address_street\` VARCHAR(200) NULL,
        \`address_number\` VARCHAR(20) NULL,
        \`address_city\` VARCHAR(100) NULL,
        \`address_lat\` DECIMAL(10,7) NULL,
        \`address_lng\` DECIMAL(10,7) NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`notes\` TEXT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // isp_settings
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS \`${schema}\`.\`isp_settings\` (
        \`id\` CHAR(36) NOT NULL DEFAULT (UUID()),
        \`key\` VARCHAR(100) NOT NULL,
        \`value\` TEXT NULL,
        \`type\` ENUM('string','number','boolean','json') NOT NULL DEFAULT 'string',
        \`description\` VARCHAR(300) NULL,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_isp_settings_key\` (\`key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Insert default settings
    await dataSource.query(`
      INSERT INTO \`${schema}\`.\`isp_settings\` (\`id\`, \`key\`, \`value\`, \`type\`, \`description\`) VALUES
        (UUID(), 'due_day_default', '10', 'number', 'Dia padrão de vencimento das faturas'),
        (UUID(), 'fine_percentage', '2.00', 'number', 'Percentual de multa por atraso'),
        (UUID(), 'interest_daily', '0.033', 'number', 'Juros diário por atraso (%)'),
        (UUID(), 'invoice_days_before', '5', 'number', 'Dias antes do vencimento para gerar fatura'),
        (UUID(), 'support_email', '', 'string', 'E-mail de suporte ao cliente'),
        (UUID(), 'support_whatsapp', '', 'string', 'WhatsApp de suporte ao cliente')
    `);
  }
}
