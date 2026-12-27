# Tasca La Carambola

Sitio web del restaurante [Tasca La Carambola](https://tascalacarambola.com) en El Sauzal, Tenerife.

## Stack

Sitio estático puro: HTML + CSS + JavaScript vanilla. Sin build, sin dependencias.

- `index.html`, `menu.html`, `reservas.html`, `404.html`
- `assets/css/main.css` — estilos
- `assets/js/main.js` — i18n, theme toggle, render del menú desde CSV
- `data/menu.csv` — datos del menú (editable)
- `data/translations.json` — textos i18n (ES/EN/DE)

## Ejecutar localmente

```bash
python3 -m http.server 8000
```

Abrir <http://localhost:8000>.

## Editar contenido

- **Menú (precios, platos):** editar `data/menu.csv`. Columnas: `id, category_es, category_en, category_de, name_es, name_en, name_de, price1, price2, price3`.
- **Textos del sitio (i18n):** editar `data/translations.json`. Cada clave tiene traducción `es/en/de`.
- **Vacaciones:** editar `holidays` en [`data/horario.json`](https://github.com/halprez/tascalacarambola/edit/tlc3.0/data/horario.json): `{ "from": "2026-12-24", "to": "2027-01-07" }`, ambos días incluidos. Se pueden poner varias, separadas por comas. Con eso el neón dice CLOSED FOR HOLIDAYS esos días, y el aviso del pie sale solo desde `noticeDays` días antes, en los tres idiomas, y se quita al acabar.
- **Reseñas:** `node bin/resenas.mjs` trae de Google la nota media, el total y las 5 últimas de 5 estrellas con texto a `data/resenas.json`. Se lanza antes de publicar. Necesita `~/.config/carambola/cliente.json` (cliente OAuth de tipo «App de escritorio» del proyecto `web-reviews`); la primera vez pide permiso con la cuenta de la tasca.
- **Horario del neón:** en el mismo fichero, los días (1 = lunes) y las horas.
- **Otros avisos en el pie:** clave `banner-message` en `data/translations.json`. Si está vacía y no hay vacaciones cerca, no se muestra.

## i18n

Implementado en cliente con `data-i18n="<clave>"` en HTML. El idioma activo se guarda en `localStorage`. URL única para los tres idiomas.

## Despliegue

GitHub Pages, rama `tlc3.0`, source = `/ (root)`. Dominio personalizado en `CNAME`.

`/docs` contiene un snapshot del deploy anterior; se conserva como fallback. Para revertir, en GitHub repo settings → Pages, cambiar el source folder a `/docs`.
