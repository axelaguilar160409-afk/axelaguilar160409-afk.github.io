/* =====================================================================
   ACT 20 - ETAPA 3: Lógica Cliente (JavaScript)
   Archivo: main.js  (vinculado en las 3 páginas con <script defer>)
   ---------------------------------------------------------------------
   Puntos de la rúbrica que cubre este archivo:
     [E3-1] main.js vinculado a index.html, productos.html y contacto.html
     [E3-2] Menú hamburguesa interactivo en móvil (evento click)
     [E3-3] Validación JS completa del formulario de contacto antes del envío
     [E3-4] Validación efectiva de email, teléfono y campos obligatorios,
            con mensajes visuales (texto de error + alerta resumen)
   ===================================================================== */

"use strict"; // modo estricto: evita errores silenciosos

/* Marca el documento como "con JavaScript". El CSS usa esta clase para
   ocultar el menú SOLO si JS está activo (si JS falla, el menú sigue visible). */
document.documentElement.classList.add("js");


/* =====================================================================
   ETAPA 5 (extra): CONEXIÓN A SUPABASE
   ---------------------------------------------------------------------
   1. Crea tu proyecto en supabase.com y ejecuta supabase-setup.sql
   2. Pega aquí tu Project URL y tu PUBLISHABLE key (sb_publishable_...)
   NUNCA pegues aquí la "secret key" ni la "service_role".
   La publishable key sí es pública: la protege el RLS de la base de datos.
   ===================================================================== */
const SUPABASE_URL = "ilaluutajqdtvqxyhtwm";
const SUPABASE_KEY = "sb_publishable_m4YOq51mspw3GIMDYjHbtw_M2Rm2iXk";

/* Crea el cliente solo si la librería cargó y ya pusiste tus datos */
const supabaseListo =
  typeof window.supabase !== "undefined" &&
  !SUPABASE_URL.includes("TU-PROYECTO") &&
  !SUPABASE_KEY.includes("TU_LLAVE");
const db = supabaseListo ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

/* Guarda un mensaje de contacto en la tabla "mensajes".
   Devuelve "" si todo salió bien, o el texto del error. */
async function guardarMensaje(datos) {
  if (!db) return "La base de datos aún no está configurada (revisa SUPABASE_URL y SUPABASE_KEY en main.js).";
  try {
    const { error } = await db.from("mensajes").insert(datos);
    return error ? "No se pudo enviar el mensaje. Intenta de nuevo." : "";
  } catch (e) {
    return "Sin conexión con el servidor. Intenta de nuevo.";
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

function iniciarFormulario() {
  const formulario = document.querySelector(".formulario");
  if (!formulario) return; // solo existe en contacto.html

  // Desactiva la validación nativa del navegador para usar la nuestra
  formulario.setAttribute("novalidate", "");

  const campos = Array.from(formulario.querySelectorAll("input, select, textarea"));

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

    const invalidos = campos.filter((campo) => !validarCampo(campo));

    if (invalidos.length > 0) {
      alerta.className = "alerta-formulario alerta-error";
      alerta.textContent = "Revisa el formulario: hay " + invalidos.length +
        (invalidos.length === 1 ? " campo con error." : " campos con error.");
      alerta.hidden = false;
      invalidos[0].focus(); // lleva el cursor al primer error
      return;
    }

    // Todo correcto: se guarda el mensaje en Supabase.
    const boton = formulario.querySelector("button[type=submit]");
    boton.disabled = true;                 // evita envíos dobles
    boton.textContent = "Enviando...";

    const errorEnvio = await guardarMensaje({
      nombre: formulario.nombre.value.trim(),
      celular: formulario.celular.value.trim(),
      correo: formulario.correo.value.trim(),
      asunto: formulario.asunto.value,
      entrega: formulario.entrega.value,
      mensaje: formulario.mensaje.value.trim()
    });

    boton.disabled = false;
    boton.textContent = "Enviar mensaje";

    if (errorEnvio) {                      // falló: se conservan los datos escritos
      alerta.className = "alerta-formulario alerta-error";
      alerta.textContent = errorEnvio;
      alerta.hidden = false;
      return;
    }

    alerta.className = "alerta-formulario alerta-exito";
    alerta.textContent = "¡Gracias! Tu mensaje fue enviado. Un asesor te responderá pronto.";
    alerta.hidden = false;
    formulario.reset();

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
