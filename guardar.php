<?php
/* =====================================================================
   guardar.php  ->  Recibe el formulario de contacto y lo guarda en MySQL
   - Solo acepta POST
   - Vuelve a validar TODO en el servidor (nunca confiar solo en el JS)
   - Usa consultas preparadas (evita inyección SQL)
   - Genera el FOLIO de cada solicitud (CR-AAAAMMDD-00001)
   - Si la entrega es a domicilio: guarda el domicilio y genera un NÚMERO DE CUENTA
     aleatorio de 10 dígitos para el pago (simulación académica, no es una cuenta real)
   - Responde siempre en JSON:
       {"ok":true,"folio":"CR-...","cuenta":"..."}  (cuenta es null si recoge en tienda)
       {"ok":false,"error":"..."}
   ===================================================================== */
header('Content-Type: application/json; charset=utf-8');

/* Envía la respuesta en formato JSON y termina el script.
   $ok     -> true si se guardó el mensaje, false si hubo un error
   $error  -> texto del error (solo cuando $ok es false)
   $codigo -> código HTTP: 200 correcto, 405 método incorrecto, 422 datos no válidos, 500 error del servidor
   $extra  -> datos adicionales para la respuesta correcta (folio y cuenta) */
function responder(bool $ok, string $error = '', int $codigo = 200, array $extra = []): void {
    http_response_code($codigo);
    $cuerpo = $ok ? ['ok' => true] + $extra : ['ok' => false, 'error' => $error];
    echo json_encode($cuerpo, JSON_UNESCAPED_UNICODE);
    exit;
}

/* Genera un número de cuenta totalmente aleatorio (10 dígitos, el primero distinto de 0).
   random_int() usa un generador criptográficamente seguro. */
function generarCuenta(int $digitos = 10): string {
    $cuenta = (string) random_int(1, 9);
    for ($i = 1; $i < $digitos; $i++) {
        $cuenta .= (string) random_int(0, 9);
    }
    return $cuenta;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responder(false, 'Método no permitido.', 405);
}

/* 1. Leer y limpiar los campos (los mismos "name" de contacto.html) */
$campos = ['nombre', 'celular', 'correo', 'asunto', 'entrega', 'mensaje', 'calle', 'colonia', 'cp', 'ciudad'];
$d = [];
foreach ($campos as $campo) {
    $d[$campo] = trim((string)($_POST[$campo] ?? ''));
}
$esDomicilio = ($d['entrega'] === 'domicilio');

/* 2. Validar en el servidor */
$errores = [];
if (mb_strlen($d['nombre']) < 5 || mb_strlen($d['nombre']) > 60
    || !preg_match('/^[A-Za-zÁÉÍÓÚáéíóúÑñÜü ]+$/u', $d['nombre'])) {
    $errores[] = 'Nombre no válido.';
}
if (!preg_match('/^[0-9]{10}$/', $d['celular'])) {
    $errores[] = 'El celular debe tener 10 dígitos.';
}
if (!filter_var($d['correo'], FILTER_VALIDATE_EMAIL) || mb_strlen($d['correo']) > 120) {
    $errores[] = 'Correo no válido.';
}
if (!in_array($d['asunto'], ['cotizacion', 'apartado', 'pedido', 'otro'], true)) {
    $errores[] = 'Asunto no válido.';
}
if (!in_array($d['entrega'], ['domicilio', 'tienda'], true)) {
    $errores[] = 'Modo de entrega no válido.';
}
if (mb_strlen($d['mensaje']) < 10 || mb_strlen($d['mensaje']) > 500) {
    $errores[] = 'El mensaje debe tener entre 10 y 500 caracteres.';
}
/* El domicilio solo es obligatorio si la entrega es a domicilio */
if ($esDomicilio) {
    if (mb_strlen($d['calle']) < 5 || mb_strlen($d['calle']) > 80) {
        $errores[] = 'La calle y el número deben tener entre 5 y 80 caracteres.';
    }
    if (mb_strlen($d['colonia']) < 3 || mb_strlen($d['colonia']) > 60) {
        $errores[] = 'La colonia debe tener entre 3 y 60 caracteres.';
    }
    if (!preg_match('/^[0-9]{5}$/', $d['cp'])) {
        $errores[] = 'El código postal debe tener 5 dígitos.';
    }
    if (mb_strlen($d['ciudad']) < 3 || mb_strlen($d['ciudad']) > 60) {
        $errores[] = 'La ciudad debe tener entre 3 y 60 caracteres.';
    }
}
if ($errores) {
    responder(false, implode(' ', $errores), 422);
}

/* 3. Guardar en la base de datos (INSERT + folio dentro de una transacción) */
try {
    require __DIR__ . '/conexion.php';
    $pdo = conectar();
    $pdo->beginTransaction();

    // La cuenta de pago solo se genera para la entrega a domicilio
    $cuenta = $esDomicilio ? generarCuenta() : null;

    $sql = 'INSERT INTO mensajes (nombre, celular, correo, asunto, entrega, mensaje, calle, colonia, cp, ciudad, cuenta_pago)
            VALUES (:nombre, :celular, :correo, :asunto, :entrega, :mensaje, :calle, :colonia, :cp, :ciudad, :cuenta_pago)';
    $pdo->prepare($sql)->execute([
        'nombre'      => $d['nombre'],
        'celular'     => $d['celular'],
        'correo'      => $d['correo'],
        'asunto'      => $d['asunto'],
        'entrega'     => $d['entrega'],
        'mensaje'     => $d['mensaje'],
        'calle'       => $esDomicilio ? $d['calle'] : null,
        'colonia'     => $esDomicilio ? $d['colonia'] : null,
        'cp'          => $esDomicilio ? $d['cp'] : null,
        'ciudad'      => $esDomicilio ? $d['ciudad'] : null,
        'cuenta_pago' => $cuenta,
    ]);

    // El folio se arma con la fecha y el id del registro, así nunca se repite
    $id = (int) $pdo->lastInsertId();
    $folio = 'CR-' . date('Ymd') . '-' . str_pad((string) $id, 5, '0', STR_PAD_LEFT);
    $pdo->prepare('UPDATE mensajes SET folio = :folio WHERE id = :id')
        ->execute(['folio' => $folio, 'id' => $id]);

    $pdo->commit();
    responder(true, '', 200, ['folio' => $folio, 'cuenta' => $cuenta]);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();                       // si algo falla, no queda un registro a medias
    }
    // No se muestra el detalle técnico al visitante; se guarda en el log de PHP.
    error_log('CelulaRed guardar.php: ' . $e->getMessage());
    responder(false, 'No se pudo guardar el mensaje en la base de datos.', 500);
}
