# Bibliotecas

Plugin de Millennium (3.10 o posterior) que lista en Steam los juegos de otros launchers, estén o no instalados. No usa GOG Galaxy.

- **Ubisoft**: lee la configuración y la propiedad de la caché local de Ubisoft Connect. No pide iniciar sesión y no envía nada; solo descarga las imágenes públicas de los juegos.
- Jugar abre el juego. Si no está instalado, abre su instalación en el launcher; al instalarlo cambia solo a Jugar en un minuto.
- Los juegos quedan en una colección con el nombre del launcher. Los que borres a mano no vuelven.

`construir.ps1` compila en `dist`, `instalar.ps1` lo copia a Millennium (`-Quitar` lo borra).
Pruebas: `node --test pruebas/sync.test.mjs` y `py -X utf8 pruebas/motor.py <ruta corta del .star>`.
