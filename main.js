/* =====================================================================
   ACT 20 - ETAPAS 3 y 5: Lógica Cliente (JavaScript) + envío a la base de datos
   Archivo: main.js  (vinculado en las 3 páginas con <script src="main.js" defer>)
   ---------------------------------------------------------------------
   Puntos de la rúbrica que cubre este archivo:
     [E3-1] main.js vinculado a index.html, productos.html y contacto.html
     [E3-2] Menú hamburguesa interactivo en móvil (evento click)
     [E3-3] Validación JS completa del formulario de contacto antes del envío
     [E3-4] Validación efectiva de email, teléfono y campos obligatorios,
            con mensajes visuales (texto de error + alerta resumen)
     [E5]   Envío del formulario a la base de datos (Supabase o guardar.php con PHP + MySQL)
   ---------------------------------------------------------------------
   Estructura del archivo:
     1. guardarMensaje()     -> envía los datos a guardar.php con fetch
     2. iniciarMenu()        -> menú hamburguesa (clic, tecla Esc, cambio de tamaño)
     3. reglas / validarCampo() / mostrarError() -> validación campo por campo
     4. iniciarFormulario()  -> evento submit, alertas y envío
     5. DOMContentLoaded     -> arranca todo cuando el HTML ya cargó
   ===================================================================== */

"use strict"; // modo estricto: evita errores silenciosos

/* Marca el documento como "con JavaScript". El CSS usa esta clase para
   ocultar el menú SOLO si JS está activo (si JS falla, el menú sigue visible). */
document.documentElement.classList.add("js");


/* =====================================================================
   ETAPA 5 (extra): CONEXIÓN A BASE DE DATOS
   ---------------------------------------------------------------------
   Hay DOS destinos para guardar las solicitudes del formulario:
     A) SUPABASE (PostgreSQL en la nube): funciona también en GitHub Pages.
        Se llama a la función registrar_mensaje de la base de datos, que valida,
        guarda, genera el folio y (si es a domicilio) la cuenta de pago.
     B) PHP + MySQL (XAMPP): guardar.php hace lo mismo en el servidor local.
   Se usa Supabase cuando USAR_SUPABASE es true y la librería cargó; si no,
   se usa guardar.php. Para la demostración en XAMPP basta con poner false.
   (Para el modo B la página debe abrirse en http://localhost/celulared/...)
   ===================================================================== */
const SUPABASE_URL = "https://igxrqntowemmnkyqnjeq.supabase.co";
const SUPABASE_KEY = "sb_publishable_7ul2egikdEft01-8_kluhw_8FU_F5bS";   // llave PÚBLICA (publishable): la protege RLS
const USAR_SUPABASE = true;
const API_GUARDAR = "guardar.php";

/* Cliente de Supabase (null si la librería no cargó o se desactivó) */
const db = (USAR_SUPABASE && typeof window.supabase !== "undefined")
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

/* Envía una solicitud de contacto.
   Devuelve un objeto:
     { ok: true,  folio: "CR-...", cuenta: "..." }  -> se guardó (cuenta viene vacía si no hay entrega a domicilio)
     { ok: false, error: "texto del error" }        -> falló */
async function guardarMensaje(datos) {
  try {
    let resultado;

    if (db) {
      // Modo A: función registrar_mensaje de Supabase (los parámetros empiezan con p_)
      const { data, error } = await db.rpc("registrar_mensaje", {
        p_nombre: datos.nombre,
        p_celular: datos.celular,
        p_correo: datos.correo,
        p_asunto: datos.asunto,
        p_entrega: datos.entrega,
        p_mensaje: datos.mensaje,
        p_calle: datos.calle || null,
        p_colonia: datos.colonia || null,
        p_cp: datos.cp || null,
        p_ciudad: datos.ciudad || null
      });
      if (error) throw error;
      resultado = data;
    } else {
      // Modo B: guardar.php (PHP + MySQL), siempre responde JSON
      const formData = new FormData();
      Object.entries(datos).forEach(([clave, valor]) => formData.append(clave, valor));
      const respuesta = await fetch(API_GUARDAR, { method: "POST", body: formData });
      resultado = await respuesta.json();
    }

    if (!resultado.ok) {
      return { ok: false, error: resultado.error || "No se pudo enviar el mensaje. Intenta de nuevo." };
    }
    return { ok: true, folio: resultado.folio, cuenta: resultado.cuenta || "" };
  } catch (e) {
    // Sin conexión, sin servidor PHP o error de la base de datos
    return { ok: false, error: "No se pudo conectar con el servidor. Intenta de nuevo más tarde." };
  }
}


