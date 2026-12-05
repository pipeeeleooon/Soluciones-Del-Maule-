"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

test("cliente crea una solicitud y solo administración puede cambiar su estado", async (t) => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "soluciones-maule-"));
  const serverPath = path.join(__dirname, "..", "server.js");
  const serverProcess = spawn(process.execPath, [serverPath], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: "0",
      DATABASE_PATH: path.join(temporaryDirectory, "test.sqlite"),
      ADMIN_EMAIL: "admin@example.test",
      ADMIN_PASSWORD: "clave-administrador-segura"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let output = "";
  let serverError = "";
  let baseUrl;
  const serverReady = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Server did not start. ${output} ${serverError}`)), 10000);
    serverProcess.stdout.on("data", (chunk) => {
      output += chunk.toString();
      const match = output.match(/disponible en (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        baseUrl = match[1];
        resolve();
      }
    });
    serverProcess.stderr.on("data", (chunk) => {
      serverError += chunk.toString();
    });
    serverProcess.once("exit", (code) => {
      clearTimeout(timeout);
      if (!baseUrl) {
        reject(new Error(`Server exited with ${code}. ${output} ${serverError}`));
      }
    });
  });

  t.after(async () => {
    if (serverProcess.exitCode === null) {
      serverProcess.kill();
      await new Promise((resolve) => serverProcess.once("exit", resolve));
    }
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });
  await serverReady;

  const clientResponse = await fetch(`${baseUrl}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Cliente de prueba",
      email: "cliente@example.test",
      password: "clave-cliente-segura"
    })
  });
  assert.equal(clientResponse.status, 201);
  const clientCookie = clientResponse.headers.get("set-cookie").split(";")[0];

  const createQuoteResponse = await fetch(`${baseUrl}/api/quotes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: clientCookie
    },
    body: JSON.stringify({
      service: "Gasfitería Integral",
      commune: "Talca",
      urgency: "Visita Programada (24-48 hrs)",
      detail: "Revisar una fuga en la cocina"
    })
  });
  assert.equal(createQuoteResponse.status, 201);
  const { quote } = await createQuoteResponse.json();

  const clientListResponse = await fetch(`${baseUrl}/api/quotes`, {
    headers: { Cookie: clientCookie }
  });
  assert.equal(clientListResponse.status, 200);
  assert.equal((await clientListResponse.json()).quotes.length, 1);

  const forbiddenResponse = await fetch(`${baseUrl}/api/quotes/${quote.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: clientCookie
    },
    body: JSON.stringify({ status: "Cerrada" })
  });
  assert.equal(forbiddenResponse.status, 403);

  const adminLoginResponse = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "admin@example.test",
      password: "clave-administrador-segura"
    })
  });
  assert.equal(adminLoginResponse.status, 200);
  const adminCookie = adminLoginResponse.headers.get("set-cookie").split(";")[0];

  const updateResponse = await fetch(`${baseUrl}/api/quotes/${quote.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie
    },
    body: JSON.stringify({ status: "En revisión" })
  });
  assert.equal(updateResponse.status, 200);

  const privateFileResponse = await fetch(`${baseUrl}/data/soluciones.sqlite`);
  assert.equal(privateFileResponse.status, 404);
});
