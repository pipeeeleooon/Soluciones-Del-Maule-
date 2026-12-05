"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const clientAccess = document.getElementById("clientAccess");
  const adminAccess = document.getElementById("adminAccess");
  const feedback = document.getElementById("accessFeedback");
  const roleButtons = document.querySelectorAll("[data-access-role]");
  const clientLoginForm = document.getElementById("clientLoginForm");
  const clientRegisterForm = document.getElementById("clientRegisterForm");
  const registerPrompt = document.getElementById("registerPrompt");
  const parameters = new URLSearchParams(window.location.search);
  const returnPage = new Set(["cotizacion.html", "cuenta.html", "admin.html"]).has(parameters.get("return"))
    ? parameters.get("return")
    : null;
  const returnService = new Set(["gasfiteria", "electricidad", "informatica", "climatizacion", "multiples"])
    .has(parameters.get("servicio"))
    ? parameters.get("servicio")
    : null;
  let clientView = "login";

  function showClientView(view) {
    clientView = view;
    const isRegister = view === "register";
    clientLoginForm.hidden = isRegister;
    clientRegisterForm.hidden = !isRegister;
    registerPrompt.hidden = isRegister;
    feedback.hidden = true;
  }

  function showRole(role) {
    const isAdmin = role === "admin";
    clientAccess.hidden = isAdmin;
    adminAccess.hidden = !isAdmin;
    roleButtons.forEach((button) => {
      const active = button.dataset.accessRole === role;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (!isAdmin) {
      showClientView(clientView);
    } else {
      feedback.hidden = true;
    }
  }

  function showFeedback(message, isError) {
    feedback.textContent = message;
    feedback.classList.toggle("form-feedback-error", Boolean(isError));
    feedback.hidden = false;
  }

  async function submitAccess(form, mode, expectedRole) {
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form).entries());
      const response = await fetch(`/api/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "No se pudo completar el acceso.");
      }
      if (result.user.role !== expectedRole) {
        await fetch("/api/logout", { method: "POST" });
        throw new Error(expectedRole === "admin"
          ? "Esta cuenta no tiene permisos de administración."
          : "Usa la opción de acceso de administración para esta cuenta.");
      }

      const destination = returnPage === "admin.html" && result.user.role !== "admin"
        ? "cuenta.html"
        : returnPage || (result.user.role === "admin" ? "admin.html" : "cuenta.html");
      const destinationUrl = destination === "cotizacion.html" && returnService
        ? `${destination}?servicio=${encodeURIComponent(returnService)}`
        : destination;
      window.location.assign(destinationUrl);
    } catch (error) {
      showFeedback(error.message || "No se pudo conectar con el servidor. Inténtalo nuevamente.", true);
    } finally {
      submitButton.disabled = false;
    }
  }

  roleButtons.forEach((button) => {
    button.addEventListener("click", () => showRole(button.dataset.accessRole));
  });
  document.getElementById("showRegisterLink").addEventListener("click", () => {
    showClientView("register");
    document.getElementById("registerName").focus();
  });
  document.getElementById("showLoginLink").addEventListener("click", () => {
    showClientView("login");
    document.getElementById("clientLoginEmail").focus();
  });

  document.getElementById("clientLoginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    submitAccess(event.currentTarget, "login", "client");
  });
  document.getElementById("clientRegisterForm").addEventListener("submit", (event) => {
    event.preventDefault();
    submitAccess(event.currentTarget, "register", "client");
  });
  document.getElementById("adminLoginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    submitAccess(event.currentTarget, "login", "admin");
  });

  showRole(parameters.get("role") === "admin" ? "admin" : "client");
});
