"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const feedback = document.getElementById("adminFeedback");
  const quotesContainer = document.getElementById("adminQuotes");
  const statuses = ["Recibida", "En revisión", "Contactado", "Cerrada"];

  function showFeedback(message, isError) {
    feedback.textContent = message;
    feedback.classList.toggle("form-feedback-error", Boolean(isError));
  }

  try {
    const [sessionResponse, quotesResponse] = await Promise.all([
      fetch("/api/me"),
      fetch("/api/quotes")
    ]);
    const session = await sessionResponse.json();
    if (!session.user) {
      window.location.replace("acceso.html?role=admin&return=admin.html");
      return;
    }
    if (session.user.role !== "admin") {
      window.location.replace("cuenta.html");
      return;
    }
    document.getElementById("adminWelcome").textContent = `Sesión administradora: ${session.user.email}.`;
    const result = await quotesResponse.json();
    if (!quotesResponse.ok) {
      throw new Error(result.error || "No se pudieron cargar las solicitudes.");
    }
    if (result.quotes.length === 0) {
      showFeedback("Aún no se han recibido solicitudes desde el sitio web.", false);
      return;
    }

    const table = document.createElement("table");
    table.className = "admin-table";
    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    ["Solicitud", "Cliente", "Servicio y sector", "Detalle", "Estado"].forEach((label) => {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      headerRow.append(cell);
    });
    head.append(headerRow);
    const body = document.createElement("tbody");

    result.quotes.forEach((quote) => {
      const row = document.createElement("tr");
      const date = document.createElement("td");
      date.textContent = `#${quote.id} · ${new Date(quote.created_at).toLocaleString("es-CL")}`;
      const client = document.createElement("td");
      client.textContent = `${quote.name} (${quote.email})`;
      const service = document.createElement("td");
      service.textContent = `${quote.service} · ${quote.commune} · ${quote.urgency}`;
      const detail = document.createElement("td");
      detail.textContent = quote.detail;
      const statusCell = document.createElement("td");
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Estado de solicitud ${quote.id}`);
      statuses.forEach((status) => {
        const option = document.createElement("option");
        option.value = status;
        option.textContent = status;
        option.selected = status === quote.status;
        select.append(option);
      });
      select.addEventListener("change", async () => {
        select.disabled = true;
        try {
          const response = await fetch(`/api/quotes/${quote.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: select.value })
          });
          const result = await response.json();
          if (!response.ok) {
            throw new Error(result.error || "No se pudo actualizar el estado.");
          }
          quote.status = select.value;
          showFeedback(`Estado de la solicitud #${quote.id} actualizado.`, false);
        } catch (error) {
          select.value = quote.status;
          showFeedback(error.message || "No se pudo conectar con el servidor.", true);
        } finally {
          select.disabled = false;
        }
      });
      statusCell.append(select);
      row.append(date, client, service, detail, statusCell);
      body.append(row);
    });
    table.append(head, body);
    quotesContainer.append(table);
  } catch (error) {
    showFeedback(error.message || "No se pudo conectar con el servidor.", true);
  }

  document.getElementById("logoutButton").addEventListener("click", async () => {
    await fetch("/api/logout", { method: "POST" });
    window.location.assign("index.html");
  });
});
