$ErrorActionPreference = "Stop"

Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js 22.13 o posterior es necesario para iniciar el sitio."
}

$adminEmail = Read-Host "Correo de administrador"
if ([string]::IsNullOrWhiteSpace($adminEmail)) {
  throw "Ingresa el correo de la cuenta administradora."
}

$securePassword = Read-Host "Contraseña de administrador (mínimo 12 caracteres)" -AsSecureString
if ($securePassword.Length -lt 12) {
  $securePassword.Dispose()
  throw "La contraseña debe tener al menos 12 caracteres."
}

$passwordPointer = [IntPtr]::Zero
$serverExitCode = 0
try {
  $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $env:ADMIN_EMAIL = $adminEmail.Trim()
  $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  node server.js
  $serverExitCode = $LASTEXITCODE
}
finally {
  Remove-Item Env:ADMIN_EMAIL -ErrorAction SilentlyContinue
  Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
  if ($passwordPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  }
  $securePassword.Dispose()
}

if ($serverExitCode -ne 0) {
  throw "El servidor terminó con código $serverExitCode."
}
