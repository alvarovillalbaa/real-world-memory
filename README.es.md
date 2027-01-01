# Real World Memory

[English overview](README.md) · [Evaluación de búsqueda](EVALUATION.md) · [Contribuciones](CONTRIBUTING.md)

Cuaderno personal para recuperar lo que viste, dónde dejaste un objeto y qué cambió desde entonces. Cada resultado abre la anotación original, su fecha y los adjuntos disponibles.

## Empezar

| Modalidad | Cómo abrirla | Qué ofrece |
| --- | --- | --- |
| Navegador | Ejecuta `python3 serve.py` con Python 3.10+ y abre [el cuaderno local](http://127.0.0.1:8765/). | Guarda la interfaz para usarla después sin red. La búsqueda por términos y grupos de conceptos en español, inglés y portugués funciona sin instalar modelos. |
| HTML autónomo | Ejecuta `python3 build.py` y abre `dist/memory.html`. | Un único archivo sin servidor. Los permisos del micrófono y el almacenamiento de archivos locales dependen del navegador. |
| Aplicación nativa | Carga ese HTML en el contenedor de Wearables Kit con almacenamiento persistente. | La vista usa el puente del dispositivo para solicitar una foto o vectores de frases. La cámara requiere gafas compatibles y autorización. |

### Dos adaptadores y un viaje

Tras iniciar el servidor con `python3 -B serve.py`, puedes abrir la [demo sintética directa](http://127.0.0.1:8765/#demo) para probar la pregunta sin abrir tu base local ni invocar un modelo. El gráfico de [las dos observaciones](examples/adapter.svg) se genera con `node examples/adapter.cjs --svg`.

Pulsa **Probar con ejemplos** y pregunta «¿Dónde dejé el adaptador?». Elige la ficha del adaptador USB blanco y cierra el detalle. Escribe «¿Dónde estaba antes del viaje?» y pulsa **Buscar**. La demo usa el 22 de enero de 2027 como salida. La caja junto al robot es el registro anterior del adaptador blanco. El negro pertenece a otra serie. En tu cuaderno selecciona tu propia fecha de salida, que solo se usa para la consulta. Sin ficha seleccionada se busca de nuevo el tema anterior. **Restablecer** borra el tema y la selección.

**Hasta** incluye el día entero. **Antes del viaje** excluye el día de salida. Los dos filtros usan la zona local y prevalece el límite anterior. Si cambias de zona, revisa los registros cercanos a medianoche. Para seguir el mismo objeto utiliza **Actualizar** en su ficha. Dos notas independientes no se fusionan, aunque mencionen lo mismo.

Prueba también «documentación». La versión de marzo del pasaporte indica el segundo cajón. Elige el **14 de marzo de 2026** en **Hasta** para recuperar la ubicación anterior en la mochila roja. Los ejemplos son ficticios y no se mezclan con tus datos.

## Capturar y comprobar

1. Pulsa **Guardar recuerdo**. Escribe una descripción y, si quieres, añade un lugar, pistas, una foto o hasta 60 segundos de voz. El texto y los adjuntos revisables se guardan automáticamente como borrador local. Espera al aviso **Borrador guardado** antes de cerrar. Solo **Guardar en este dispositivo** incorpora la entrada a las búsquedas. Al ocultar la página o cerrar el editor se corta el micrófono y se descarta la grabación en curso.
2. Si te interrumpen, vuelve a **Retomar**. Para eliminar una captura sin guardarla, usa **Descartar borrador**. Si falta espacio, conserva la pestaña abierta y copia el texto antes de liberar espacio. Una escritura que el navegador no llegó a confirmar puede perderse.
3. En una pantalla táctil, **Tomar foto** solicita la cámara del teléfono. **Adjuntar foto** importa un archivo de hasta 12 MiB. HEIC y HEIF requieren que el navegador los decodifique. El cuaderno convierte las imágenes a JPEG de hasta 1.440 píxeles de lado mayor. Conserva los originales si necesitas resolución completa.
4. Busca por descripción, lugar o pistas. Las fotos y los audios sirven como evidencia. La aplicación no los transcribe ni los identifica automáticamente.
5. Abre una ficha para comprobar su fuente. **Actualizar** crea otra versión con sus propios adjuntos. **Ver anteriores** permite consultar el historial. **Hasta** usa el final del día en la zona horaria del dispositivo. La última anotación puede haber quedado desactualizada.

El buscador explica las coincidencias por texto, concepto o similitud de frases. Una negación en la nota se señala para revisión. El buscador básico usa un vocabulario limitado. Si instalas un modelo de embeddings local, `python3 serve.py --model embeddinggemma` permite encontrar frases relacionadas incluso sin términos comunes. La inferencia añade latencia y solo compara vectores del mismo modelo. Si falla, sigue disponible la búsqueda por conceptos. Consulta la [configuración de Ollama](SEMANTIC.md) antes de activarlo.

## Privacidad y portabilidad

IndexedDB conserva las notas, imágenes reducidas, audio y vectores en el perfil y origen actuales. El cuaderno carece de sincronización, cifrado propio y copia de respaldo automática. Mantén el mismo perfil, dirección y puerto. El modo privado o borrar datos del navegador puede eliminar tus recuerdos.

- **Exportar** en la ficha descarga JSON `memory/v1` con sus adjuntos, sin vectores. Es el formato individual para una revisión voluntaria con Robotics Teacher. Guardar o exportar un recuerdo nunca autoriza su uso para entrenamiento.
- **Privacidad y datos → Exportar cuaderno** descarga `memory/backup-v1` con todas las versiones, sin vectores ni borradores. La copia está en claro. Procura guardarla en un lugar privado y prueba la restauración antes de borrar nada. Si supera 64 MiB, exporta fichas individuales, de la más antigua a la más reciente.
- En otro perfil usa **Restaurar copia**, revisa el resumen y confirma **Importar versiones**. Se validan formato, campos, límites, referencias, codificación de adjuntos y coherencia del historial. Una ficha sin su antecesora se señala como independiente. Las versiones idénticas se omiten. Una colisión de identificadores con contenidos distintos, una bifurcación, un ciclo o un fallo de cuota cancela la importación completa. El límite es de 10.000 versiones y 64 MiB por archivo. El formato carece de firma y una copia externa podría haber sido manipulada. Importa solo archivos propios. La codificación correcta no garantiza que un códec pueda reproducirlos.
- Si dos registros distintos usan el mismo identificador de captura de la misma fuente, se rechaza la copia. Si otra pestaña ha cambiado los registros, guarda los cambios pendientes y recarga antes de exportar o borrar.
- **Borrar** elimina esa versión con su audio, imagen, índice y los borradores asociados. La anterior puede volver a estar vigente. **Borrar todo el cuaderno** borra también los borradores pendientes. La operación afecta al almacenamiento lógico de ese origen. Recarga las demás pestañas abiertas para retirar las vistas antiguas. Las copias externas permanecen.
- El almacenamiento de WebKit depende del contenedor, del perfil y de su política de espacio. No se comparte automáticamente entre Safari, el archivo local y la app para iPhone. El modo privado, la desinstalación o una purga de datos pueden destruir la única copia. No hay sincronización ni cifrado propio.

## Estructura y compatibilidad

`public/book.js` conserva la base `real-world-memory-v1` y migra a la versión 2 al abrirla. Se mantienen los eventos existentes, con sus adjuntos y vectores. Se añaden almacenes separados de borradores y control de borrado. Cierra las pestañas de la versión antigua antes de migrar. Para volver al código anterior necesitarás otro origen o perfil, ya que el esquema antiguo no puede abrir una base actualizada. Antes de regresar a una versión anterior exporta y comprueba la copia con la versión actual.

`public/bridge.js` es una copia del adaptador v1 de Wearables Kit con [licencia MIT](LICENSE.wearables-kit). Al actualizarlo contrasta su huella con `web/bridge.js` del kit. La app solo acepta respuestas a una petición activa del mismo origen, aplicación y borrador. Una foto recibida permanece en revisión hasta que la guardas. El simulador solo se utiliza en pruebas. La disponibilidad física de cámara, micrófono y vectores depende del equipo y de los permisos.

## Comprobaciones

Desde la raíz, con Python 3.11+ y Node 24 o posterior. El HTML y las pruebas básicas de búsqueda y servidor funcionan sin dependencias externas.

```sh
python3 build.py
node tests/rank.cjs
python3 -B -m unittest discover -s tests -p test_semantic.py
node tests/benchmark.cjs
node tests/evaluate.cjs
```

El [benchmark](SEMANTIC.md#medición-sintética) requiere el historial de Git. Si tu entorno impide abrir puertos, `python3 -B tests/http_memory.py` ejecuta las mismas pruebas con transporte simulado en memoria. No comprueba conexiones TCP.

Para probar IndexedDB y los controles del HTML generado mediante simulación usa dependencias de desarrollo aisladas.

```sh
npm install --prefix .test-deps --ignore-scripts --no-save --no-audit --no-fund --no-package-lock fake-indexeddb@6.2.5 jsdom@20.0.2
NODE_PATH="$PWD/.test-deps/node_modules" node --test tests/book.cjs tests/flow.cjs
```

Para los recorridos de navegador usa perfiles temporales. Si ya tienes Chrome, define `CHROMIUM` con la ruta del ejecutable. La última prueba requiere además WebKit y una carpeta de salida nueva o bien omitir `--out`.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install playwright==1.55.0
.venv/bin/python -m playwright install chromium webkit
.venv/bin/python -B tests/browser.py dist/memory.html
.venv/bin/python -B tests/semantic_web.py
.venv/bin/python -B tests/recovery.py --out dist/screens
```

Se simulan el micrófono, el puente y el proveedor de embeddings. Las capturas de pantalla de 320, 390 y 1.280 píxeles permiten revisar el diseño por separado. Estas pruebas no miden la calidad de un modelo real ni acreditan la experiencia física con gafas.

## Distribución

El texto AGPL-3.0-only de [LICENSE](LICENSE) es una propuesta para revisión privada. La licencia MIT del puente de Wearables Kit se conserva por separado. Consulta los [avisos de procedencia](NOTICE.md).
