-- =====================================================================
-- CelulaRed - ACTUALIZACIÓN de la tabla "mensajes" (conserva tus datos)
-- Agrega las columnas del folio, el domicilio y la cuenta de pago.
-- Uso: phpMyAdmin > clic en la base "celulared" (izquierda) > pestaña
--      "Importar" > elegir este archivo > Importar.
-- Requiere MariaDB (es el que trae XAMPP). Se puede ejecutar más de una vez.
-- =====================================================================

USE celulared;

ALTER TABLE mensajes
  ADD COLUMN IF NOT EXISTS folio       VARCHAR(20) NULL AFTER id,
  ADD COLUMN IF NOT EXISTS calle       VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS colonia     VARCHAR(60) NULL,
  ADD COLUMN IF NOT EXISTS cp          CHAR(5)     NULL,
  ADD COLUMN IF NOT EXISTS ciudad      VARCHAR(60) NULL,
  ADD COLUMN IF NOT EXISTS cuenta_pago CHAR(10)    NULL;

-- El folio no se puede repetir
CREATE UNIQUE INDEX IF NOT EXISTS uq_folio ON mensajes (folio);