/* =====================================================================
   [E3-2] 1. MENÚ HAMBURGUESA
   ===================================================================== */
function iniciarMenu() {
  const boton = document.querySelector(".menu-toggle");
  const menu = document.querySelector("#menu-principal");

  // Si la página no tiene el botón o el menú, no hacemos nada
  if (!boton || !menu) return;

  // Abre o cierra el menú y mantiene sincronizado el atributo ARIA
  function alternarMenu(abrir) {
    menu.classList.toggle("abierto", abrir);
    boton.setAttribute("aria-expanded", String(abrir));
    boton.setAttribute("aria-label", abrir ? "Cerrar menú" : "Abrir menú");
  }

  // EVENTO CLICK del botón hamburguesa
  boton.addEventListener("click", () => {
    const estaAbierto = menu.classList.contains("abierto");
    alternarMenu(!estaAbierto);
  });

  // Al elegir un enlace, el menú se cierra
  menu.addEventListener("click", (evento) => {
    if (evento.target.closest("a")) alternarMenu(false);
  });

  // Con la tecla Escape también se cierra (accesibilidad)
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape") alternarMenu(false);
  });

  // Si la ventana crece a tablet/laptop, se reinicia el estado del menú
  window.matchMedia("(min-width: 768px)").addEventListener("change", (e) => {
    if (e.matches) alternarMenu(false);
  });
}


/* =====================================================================
   [E3-3][E3-4] 2. VALIDACIÓN DEL FORMULARIO DE CONTACTO
   ===================================================================== */

/* Expresiones regulares */
const REGEX_NOMBRE = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü ]+$/;        // solo letras y espacios
const REGEX_CELULAR = /^[0-9]{10}$/;                       // exactamente 10 dígitos
const REGEX_CP = /^[0-9]{5}$/;                             // código postal de 5 dígitos
const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;    // usuario@dominio.ext

/* Reglas por campo: cada función devuelve "" si es válido,
   o el texto del error si no lo es. */
const reglas = {
  nombre(valor) {
    const v = valor.trim();
    if (v === "") return "El nombre es obligatorio.";
    if (v.length < 5) return "Escribe tu nombre completo (mínimo 5 caracteres).";
    if (!REGEX_NOMBRE.test(v)) return "El nombre solo puede tener letras y espacios.";
    return "";
  },
  celular(valor) {
    const v = valor.trim();
    if (v === "") return "El número de celular es obligatorio.";
    if (!REGEX_CELULAR.test(v)) return "Escribe exactamente 10 dígitos, sin espacios ni guiones.";
    return "";
  },
  correo(valor) {
    const v = valor.trim();
    if (v === "") return "El correo electrónico es obligatorio.";
    if (!REGEX_CORREO.test(v)) return "Escribe un correo válido, por ejemplo tucorreo@ejemplo.com.";
    return "";
  },
  asunto(valor) {
    return valor === "" ? "Selecciona un asunto." : "";
  },
  entrega(valor) {
    return valor === "" ? "Selecciona el modo de entrega." : "";
  },
  mensaje(valor) {
    const v = valor.trim();
    if (v === "") return "El mensaje es obligatorio.";
    if (v.length < 10) return "El mensaje debe tener al menos 10 caracteres.";
    return "";
  },
  /* Campos del domicilio (solo se validan cuando están visibles) */
  calle(valor) {
    const v = valor.trim();
    if (v === "") return "La calle y el número son obligatorios.";
    if (v.length < 5) return "Escribe la calle y el número completos (mínimo 5 caracteres).";
    return "";
  },
  colonia(valor) {
    const v = valor.trim();
    if (v === "") return "La colonia es obligatoria.";
    if (v.length < 3) return "Escribe el nombre de la colonia.";
    return "";
  },
  cp(valor) {
    const v = valor.trim();
    if (v === "") return "El código postal es obligatorio.";
    if (!REGEX_CP.test(v)) return "El código postal debe tener exactamente 5 dígitos.";
    return "";
  },
  ciudad(valor) {
    const v = valor.trim();
    if (v === "") return "La ciudad es obligatoria.";
    if (v.length < 3) return "Escribe el nombre de la ciudad.";
    return "";
  },
  acepto(_valor, campo) {
    return campo.checked ? "" : "Debes aceptar el aviso de privacidad.";
  }
};

