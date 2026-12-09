# Entrega appSeclife 4.1.14

Fecha: 2026-12-09. Primera distribucion: pruebas internas Android y TestFlight.

## Identidad

- Repositorio: https://github.com/dalegalex/appSeclife.git
- Rama: codex/appseclife-4.1.14-publicacion.
- Android: 4.1.14 (20118).
- iOS: 4.1.14 (1). Alex confirma ultima publicada 4.1.13 (1).
- Bundle/package: mx.com.seclife.schoolmaster.
- Alex confirma SQL y GpsApi publicados para esta entrega.
- No promover a produccion hasta probar el build distribuido por la tienda.
- Conservar destinos productivos Mexico, Canada y Estados Unidos.

## Cambios

- Red Familiar: crear, consultar, editar y cancelar avisos de salida por alumno,
  con fecha, historial y control de versiones segun permisos del servidor.
- Lectura Asistida: presentar los avisos familiares devueltos por la API junto
  al resultado de lectura, sin modificar permisos de recogida.
- Notificaciones de Expediente Documental: conservar el destino mientras se
  autentica el usuario, validando cuenta, organizacion, permiso y pertenencia
  de la notificacion antes de abrir el modulo.
- Cierre de sesion: intentar desvincular el dispositivo con las credenciales
  de la cuenta antes de limpiar la sesion; listeners nativos conservados.

## Instrucciones para Codi Mac

Guardar cambios locales y revisar `git status` antes de cambiar de rama.
No usar reset --hard ni descartar configuracion nativa propia de Mac.

```bash
git status --short
git fetch origin
git switch --track origin/codex/appseclife-4.1.14-publicacion
git pull --ff-only
git log -1 --oneline
npm ci
npm run build
npx cap sync ios
npx cap open ios
```

Si la rama ya existe, usar `git switch codex/appseclife-4.1.14-publicacion`.
Verificar version 4.1.14 y build 1 en Xcode y App Store Connect. Si ese build
ya existe, incrementar y documentar el contador antes de archivar.
Conservar firma Apple, configuracion Firebase, capacidades NFC/push y ajustes
nativos validados en la Mac. Conciliar cambios locales sin sobrescribirlos.
No agregar .p12, claves privadas, passwords ni credenciales backend a Git.

Archivar, validar y subir a TestFlight. La compilacion y firma iOS solo se
validan en Mac. Esta preparacion Windows no demuestra funcionamiento nativo iOS.

## Pruebas en el build de tienda

1. Actualizar sobre la version instalada, sin desinstalar; confirmar 4.1.14.
2. Login Google/correo, cierre y reingreso, version minima y permisos de menu.
3. Avisos de salida: crear para alumno nucleo, consultar, editar y cancelar;
   comprobar historial, permisos y estado leido/no editable.
4. Leer credencial fisica/virtual y comprobar avisos vigentes en Lectura Asistida.
5. Abrir recordatorio documental con app abierta, en segundo plano y cerrada;
   repetir sin sesion y completar login con la cuenta destinataria.
6. Abrir aviso de otra cuenta/organizacion: no debe mostrar su expediente.
   Probar cuenta sin permiso, aviso vencido y fallo temporal de conectividad.
7. Expediente: consulta, datos contractuales, documentos y firma; QR, NFC,
   camara, galeria, GPS donde aplique y videotutoriales.

## Evidencia de preparacion

Compilacion web productiva y sincronizacion Android correctas. Renderer de
boletas coincide con PSeclife. Advertencias SCSS/CommonJS no bloqueantes.
- 148 pruebas Angular aprobadas con ChromeHeadless; 7 pruebas de scripts de
  version y renderer aprobadas. No sustituye prueba fisica Android/iOS.
- Gradle bundleRelease correcto, con lint vital habilitado. Se reintento con
  un trabajador por un bloqueo temporal de cache; no se omitieron validaciones.
- Firma verificada con jarsigner (certificado autofirmado de subida).
- 87 bundles JavaScript del AAB coinciden por SHA-256 con www.
- Archivo: C:\Users\secli\Downloads\appSeclife-4.1.14-20118.aab
- Longitud: 45700503 bytes.
- SHA256: FC86214410D468C388667C277AA3CA9FF51E998DCC4088467C4BA7665F5EC235.
- Play Console confirma Disponible para testers internos el 2026-12-09,
  11:05 CDMX: 4.1.14 (20118) - Avisos y notificaciones. Produccion sin cambios.
- Google Play acepto el AAB con dos advertencias no bloqueantes: ausencia de
  archivo de desofuscacion (minifyEnabled=false) y simbolos nativos de depuracion.
- No hubo reduccion de dispositivos compatibles respecto de la version previa.
- Commit de codigo/paquete: 33c878a. El cierre documental puede tener un commit posterior.

## Correccion de instalacion limpia - 2026-12-09

El commit 9d7069c fallo en Windows con caché vacia: primero EINTEGRITY para
typed-array-length y despues E404 para path-parse y available-typed-arrays.
No era un problema exclusivo de Mac.

La comparacion con npm revelo versiones/rangos 1.0.8 mezclados con hashes y
metadatos oficiales de 1.0.7. Se restauraron path-parse, available-typed-arrays
y typed-array-length a 1.0.7, coincidente con los paquetes ya instalados en
Windows cuando se genero el AAB. Se corrigieron los rangos afectados de sus
consumidores contra sus metadatos oficiales. La primera propuesta de cambiar
solo el hash de typed-array-length quedo descartada por esa inconsistencia.

Alcance: 16 lineas del lockfile, sin cambios de package.json ni actualizacion
general de dependencias. No se deshabilito la verificacion de integridad.

Validacion: Windows, Node 24.14.0, npm 11.9.0, copia aislada sin node_modules
y cache nueva. `npm ci --cache <directorio-nuevo> --no-audit --no-fund` termino
con codigo 0: 1317 paquetes instalados. El SHA256 del lockfile no cambio durante
la instalacion. Las advertencias de obsolescencia no se corrigieron en este corte;
esta prueba no sustituye una auditoria de vulnerabilidades.

`npm run build` tambien termino con codigo 0 en esa copia recien instalada,
sin requerir un checkout de PSeclife, usando el renderer versionado de boletas.
No se genero ni sustituyo un nuevo AAB y no se modifico Play Console.

### Reintento en Mac

No editar el lockfile manualmente en Mac ni ejecutar npm update o npm audit fix.
Guardar cualquier cambio propio antes del pull; si existen conflictos, conciliar.

```bash
git status --short
git fetch origin
git switch codex/appseclife-4.1.14-publicacion
git pull --ff-only
git log -1 --oneline
node --version
npm --version
npm ci --cache "$(mktemp -d)" --no-audit --no-fund
npm run build
npx cap sync ios
npx cap open ios
```

`.node-version` conserva 22.22.2; la prueba Windows se realizo con Node 24.14.0.
Registrar Node/npm y resultado exactos en Mac; no cambiar el runtime global
ni versiones del proyecto para ocultar un fallo. Conservar iOS 4.1.14 (1),
salvo que ese build ya se haya subido a App Store Connect.
