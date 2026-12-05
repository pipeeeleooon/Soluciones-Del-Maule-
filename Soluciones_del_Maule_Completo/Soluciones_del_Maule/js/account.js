"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const feedback = document.getElementById("accountFeedback");
  const quotesContainer = document.getElementById("accountQuotes");

  try {
    const [sessionResponse, quotesResponse] = await Promise.all([
      fetch("/api/me"),
      fetch("/api/quotes")
    ]);
    const session = await sessionResponse.json();
    if (!session.user) {
      window.location.replace("acceso.html?return=cuenta.html");
      return;
    }
    if (session.user.role !== "client") {
      window.location.replace("admin.html");
      return;
    }
    document.getElementById("accountWelcome").textContent = `Sesión iniciada como ${session.user.name}.`;
    const quoteData = await quotesResponse.json();
    if (!quotesResponse.ok) {
      throw new Error(quoteData.error || "No se pudieron cargar las solicitudes.");
    }
    if (quoteData.quotes.length === 0) {
      feedback.textContent = "Todavía no tienes solicitudes. Puedes crear una nueva cotización cuando quieras.";
      return;
    }

    quoteData.quotes.forEach((quote) => {
      const card = document.createElement("article");
      card.className = "quote-list-card";
      const heading = document.createElement("div");
      heading.className = "quote-list-heading";
      const title = document.createElement("h2");
      title.textContent = quote.service;
      const status = document.createElement("span");
      status.className = "quote-status";
      status.textContent = quote.status;
      heading.append(title, status);
      const info = document.createElement("p");
      info.textContent = `${quote.commune} · ${quote.urgency} · ${new Date(quote.created_at).toLocaleString("es-CL")}`;
      const detail = document.createElement("p");
      detail.textContent = quote.detail;
      card.append(heading, info, detail);
      quotesContainer.append(card);
    });
  } catch (error) {
    feedback.textContent = error.message || "No se pudo conectar con el servidor.";
    feedback.classList.add("form-feedback-error");
  }

  document.getElementById("logoutButton").addEventListener("click", async () => {
    await fetch("/api/logout", { method: "POST" });
    window.location.assign("index.html");
  });
});
