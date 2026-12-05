/**
 * SOLUCIONES DEL MAULE - LÓGICA CENTRAL Y AUTOMATIZACIÓN WHATSAPP
 * Configura aquí el número oficial de WhatsApp Business de la empresa.
 */

const CONFIG_EMPRESA = {
  nombre: "Soluciones del Maule",
  // Formato internacional sin '+' ni espacios
  whatsappNumero: "56998001169",
  whatsappDisplay: "+56 9 9800 1169",
  region: "Talca y sus alrededores, Chile",
  email: "sociedadesdelmaule.cl@gmail.com"
};

/**
 * Construye el enlace oficial de WhatsApp con mensaje codificado
 */
function generarUrlWhatsApp(mensaje) {
  const textoCodificado = encodeURIComponent(mensaje);
  return `https://wa.me/${CONFIG_EMPRESA.whatsappNumero}?text=${textoCodificado}`;
}

document.addEventListener("DOMContentLoaded", () => {
  // Actualizar teléfono visible en el footer
  const footerPhone = document.getElementById("footerPhoneDisplay");
  if (footerPhone) {
    footerPhone.textContent = CONFIG_EMPRESA.whatsappDisplay;
  }

  // Menú desplegable del encabezado
  const menuToggle = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");

  if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", () => {
      const isOpen = navLinks.classList.toggle("active");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      menuToggle.setAttribute("aria-label", isOpen ? "Cerrar menú" : "Abrir menú");
    });

    navLinks.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        navLinks.classList.remove("active");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Abrir menú");
      });
    });
  }

  const userNavLink = document.getElementById("userNavLink");
  const quoteNavLink = document.getElementById("quoteNavLink");
  if (userNavLink && quoteNavLink) {
    fetch("/api/me")
      .then((response) => {
        if (!response.ok) {
          throw new Error(`No se pudo verificar la sesión (HTTP ${response.status}).`);
        }
        return response.json();
      })
      .then(({ user }) => {
        if (!user) {
          return;
        }
        if (typeof user.name !== "string" || !["client", "admin"].includes(user.role)) {
          throw new Error("La respuesta de sesión no contiene un usuario válido.");
        }
        userNavLink.textContent = user.name;
        userNavLink.href = user.role === "admin" ? "admin.html" : "cuenta.html";
        userNavLink.setAttribute("aria-label", `Cuenta de ${user.name}`);
        userNavLink.title = user.name;
        userNavLink.removeAttribute("aria-current");
        quoteNavLink.hidden = user.role !== "client";
        if (user.role === "client" && window.location.pathname.endsWith("/cotizacion.html")) {
          quoteNavLink.setAttribute("aria-current", "page");
        }
      })
      .catch((error) => {
        console.error("No se pudo actualizar la navegación de la cuenta.", error);
      });
  }

  // Botones directos de WhatsApp (Navbar y Flotante)
  document.querySelectorAll(".js-whatsapp-direct").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const contexto = btn.getAttribute("data-servicio") || "Consulta General";
      const mensaje = [
        `Hola, ${CONFIG_EMPRESA.nombre}.`,
        `Me comunico desde su sitio web por: *${contexto}*.`,
        `¿Me podrían orientar con disponibilidad y valores?`
      ].join("\n");
      window.open(generarUrlWhatsApp(mensaje), "_blank", "noopener,noreferrer");
    });
  });

  // Preseleccionar el servicio solicitado desde una tarjeta de la página principal
  const serviceSelect = document.getElementById("serviceSelect");
  const serviciosPorClave = {
    gasfiteria: "Gasfitería Integral",
    electricidad: "Electricidad Domiciliaria y Comercial",
    informatica: "Soporte Informático y Redes",
    climatizacion: "Aire Acondicionado y Climatización",
    multiples: "Múltiples Servicios"
  };
  const servicioSolicitado = new URLSearchParams(window.location.search).get("servicio");
  if (serviceSelect && servicioSolicitado && Object.prototype.hasOwnProperty.call(serviciosPorClave, servicioSolicitado)) {
    serviceSelect.value = serviciosPorClave[servicioSolicitado];
  }

});
