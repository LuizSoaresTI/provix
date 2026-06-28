-- Fixture minima: conta Gerencianet/Efi (sem valores reais de token)
CREATE TABLE `sis_boleto` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `utilizar` varchar(10) NOT NULL,
  `banco` varchar(32) DEFAULT NULL,
  `gateway` varchar(5) DEFAULT 'f2b',
  `nome` varchar(50) DEFAULT 'conta teste',
  `delconta` enum('s','n') DEFAULT 'n',
  `token_gnet` varchar(32) DEFAULT NULL,
  `cliente_id_gnet` varchar(64) DEFAULT NULL,
  `cliente_secret_gnet` varchar(64) DEFAULT NULL,
  `id_conta_gnet` varchar(32) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

INSERT INTO `sis_boleto` VALUES
(1,'apiboleto','gnet.php','gnet','EFI Teste','n',NULL,'client_id_test','client_secret_test','conta_test');
