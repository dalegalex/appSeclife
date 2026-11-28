# Entrega appSeclife 4.1.13

Fecha: 2026-11-28. Destino inicial: pruebas internas y TestFlight.

## Identidad y dependencias

- Repositorio: https://github.com/dalegalex/appSeclife.git
- Rama: codex/appseclife-4.1.13-publicacion
- Android: 4.1.13, versionCode 20117.
- iOS: 4.1.13, build 1. Alex confirma ultima publicada 4.1.12 (1).
- Bundle/package: mx.com.seclife.schoolmaster.
- Alex confirma GpsApi publicado y scripts actuales ejecutados en SSMS.
- No publicar en produccion hasta validar el paquete desde la tienda.
- Destinos de produccion acordados: Mexico, Canada y Estados Unidos; no ampliar.

## Cambios incluidos

- Expediente Documental: fechas de representacion como Vigente desde / Vigente hasta, sin hora ni conversion de zona horaria; datos persistidos sin alteracion.
- Expediente Documental: procesamiento de asignaciones automaticas solo cuando el catalogo del servidor lo habilita, conservando consulta de documentos existentes ante un fallo.
- Bitacora familiar: selector limitado a alumnos con relacion FAMILIA_NUCLEO; sin cambiar autorizaciones de recogida.
- Ficha del Alumno y Ficha Medica: respeto a fuente medica unica informada por servidor y datos compartidos con el Colegio.
- Boletas: renderer sincronizado con PSeclife, materias derivadas y configuracion de promedios/campos formativos.

## Preparacion en Mac

Guardar cambios locales propios antes de cambiar de rama; no usar reset --hard.

```bash
git status --short
git fetch origin
git switch --track origin/codex/appseclife-4.1.13-publicacion
git pull --ff-only
git log -1 --oneline
npm ci
npm run build
npx cap sync ios
npx cap open ios
```

Si la rama ya existe localmente, usar `git switch codex/appseclife-4.1.13-publicacion`.
Confirmar en Xcode version 4.1.13 y build 1; si ese build ya fue cargado,
incrementarlo y sincronizar el nuevo contador con el repositorio antes de archivar.
Conservar firma, capacidades NFC/push y configuracion Firebase validada en Mac.
No copiar credenciales del backend ni claves Android al repositorio.
No sobrescribir el renderer generado con un checkout antiguo de PSeclife.
Si prebuild detecta diferencias, conciliar primero la fuente; no omitir el control.

Archivar en Xcode, validar y subir a TestFlight. Probar el mismo build a enviar a revision.
La compilacion nativa iOS y la firma Apple deben verificarse en Mac; no se validan desde Windows.

## Pruebas de aceptacion

1. Version visible 4.1.13, acceso Google y correo, cierre/reingreso.
2. Representacion legal: fechas correctas sin desplazamiento y fin vacio como Sin fecha de termino; datos de contrato persisten.
3. Documentos: consulta, actualizacion y firma; asignacion automatica solo en organizaciones habilitadas y sin duplicados al actualizar.
4. Bitacora: alumno nucleo visible, invitado externo excluido; recogida autorizada sigue disponible en su modulo.
5. Ficha Medica: consultar, guardar y reabrir; ficha individual respeta fuente unica donde este habilitada.
6. Calificaciones: boleta y promedios correctos segun configuracion del Colegio.
7. QR, NFC en dispositivo compatible, camara, galeria, notificaciones y videotutoriales; GPS solo donde este habilitado para la plataforma.

## Validacion local Windows

- Build web productivo y sincronizacion Capacitor Android correctos.
- 35 pruebas de Expediente Documental y Bitacora aprobadas en ChromeHeadless.
- Advertencias existentes de presupuestos SCSS y dependencia CommonJS qrcode; no impiden compilacion.
- Esta evidencia no sustituye pruebas en dispositivo ni confirma disponibilidad en tiendas.

## Paquete Android

- Archivo de entrega: `C:\Users\secli\Downloads\appSeclife-4.1.13-20117.aab`.
- Longitud: 45692379 bytes.
- SHA256: `CC0570F7E741FC9FFF288B91692461B41FDE853B008EF4F22E9923CAE18314C3`.
- Gradle bundleRelease correcto; jarsigner verifica la firma (certificado autofirmado).
- Los 86 bundles JavaScript incluidos coinciden byte a byte con la compilacion web actual.
- Cargar primero en pruebas internas; versionCode 20117 debe estar libre en Play Console.
- No se ha enviado esta entrega a revision ni promovido a produccion desde esta preparacion.