/* Muestra u oculta el mensaje de error de UN campo */
function mostrarError(campo, texto) {
  // El mensaje de error se crea una sola vez, justo después del campo
  // (o después de su <label> si es el checkbox)
  const contenedor = campo.type === "checkbox" ? campo.closest("label") : campo;
  let mensaje = document.getElementById("error-" + campo.id);

  if (!mensaje) {
    mensaje = document.createElement("p");
    mensaje.id = "error-" + campo.id;
    mensaje.className = "mensaje-error";
    contenedor.insertAdjacentElement("afterend", mensaje);
  }

  mensaje.textContent = texto;
  mensaje.hidden = texto === "";

  // Estado visual y accesible del campo
  campo.classList.toggle("invalido", texto !== "");
  campo.classList.toggle("valido", texto === "" && campo.type !== "checkbox");
  campo.setAttribute("aria-invalid", String(texto !== ""));
  campo.setAttribute("aria-describedby", mensaje.id);
}

/* Valida UN campo; devuelve true si es válido */
function validarCampo(campo) {
  const regla = reglas[campo.name];
  if (!regla) return true;
  const error = regla(campo.value, campo);
  mostrarError(campo, error);
  return error === "";
}

/* Muestra el comprobante después de enviar: número de folio y, si eligió entrega
   a domicilio, el número de cuenta para el pago y el domicilio capturado.
   Se arma con textContent (nunca innerHTML) para que lo escrito por el usuario no se ejecute como código. */
function mostrarComprobante(alerta, resultado, datos) {
  const caja = document.createElement("section");
  caja.id = "comprobante";
  caja.className = "comprobante";
  caja.setAttribute("aria-label", "Comprobante de tu solicitud");

  const titulo = document.createElement("h2");
  titulo.textContent = "Comprobante de tu solicitud";
  caja.appendChild(titulo);

  const lista = document.createElement("dl");
  function fila(etiqueta, valor, clase) {
    const dt = document.createElement("dt");
    dt.textContent = etiqueta;
    const dd = document.createElement("dd");
    dd.textContent = valor;
    if (clase) dd.className = clase;
    lista.append(dt, dd);
  }

  fila("Número de folio", resultado.folio, "folio-valor");
  if (resultado.cuenta) {   // solo viene cuando la entrega es a domicilio
    fila("Número de cuenta para el pago con tarjeta", resultado.cuenta);
    fila("Domicilio de entrega", datos.calle + ", " + datos.colonia + ", C.P. " + datos.cp + ", " + datos.ciudad);
  }
  caja.appendChild(lista);

  const nota = document.createElement("p");
  nota.textContent = resultado.cuenta
    ? "Guarda tu folio y tu número de cuenta. Esta cuenta es ficticia (simulación académica): no se realiza ningún cargo real."
    : "Guarda tu folio: con él un asesor dará seguimiento a tu solicitud.";
  caja.appendChild(nota);

  alerta.insertAdjacentElement("afterend", caja);
}

