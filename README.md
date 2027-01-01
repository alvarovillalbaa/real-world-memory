# Real World Memory

Cuaderno personal para recuperar lo que viste, dónde dejaste un objeto y qué cambió desde entonces. Cada resultado abre la anotación original, su fecha y los adjuntos disponibles.

## Empezar

| Modalidad | Cómo abrirla | Qué ofrece |
| --- | --- | --- |
| Navegador | Ejecuta `python3 serve.py` con Python 3.10+ y abre [el cuaderno local](http://127.0.0.1:8765/). | Guarda la interfaz para usarla después sin red. La búsqueda por términos y grupos de conceptos en español e inglés funciona sin instalar modelos. |
| HTML autónomo | Ejecuta `python3 build.py` y abre `dist/memory.html`. | Un único archivo sin servidor. Los permisos del micrófono y el almacenamiento de archivos locales dependen del navegador. |
| Aplicación nativa | Carga ese HTML en el contenedor de Wearables Kit con almacenamiento persistente. | La vista usa el puente del dispositivo para solicitar una foto o vectores de frases. La cámara requiere gafas compatibles y autorización. |

Pulsa **Probar con ejemplos** y busca «documentación». La versión de marzo del pasaporte indica el segundo cajón. Elige el **14 de marzo de 2026** en **Hasta** para recuperar la ubicación anterior en la mochila roja. Los ejemplos son ficticios y no se mezclan con tus datos.

## Capturar y comprobar

1. Pulsa **Guardar recuerdo**. Escribe una descripción y, si quieres, añade un lugar, pistas, una foto o hasta 60 segundos de voz. Solo se conserva la entrada al guardarla. Ocultar la página o cerrar el editor interrumpe la grabación.
2. Busca por descripción, lugar o pistas. Las fotos y los audios sirven como evidencia. La aplicación no los transcribe ni los identifica automáticamente.
3. Abre una ficha para comprobar su fuente. **Actualizar** crea otra versión con sus propios adjuntos. **Ver anteriores** permite consultar el historial. **Hasta** usa el final del día en la zona horaria del dispositivo. La última anotación puede haber quedado desactualizada.

El buscador básico usa un vocabulario limitado. Si instalas un modelo de embeddings local, `python3 serve.py --model embeddinggemma` permite encontrar frases relacionadas incluso sin términos comunes. La inferencia añade latencia y solo compara vectores del mismo modelo. Si falla, sigue disponible la búsqueda por conceptos. Consulta la [configuración de Ollama](SEMANTIC.md) antes de activarlo.

## Privacidad y portabilidad

IndexedDB conserva las notas, imágenes reducidas, audio y vectores en el perfil y origen actuales. El cuaderno carece de sincronización, cifrado propio y copia de respaldo automática. Mantén el mismo perfil, dirección y puerto. El modo privado o borrar datos del navegador puede eliminar tus recuerdos.

**Exportar** descarga una ficha JSON con sus adjuntos y sin vectores. Trátala como información privada. Al borrar una versión, la anterior puede volver a estar vigente. **Privacidad y datos** permite borrar el cuaderno completo. Los archivos que hayas exportado siguen fuera del cuaderno.

## Comprobaciones

```sh
python3 build.py
node tests/rank.cjs
python3 -B -m unittest discover -s tests -p test_semantic.py
CHROMIUM=/ruta/a/chromium python3 -B tests/browser.py dist/memory.html
CHROMIUM=/ruta/a/chromium python3 -B tests/semantic_web.py
```

Las dos últimas pruebas requieren Playwright para Python y Chromium. Usan un micrófono sintético, un puente simulado y respuestas controladas del modelo. La captura física, la compatibilidad con WebKit y la calidad semántica real requieren pruebas en el dispositivo.
