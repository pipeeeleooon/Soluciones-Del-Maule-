# Soluciones del Maule — Sitio web y sistema de solicitudes

Sitio multipágina con cotizaciones, cuentas de clientes y un panel privado de administración. La base SQLite y la autenticación funcionan al ejecutar el servidor local; abrir los archivos HTML directamente no habilita estas funciones.

## Estructura de Carpetas
```text
Soluciones_del_Maule/
├── index.html                        # Inicio y catálogo de servicios
├── empresa.html                      # Información de la empresa y cobertura
├── cotizacion.html                   # Solicitud de cotización web o por WhatsApp
├── preguntas.html                    # Preguntas frecuentes
├── acceso.html                       # Acceso y registro de clientes / administración
├── cuenta.html                       # Solicitudes del cliente autenticado
├── admin.html                        # Panel privado de gestión de solicitudes
├── iniciar-sitio.ps1                 # Inicio local con contraseña de admin oculta
├── css/
│   └── styles.css                    # Estilos modulares con paleta corporativa (#0F294A, #F97316, #16A34A, #38BDF8)
├── js/
│   ├── main.js                       # Configuración y menú del sitio
│   ├── quote.js                      # Selección del método de envío de solicitudes
│   ├── access.js                     # Inicio de sesión y registro de clientes
│   ├── account.js                    # Panel de solicitudes del cliente
│   └── admin.js                      # Panel de administración
├── server.js                         # Servidor local y API autenticada
├── package.json                      # Comandos de inicio y pruebas
├── assets/
│   ├── logo-soluciones-maule.jpeg    # Logotipo de la empresa
│   ├── favicon.svg                   # Ícono de pestaña del navegador
│   ├── whatsapp-icon.svg             # Ícono de WhatsApp
│   └── instagram-icon.svg            # Ícono de Instagram
├── tests/
│   └── server.test.js                # Prueba de autenticación, permisos y cotizaciones
├── docs/
│   └── PLAN_NEGOCIO_Y_MARKETING.md   # Estrategia comercial, precios, WhatsApp Business y plan 30 días
└── README.md                         # Guía rápida de uso y despliegue
```

## Cómo abrir y probar en Visual Studio Code
1. Extrae esta carpeta en tu computador (por ejemplo, en `Escritorio` o `Documentos`).
2. Abre **Visual Studio Code** -> `Archivo` -> `Abrir carpeta...` -> selecciona `Soluciones_del_Maule`.
3. El número de WhatsApp configurado es **+56 9 9800 1169**. Puedes cambiarlo en `CONFIG_EMPRESA` dentro de `js/main.js`.
4. Instala Node.js 22.13 o posterior. No se requieren paquetes externos.
5. En PowerShell, desde la carpeta del proyecto, inicia el sitio. El script pide el correo y la contraseña de administración sin mostrar la contraseña ni guardarla en el código:

   ```powershell
   .\iniciar-sitio.ps1
   ```

   Si PowerShell bloquea el script, puedes ejecutarlo con una política temporal para ese proceso:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\iniciar-sitio.ps1
   ```

6. La primera vez, ese correo y contraseña de al menos 12 caracteres crean la cuenta administradora. En los siguientes inicios ingresa las mismas credenciales; no se cambiará la contraseña guardada. Abre `http://127.0.0.1:8000` en el navegador. Los clientes pueden crear una cuenta desde **Inicia sesión**. Para solicitar una cotización, ya sea por WhatsApp o desde el sitio, deben iniciar sesión; al ingresar, volverán al formulario solicitado.

Las solicitudes web y las cuentas se guardan en `data/soluciones.sqlite`. El panel de administración solo se habilita con la cuenta creada a partir de `ADMIN_EMAIL` y `ADMIN_PASSWORD`; no hay registro público de administradores. Para publicar el backend en Internet se necesita un servidor Node.js con HTTPS y almacenamiento persistente. No publiques la base SQLite ni las variables de entorno.

Para validar el proyecto:

```powershell
node --test
```

## Cómo publicar gratis en Internet (Netlify o Vercel)
- El sitio estático puede desplegarse en Netlify o Vercel, pero el formulario web, las cuentas y la base de datos necesitan un servidor Node.js aparte; subir solo esta carpeta como sitio estático no habilita esas funciones.