function iniciarFormulario() {
  const formulario = document.querySelector(".formulario");
  if (!formulario) return; // solo existe en contacto.html

  // Desactiva la validación nativa del navegador para usar la nuestra
  formulario.setAttribute("novalidate", "");

  const campos = Array.from(formulario.querySelectorAll("input, select, textarea"));

  /* ---------- Domicilio de entrega: se muestra solo si elige "Entrega a domicilio" ---------- */
  const selectEntrega = formulario.entrega;
  const domicilio = document.getElementById("domicilio");
  const camposDomicilio = domicilio ? Array.from(domicilio.querySelectorAll("input")) : [];

  function actualizarDomicilio() {
    if (!domicilio) return;
    const visible = selectEntrega.value === "domicilio";
    domicilio.hidden = !visible;
    camposDomicilio.forEach((campo) => {
      campo.required = visible;               // obligatorio solo mientras está visible
      if (!visible) {                         // al ocultarlo se limpian errores y estilos
        campo.classList.remove("valido", "invalido");
        campo.removeAttribute("aria-invalid");
        const aviso = document.getElementById("error-" + campo.id);
        if (aviso) aviso.hidden = true;
      }
    });
  }
  selectEntrega.addEventListener("change", actualizarDomicilio);
  actualizarDomicilio();

  // Caja de alertas (resumen general). role="alert" la anuncia a lectores de pantalla.
  const alerta = document.createElement("p");
  alerta.className = "alerta-formulario";
  alerta.setAttribute("role", "alert");
  alerta.hidden = true;
  formulario.insertAdjacentElement("afterbegin", alerta);

  // Validación en tiempo real: al salir del campo (blur) y al escribir
  campos.forEach((campo) => {
    campo.addEventListener("blur", () => validarCampo(campo));
    const evento = campo.tagName === "SELECT" || campo.type === "checkbox" ? "change" : "input";
    campo.addEventListener(evento, () => {
      // Solo revalida al escribir si el campo ya mostró un error antes
      if (campo.classList.contains("invalido") || evento === "change") validarCampo(campo);
    });
  });

  // EVENTO SUBMIT: se valida TODO antes de enviar
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault(); // detiene el envío hasta validar

    // Solo se validan los campos visibles (el domicilio se omite si no hay entrega a domicilio)
    const activos = campos.filter((campo) => !campo.closest("fieldset[hidden]"));
    const invalidos = activos.filter((campo) => !validarCampo(campo));

    if (invalidos.length > 0) {
      alerta.className = "alerta-formulario alerta-error";
      alerta.textContent = "Revisa el formulario: hay " + invalidos.length +
        (invalidos.length === 1 ? " campo con error." : " campos con error.");
      alerta.hidden = false;
      invalidos[0].focus(); // lleva el cursor al primer error
      return;
    }

    // Todo correcto: se envía el mensaje a guardar.php (MySQL).
    const boton = formulario.querySelector("button[type=submit]");
    boton.disabled = true;                 // evita envíos dobles
    boton.textContent = "Enviando...";

    // Datos que se envían a guardar.php
    const datos = {
      nombre: formulario.nombre.value.trim(),
      celular: formulario.celular.value.trim(),
      correo: formulario.correo.value.trim(),
      asunto: formulario.asunto.value,
      entrega: formulario.entrega.value,
      mensaje: formulario.mensaje.value.trim()
    };
    if (datos.entrega === "domicilio") {      // el domicilio solo viaja si es entrega a domicilio
      datos.calle = formulario.calle.value.trim();
      datos.colonia = formulario.colonia.value.trim();
      datos.cp = formulario.cp.value.trim();
      datos.ciudad = formulario.ciudad.value.trim();
    }

    const resultado = await guardarMensaje(datos);

    boton.disabled = false;
    boton.textContent = "Enviar mensaje";

    const anterior = document.getElementById("comprobante");   // quita un comprobante previo
    if (anterior) anterior.remove();

    if (!resultado.ok) {                   // falló: se conservan los datos escritos
      alerta.className = "alerta-formulario alerta-error";
      alerta.textContent = resultado.error;
      alerta.hidden = false;
      return;
    }

    alerta.className = "alerta-formulario alerta-exito";
    alerta.textContent = "¡Gracias! Tu mensaje fue enviado. Un asesor te responderá pronto.";
    alerta.hidden = false;
    mostrarComprobante(alerta, resultado, datos);   // folio (y cuenta si es a domicilio)
    formulario.reset();
    actualizarDomicilio();                          // vuelve a ocultar el domicilio

    // Limpia los estilos y mensajes de validación
    campos.forEach((campo) => {
      campo.classList.remove("valido", "invalido");
      campo.removeAttribute("aria-invalid");
      const mensaje = document.getElementById("error-" + campo.id);
      if (mensaje) mensaje.hidden = true;
    });
    alerta.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}


/* =====================================================================
   3. ARRANQUE (cuando el HTML ya está cargado)
   ===================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  iniciarMenu();
  iniciarFormulario();
});
