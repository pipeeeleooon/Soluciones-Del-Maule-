"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("quoteForm");
  if (!form) {
    return;
  }

  const channel = document.getElementById("quoteChannel");
  const feedback = document.getElementById("quoteFormFeedback");
  const loginHint = document.getElementById("quoteLoginHint");
  const submitLabel = document.getElementById("quoteSubmitLabel");
  const submitIcon = document.getElementById("quoteSubmitIcon");
  const submitButton = document.getElementById("quoteSubmitButton");
  const consentGroup = document.getElementById("privacyConsentGroup");
  const privacyConsent = document.getElementById("privacyConsent");
  const clientName = document.getElementById("clientName");
  const clientNameGroup = clientName.closest(".form-group");
  let currentUser = null;
  const quoteServices = new Set(["gasfiteria", "electricidad", "informatica", "climatizacion", "multiples"]);

  function redirectToLogin() {
    const parameters = new URLSearchParams({ return: "cotizacion.html" });
    const requestedService = new URLSearchParams(window.location.search).get("servicio");
    if (quoteServices.has(requestedService)) {
      parameters.set("servicio", requestedService);
    }
    window.location.replace(`acceso.html?${parameters.toString()}`);
  }

  async function checkClientSession() {
    const response = await fetch("/api/me");
    if (response.status === 401) {
      currentUser = null;
      redirectToLogin();
      return false;
    }
    if (!response.ok) {
      throw new Error("No se pudo comprobar la sesión. Inténtalo nuevamente.");
    }
    const data = await response.json();
    if (data.user?.role !== "client") {
      currentUser = null;
      redirectToLogin();
      return false;
    }
    currentUser = data.user;
    return true;
  }

  function updateChannel() {
    const isWebsite = channel.value === "website";
    submitLabel.textContent = isWebsite ? "Enviar solicitud desde el sitio" : "Enviar solicitud por WhatsApp";
    submitIcon.hidden = isWebsite;
    loginHint.hidden = !isWebsite || Boolean(currentUser);
    consentGroup.hidden = !isWebsite;
    privacyConsent.required = isWebsite;
    clientNameGroup.hidden = isWebsite;
    clientName.required = !isWebsite;
    if (isWebsite && currentUser) {
      clientName.value = currentUser.name;
    }
    feedback.hidden = true;
  }

  channel.addEventListener("change", updateChannel);
  updateChannel();

  checkClientSession()
    .then((authenticated) => {
      if (authenticated) {
        form.hidden = false;
        updateChannel();
      }
    })
    .catch((error) => {
      form.hidden = false;
      feedback.textContent = error.message || "No se pudo comprobar la sesión.";
      feedback.hidden = false;
    });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    feedback.hidden = true;

    const whatsappTab = channel.value === "whatsapp"
      ? window.open("about:blank", "_blank")
      : null;
    if (channel.value === "whatsapp" && !whatsappTab) {
      feedback.textContent = "Permite las ventanas emergentes para continuar a WhatsApp.";
      feedback.hidden = false;
      return;
    }

    try {
      if (!await checkClientSession()) {
        if (whatsappTab) {
          whatsappTab.close();
        }
        return;
      }
    } catch (error) {
      if (whatsappTab) {
        whatsappTab.close();
      }
      feedback.textContent = error.message || "No se pudo comprobar la sesión.";
      feedback.hidden = false;
      return;
    }

    const request = {
      service: document.getElementById("serviceSelect").value,
      commune: document.getElementById("communeSelect").value,
      urgency: document.getElementById("urgencySelect").value,
      detail: document.getElementById("problemDetail").value.trim()
    };

    if (channel.value === "whatsapp") {
      const name = document.getElementById("clientName").value.trim();
      const message = [
        "Nueva solicitud de cotización - Soluciones del Maule",
        `Cliente: ${name}`,
        `Servicio: ${request.service}`,
        `Comuna o sector: ${request.commune}`,
        `Prioridad: ${request.urgency}`,
        `Detalle: ${request.detail}`
      ].join("\n");
      whatsappTab.opener = null;
      whatsappTab.location.replace(generarUrlWhatsApp(message));
      return;
    }

    if (!privacyConsent.checked) {
      privacyConsent.focus();
      return;
    }

    submitButton.disabled = true;
    submitLabel.textContent = "Enviando solicitud…";
    try {
      const response = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request)
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          currentUser = null;
          redirectToLogin();
          return;
        }
        throw new Error(result.error || "No se pudo enviar la solicitud.");
      }
      form.reset();
      updateChannel();
      feedback.textContent = `La solicitud #${result.quote.id} fue recibida. Puedes revisar su estado en tu cuenta.`;
      feedback.hidden = false;
    } catch (error) {
      feedback.textContent = error.message || "No se pudo conectar con el servidor. Inténtalo nuevamente.";
      feedback.hidden = false;
    } finally {
      submitButton.disabled = false;
      updateChannel();
    }
  });
});
