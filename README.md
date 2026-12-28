# Bibliotecas

Plugin de Millennium (3.10 o posterior) que lista en Steam los juegos de otros launchers, estén o no instalados. No usa GOG Galaxy.

## Instalar

Hace falta [Millennium](https://steambrew.app) 3.10 o posterior. Descarga la [última versión](https://github.com/anunez-dev/millennium-bibliotecas/releases/latest) y elige una forma:

- **Copiar un archivo**: pon `bibliotecas.star` en `Steam\millennium\plugins` (normalmente dentro de `C:\Program Files (x86)`) y reinicia Steam.
- **Con doble clic**: extrae entero el ZIP y abre `Instalar.cmd`. Guarda antes una copia de tus accesos de Steam.

La primera vez, activa **Bibliotecas** en los plugins de Millennium. Después abre su panel, inicia sesión donde haga falta y pulsa **Actualizar**. Para poner una versión nueva, repite el mismo paso: no se pierde nada.

## Qué hace


- **Ubisoft**: lee la configuración y la propiedad de la caché local de Ubisoft Connect. No pide iniciar sesión y no envía nada; solo descarga las imágenes públicas de los juegos.
- **Epic Games**: lee la biblioteca de tu cuenta con el método no oficial de Legendary. Inicias sesión en la página de Epic, en una ventana del navegador de Steam; el plugin no ve la contraseña. Guarda la sesión y la lista en `Steam\millennium\config\bibliotecas-epic.dat`, cifrado para tu usuario de Windows. Si no pulsas Actualizar en unas semanas, puede pedirte entrar otra vez.
- **Imágenes**: carátula, cabecera, fondo, logo e icono oficiales de la tienda de Steam, buscando cada juego por su nombre. Con una clave de SteamGridDB (cifrada en `config\bibliotecas-steamgriddb.dat`) se completan las que falten; si no, quedan las del launcher.
- **Battle.net**: la lista sale de la web de la cuenta (`frontend/account.ts`), donde se inicia sesión. La sesión se queda en el navegador de Steam; el plugin solo guarda los nombres en `config\bibliotecas-battlenet.json`. Los instalados salen de `product.db`. No se lee `Battle.net.config`.
- **EA**: se inicia sesión en `myaccount.ea.com` y la sesión se queda en el navegador de Steam. De ahí sale un permiso de unas horas que se usa para pedir la lista y no se guarda; no se envía ningún dato del equipo. Los nombres quedan en `config\bibliotecas-ea.json`. Los instalados salen del registro de Windows. Instalar abre la página del juego en la EA app, que no permite empezar la descarga desde fuera.
- **Rockstar Games**: sin iniciar sesión. El launcher descarga un archivo `manifest_<juego>_<versión>.xml` por cada juego de la cuenta en `%LOCALAPPDATA%\Rockstar Games\Launcher`; solo se leen los nombres. Un juego nuevo aparece después de abrir el launcher. Los instalados salen del registro de Windows. El launcher no admite ninguna orden para abrir un juego concreto: al pulsar Instalar se abre y el plugin selecciona el juego en su ventana (`backend/picker.lua`, por la accesibilidad de Windows). Nunca pulsa **Instalar ahora**. Si Rockstar cambia su ventana, solo se abrirá el launcher.
- **Colecciones**: una por launcher, más STEAM y TODOS LOS JUEGOS («Todos» es un nombre reservado de Steam en español). Se completan con Actualizar y, si ya existen, cada minuto; los juegos ocultos quedan fuera.
- **Repetidos**: no se filtran. Cada launcher añade todos sus juegos, aunque estén también en Steam o en otro; la colección de cada launcher dice de cuál es cada uno.
- No se añade lo que no es un juego: bandas sonoras, kits, editores, betas… Lista en `backend/titles.lua`.
- Jugar abre el juego. Si no está instalado, abre su instalación en el launcher; al instalarlo cambia solo a Jugar en un minuto.
- Los juegos quedan en una colección con el nombre del launcher. Los que borres a mano no vuelven.

## Compilar

Hace falta Windows, [Millennium](https://steambrew.app) y Node.js. La primera vez, `npm install`.

`construir.ps1` compila en `dist`, `instalar.ps1` lo copia a Millennium (`-Quitar` lo borra). `empaquetar.ps1` prepara las descargas. Al subir a `main` una versión nueva de `millennium.toml`, con su entrada en `CHANGELOG.md`, GitHub la publica sola.
Pruebas: `node --test pruebas/*.test.mjs`, `py -X utf8 pruebas/motor.py <ruta corta del .star>` y `py -X utf8 pruebas/epic.py <ruta corta del .star>` (Epic inventado). Igual con `pruebas/arte.py`, `pruebas/battlenet.py` y `pruebas/ea.py`. `py -X utf8 pruebas/rockstar.py` compila una copia propia y no necesita ruta.

## Créditos

- [Legendary](https://github.com/derrod/legendary): referencia para leer la biblioteca de Epic Games.
- Las integraciones de la comunidad para GOG Galaxy mantenidas por [melcom-creations](https://github.com/melcom-creations) y sus autores originales: referencia para Ubisoft, EA, Rockstar y Battle.net.
- [Millennium](https://github.com/SteamClientHomebrew/Millennium) y [SteamGridDB](https://www.steamgriddb.com).

## Aviso

Proyecto no oficial, sin relación con Valve, Epic Games, Ubisoft, Electronic Arts, Rockstar Games ni Blizzard. Usa métodos no oficiales para leer las bibliotecas, que pueden dejar de funcionar. Las marcas son de sus dueños.

Licencia [MIT](LICENSE).
