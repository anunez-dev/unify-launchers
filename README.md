![Unify Launchers: todos tus juegos, en Steam](.github/banner.svg)

<div align="center">

Plugin de [Millennium](https://steambrew.app) que añade a Steam tus juegos de otros launchers, estén o no instalados.

[![Descargar la última versión](https://img.shields.io/github/v/release/anunez-dev/unify-launchers?style=for-the-badge&label=Descargar&color=7c4ddb)](https://github.com/anunez-dev/unify-launchers/releases/latest)

![Windows](https://img.shields.io/badge/Windows-64%20bits-444?style=flat-square) [![Licencia MIT](https://img.shields.io/badge/licencia-MIT-444?style=flat-square)](LICENSE)

</div>

## Qué hace

- **Jugar o instalar desde Steam.** El botón abre el juego o, si no lo tienes instalado, su launcher.
- **Colecciones automáticas.** Una por launcher, además de STEAM y TODOS LOS JUEGOS.
- **Imágenes completas.** Carátula, fondo, logo e icono de la tienda de Steam. Con una clave gratuita de [SteamGridDB](https://www.steamgriddb.com) se completan las que falten.
- **Solo juegos.** Descarta bandas sonoras, editores, betas y similares.

| Launcher | Iniciar sesión | Al pulsar Instalar |
|---|---|---|
| Epic Games | Sí | Abre la instalación |
| Ubisoft Connect | No hace falta | Abre la instalación |
| Battle.net | Sí | Abre la instalación |
| EA app | Sí | Abre la página del juego |
| Rockstar Games | No hace falta | Abre la página del juego |

## Instalar

Necesitas [Millennium](https://steambrew.app) 3.10 o posterior. Elige una forma:

- **Copiar:** pon `unify-launchers.star` en la carpeta `millennium\plugins` de Steam y reinicia Steam.
- **Doble clic:** extrae el ZIP entero y abre `Instalar.cmd`. Antes guarda una copia de tus accesos de Steam.

La primera vez, activa **Unify Launchers** en los plugins de Millennium, inicia sesión en su panel donde haga falta y pulsa **Actualizar**. Para cambiar de versión, repite la instalación: tus juegos y sesiones se conservan. Si copias el archivo y venías de **Bibliotecas**, el nombre anterior, borra antes `bibliotecas.star`.

## Bueno saberlo

- **Juegos nuevos:** pulsa **Actualizar** después de comprar. En Rockstar, abre antes su launcher.
- **Repetidos:** si tienes un juego en varias tiendas, aparece una vez por cada una.
- **Borrados:** los juegos que quites a mano no vuelven a añadirse.
- **Desinstalar:** pulsa **Quitar juegos** en el panel y borra `unify-launchers.star`. No se desinstala ningún juego.

## Privacidad

Las contraseñas se escriben en la página oficial de cada tienda y el plugin no las ve. La sesión de Epic y la clave de SteamGridDB se guardan cifradas en tu equipo. Las sesiones de EA y Battle.net se quedan en el navegador de Steam.

## Compilar

Con Windows, Millennium y Node.js:

```powershell
npm install
.\construir.ps1
.\instalar.ps1
```

## Créditos

El acceso a Epic sigue el método de [Legendary](https://github.com/derrod/legendary). Las integraciones para GOG Galaxy de [melcom](https://github.com/melcom-creations) y sus autores originales sirvieron de referencia para las demás tiendas.

Proyecto no oficial, sin relación con Valve ni con las tiendas mencionadas. Lee las bibliotecas con métodos no oficiales, que pueden dejar de funcionar. Licencia [MIT](LICENSE).
