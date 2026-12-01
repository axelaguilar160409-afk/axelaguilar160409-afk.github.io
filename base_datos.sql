-- =====================================================================
-- CelulaRed - Base de datos para XAMPP (MySQL / MariaDB)
-- INSTALACIÓN NUEVA (primera vez):
--   phpMyAdmin (http://localhost/phpmyadmin) > pestaña "Importar"
--   > elegir este archivo > Importar.
-- Si ya tenías la tabla "mensajes" de una versión anterior, NO uses este
-- archivo: importa actualizar_base_datos.sql (conserva tus mensajes).
-- =====================================================================

CREATE DATABASE IF NOT EXISTS celulared
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE celulared;

-- Tabla donde se guardan las solicitudes del formulario de contacto
CREATE TABLE IF NOT EXISTS mensajes (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  folio       VARCHAR(20)  NULL,       -- CR-AAAAMMDD-00001 (lo genera guardar.php)
  nombre      VARCHAR(60)  NOT NULL,
  celular     CHAR(10)     NOT NULL,
  correo      VARCHAR(120) NOT NULL,
  asunto      VARCHAR(20)  NOT NULL,   -- cotizacion | apartado | pedido | otro
  entrega     VARCHAR(20)  NOT NULL,   -- domicilio | tienda
  mensaje     VARCHAR(500) NOT NULL,
  calle       VARCHAR(80)  NULL,       -- domicilio: solo si la entrega es a domicilio
  colonia     VARCHAR(60)  NULL,
  cp          CHAR(5)      NULL,
  ciudad      VARCHAR(60)  NULL,
  cuenta_pago CHAR(10)     NULL,       -- cuenta aleatoria (simulada) para el pago con tarjeta
  creado_en   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_folio (folio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
