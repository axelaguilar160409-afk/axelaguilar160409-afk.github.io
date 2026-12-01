<?php
/* =====================================================================
   conexion.php  ->  Conexión a MySQL con PDO
   Valores por defecto de XAMPP: usuario "root" y SIN contraseña.
   Si tu MySQL tiene contraseña, escríbela en $clave.
   ===================================================================== */
function conectar(): PDO {
    $servidor = 'localhost';
    $baseDatos = 'celulared';
    $usuario = 'root';
    $clave = '';

    return new PDO(
        "mysql:host=$servidor;dbname=$baseDatos;charset=utf8mb4",
        $usuario,
        $clave,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,          // los errores lanzan excepción
            PDO::ATTR_EMULATE_PREPARES => false,                  // consultas preparadas reales
        ]
    );
}
