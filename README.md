# ValorIA / Palmira — R09 Consulta y enlaces
Geoportal estático de consulta territorial preliminar. 27 de diciembre de 2026.

## Instalar y probar con Windows PowerShell

1. Extraiga TODO el ZIP en una carpeta llamada `ValorIA-Palmira`.
2. Abra PowerShell en esa carpeta (la que contiene `index.html`). Sustituya la ruta si fuera distinta:

```powershell
cd "$env:USERPROFILE\Downloads\ValorIA-Palmira"
python -m http.server 8000 --bind 127.0.0.1
```

3. Abra http://127.0.0.1:8000/ en Chrome o Edge con WebGL. No abra index.html por doble clic: fetch y Web Workers necesitan HTTP. Detenga el servidor con Ctrl+C.
4. Las bibliotecas y la cartografía son locales; el mapa OSM es opcional y requiere Internet. No se requiere backend, token ni npm.

## Contenido y publicación

```text
ValorIA-Palmira/
├── index.html
├── .nojekyll
├── README.md
├── assets/
│   ├── styles.css
│   ├── js/        # app.js, core.js, worker.js
│   └── vendor/    # bibliotecas JS/CSS y licencias
└── data/
    ├── manifest.json
    ├── barrios.geojson
    ├── barrios_etiquetas.json
    ├── sectores_a42.geojson
    ├── s25_revision.geojson
    ├── zonas_geoeconomicas_2022.geojson
    ├── fichas_normativas.json
    ├── barrios_a42_cruce.json
    ├── ofertas.json
    └── demás capas temáticas GeoJSON
```

Antes de publicar, compruebe los derechos de redistribución y la sensibilidad de las fuentes. No añada GPKG originales, GDB, CTL, identificadores prediales, fichas no autorizadas, contraseñas ni archivos privados. Los conteos catastrales son agregados territoriales. Un repositorio público y sus archivos son descargables libremente.

En GitHub: cree un repositorio `ValorIA-Palmira` (o pruebe primero en otro repositorio para no reemplazar su mapa anterior). Entre a **Add file → Upload files**. Suba el contenido extraído, no el ZIP ni una carpeta anidada que oculte index.html. Si carga por tandas, conserve las rutas de data/ y assets/. Incluya .nojekyll (puede crearlo desde Add file → Create new file si el explorador lo oculta). Haga commit. En **Settings → Pages**, elija **Deploy from a branch**, rama **main**, carpeta **/(root)**, y Save. El URL aparecerá en Settings → Pages cuando el despliegue termine. Su formato habitual es https://USUARIO.github.io/ValorIA-Palmira/ . La publicación no se hizo desde esta sesión.

Documentación: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Funciones de R09

- Tres modos: normativa histórica (capas, opacidad, leyenda, nombres, hover), economía histórica (ZHG 2022, promedio ponderado por superficie cubierta del barrio y densidad catastral de archivo 2024) y referencia 3D documental. 26 fuentes de mapas + indicador virtual de promedio por barrio.
- Consulta de punto en el mapa, búsqueda por barrio o sector, carga privada de GeoJSON, dibujo de polígonos, encuadre y resaltado. Carga de datos espaciales bajo demanda; la primera consulta puede demorar.
- Sistemas aceptados: WGS84 EPSG:4326, MAGNA Colombia Oeste EPSG:3115, Origen Nacional EPSG:9377, MAGNA-SIRGAS EPSG:4686, Web Mercator EPSG:3857. Seleccione el CRS de origen correcto. Se valida y transforma al estándar web WGS84, se rechazan geometrías no válidas; se unen entidades poligonales cuando proceda. Máximo 10 MB, 10.000 vértices y 200 entidades.
- Cruces sobre 15 grupos de análisis: barrios/A42/A33/A37/A9/A9A/A6B/A6D/contexto A6D/A10/contexto A10/A27/A32/exclusiones S25/ZHG. Las capas complementarias son visuales. Área y perímetro geodésicos aproximados; porcentajes sobre área del predio consultado. Cobertura de unión, áreas sin cobertura y solapamientos; no sumar porcentajes de capas independientes.
- PDF de consulta preliminar con mapa, leyenda, coordenadas, tabla de afectaciones, referencias documentales y limitaciones; exportaciones JPG y CSV. La leyenda exportada resume categorías; consultar el visor para la leyenda completa.
- Datos de predio procesados en memoria del navegador, atributos no utilizados, sin persistencia ni carga de archivo a GitHub. OSM está desactivado por defecto y se desactiva al cargar/dibujar; si se activa, el proveedor externo recibe solicitudes del área visualizada.

## Control de fuentes y alcance

- 131 barrios; 25 sectores representados en A42. Se sustituyó A42 por la revisión S25 R01 y recalculó la cobertura de A42 en los barrios (38 cambiaron en más de 0,01 puntos porcentuales). Se conserva una capa de exclusiones S25 para control: NO es una reclasificación oficial ni prueba de ausencia de amenaza. No se modificó el GPKG R07 original.
- 472 zonas geoeconómicas 2022 procedentes del conjunto reparado (6 geometrías previamente corregidas). No confundir valor_metro histórico con ofertas actuales o precios de transacción, y no asumir naturaleza o moneda sin fuente confirmada.
- No se encontraron ZHF. No se publican ofertas ficticias, estimaciones AVM ni modelos entrenados: `ofertas.json` queda vacío. Heatmap, clústeres y filtros estadísticos son de la fase siguiente, después de validar el dataset. No hay actualización automática de vigencia del POT.
- La representación 3D usa únicamente pisos explícitos de las fichas según uso (otros, unifamiliar, multifamiliar), multiplicados por altura de referencia seleccionable. No es altura autorizada ni volumen edificable; no valida terrazas, retiros, restricciones de lote ni condiciones normativas acumulativas.
- 31 fichas, reglas y códigos recuperados. Se cotejaron los nombres y apertura de los 25 documentos PDF de Google Drive el 27/12/2026; todos están enlazados en el panel y PDF. Las páginas de referencia provienen del expediente. El archivo `fichas_enlaces_verificados.csv` mantiene la relación sector–ficha–archivo–URL. Se conservan las claves resourcekey originales. La apertura comprobada no acredita vigencia ni disponibilidad futura. El directorio completo está en **Fuentes y alcance → Directorio de fichas PDF**.
- La reconstrucción es histórica y aproximada, no reemplaza certificados de uso del suelo, decisiones de la autoridad urbanística, licencias, estudios de amenaza ni el avalúo. Una falta de cobertura no permite inferir ausencia de condición o restricción. Verifique fuentes oficiales y actualización antes de la aplicación profesional.

## Bibliotecas

MapLibre GL JS 4.7.1, Turf 7.2.0, proj4 2.15.0, jsPDF 2.5.2 y jsPDF-AutoTable 3.8.4. Licencias en assets/vendor/. Las teselas OSM son externas y opcionales; observar las políticas del proveedor.
