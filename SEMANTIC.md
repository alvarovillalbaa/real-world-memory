# Búsqueda semántica local

Puedes usar el cuaderno con Python 3.10 o posterior sin instalar dependencias de Python. La búsqueda por términos y conceptos sigue funcionando sin Ollama. El modo opcional añade similitud entre frases para las entradas guardadas con el mismo modelo.

## Probarlo

1. Ejecuta `python3 serve.py` y abre [el cuaderno local](http://127.0.0.1:8765/). Comprueba que funciona la búsqueda por conceptos. Cierra el servidor con Ctrl+C.
2. Para ensayar vectores instala previamente un modelo multilingüe de embeddings en Ollama, por ejemplo [EmbeddingGemma](https://ollama.com/library/embeddinggemma). Descargar el modelo necesita red y espacio en disco. La aplicación no descarga nada. Configura `OLLAMA_NO_CLOUD=1` **en el proceso de Ollama** y reinícialo según la [guía de Ollama](https://docs.ollama.com/faq). Usa una instancia local de confianza en `127.0.0.1:11434`.
3. Ejecuta `python3 serve.py --model embeddinggemma` y vuelve a abrir la misma dirección. El pie de la aplicación muestra el motor configurado. El nombre indica que está habilitado y la primera petición comprueba su disponibilidad.
4. Guarda una nota nueva, por ejemplo «Dejé la sombrilla junto a la tumbona», y prueba «¿Qué llevé para protegerme del sol?». Revisa la anotación original. La recuperación depende del idioma, el modelo y el umbral. Una coincidencia indica parecido, sin garantizar que la respuesta sea correcta.
5. Para desactivarlo, reinicia sin `--model`. Elige siempre la misma dirección y puerto. Cambiar de puerto con `--port` cambia el origen que el navegador usa para guardar el cuaderno.

Las entradas anteriores sin vector conservan la búsqueda por términos y conceptos. Desde **Privacidad y datos → Reindexar recuerdos → Iniciar o reanudar** puedes añadir vectores sin crear versiones. Una prueba de disponibilidad usa la frase fija «índice local». Después se procesan todas las versiones, una por una. Cada escritura comprueba que la entrada siga existiendo y conserve el texto original. Si cierras el diálogo o falla el proveedor, reanuda con el mismo botón. El índice conserva proveedor, versión de formato, modelo y dimensiones. Se omiten entradas ya compatibles y se sustituyen vectores de modelos distintos. Los vectores antiguos sin metadatos completos y los de distinta dimensión quedan fuera de la comparación. Si cambias los pesos del modelo, usa una etiqueta nueva para evitar comparar vectores incompatibles. El archivo HTML autónomo no contacta con el servidor local de Python.

## Flujo y límites

- `GET /engine` indica si se especificó un modelo al arrancar. `POST /embed` recibe un JSON como `{"text":"¿Dónde dejé el adaptador?"}` del mismo origen y devuelve `model` y `vector`. Máximo de 8.000 caracteres, 64.000 bytes por petición y dos inferencias simultáneas. Un fallo del modelo conserva la búsqueda convencional.
- Al guardar se vectorizan el texto, el lugar y las pistas. Al buscar se vectoriza la consulta. El servidor no admite archivos, fotos, audio ni opciones del modelo desde el navegador. El nombre del modelo se fija al arrancar.
- Antes de transmitir el texto, el servidor comprueba en `/api/show` que hay un modelo de embeddings GGUF y rechaza los identificadores de nube o metadatos de modelos remotos. El transporte solo usa la dirección fija de Ollama sin seguir redirecciones ni utilizar el proxy del entorno. Las configuraciones antiguas sin capacidades explícitas quedan desactivadas por precaución.
- La [API de embeddings](https://docs.ollama.com/api/embed) recibe el texto sin truncarlo. Solo se aceptan vectores finitos no nulos de 1 a 4.096 dimensiones. La aplicación conserva el resultado asociado al recuerdo en IndexedDB. El servidor de Python no mantiene una base de datos ni registra las consultas. Los registros y la caché del proceso de Ollama dependen de su configuración.
- Este servidor está diseñado para un único equipo de confianza. Evita exponerlo mediante túneles, servidores públicos o proxies inversos. La privacidad también depende del navegador, del modelo instalado y del servicio que escucha en el puerto de Ollama.

## Pruebas

```sh
python3 -B -m unittest discover -s tests -p test_semantic.py -v
CHROMIUM=/ruta/a/chromium python3 -B tests/semantic_web.py
```

La primera prueba solo necesita la biblioteca estándar. La segunda usa Playwright y Chromium para guardar una nota, recuperar por similitud y comprobar la búsqueda por conceptos si falla la inferencia. Ambas usan respuestas simuladas de Ollama y un servidor HTTP local real. La calidad del modelo y su latencia requieren otra evaluación con hardware propio.

## Decisiones de búsqueda

El filtro temporal se aplica antes de resolver qué versiones faltan en la vista normal. Al marcar **Ver anteriores** también aparecen las sustituidas. Para una pregunta de seguimiento tras abrir una ficha, la vista anterior al viaje recorre sus predecesoras.

Cada palabra útil aporta 1 por coincidencia directa, 0,95 por variante plural y 0,72 por concepto. La media da el valor léxico L. Las expresiones «no», «sin», «menos» y «excepto» excluyen la siguiente palabra relevante. El filtro exige cubrir al menos dos tercios de las palabras de una consulta de varios términos. Así se evita que solo el color de un objeto determine una respuesta. Una nota con una negación merece lectura manual. No se interpreta automáticamente su significado.

El coseno D entre vectores compatibles vale cero si es inferior a 0,75. La puntuación es `max(L, 0.65 × D) + 0.2 × min(L, D)`. Si hay empate se prioriza el registro más reciente. Una búsqueda de una sola palabra puede obtener una pista por similitud aunque no comparta términos. El número mostrado como coseno es una medida de similitud y no una probabilidad. El umbral es una decisión provisional hasta medir cada modelo con un conjunto independiente. El servidor ni consulta ni descarga un modelo si no se activa con `--model`.

## Medición sintética

Ejecuta `node tests/benchmark.cjs` en un clon con historial completo. El programa obtiene el buscador de la entrega por su commit `2468cfdcf4fedf617b000da95c58cfc4c0093c0c` y evalúa ambas versiones con [recall-es/v1](tests/queries.es.v1.json). Hay 16 registros, 20 consultas con evidencia y ocho sin respuesta. El conjunto incluye dos adaptadores, versiones históricas, fechas límite, sinónimos, negaciones y distractores. La prueba usa directamente la fecha de corte. El seguimiento conversacional se prueba por separado en `tests/flow.cjs`.

| Búsqueda sin vectores | Recall@5 | MRR | Falsos positivos sin evidencia | p50 | p95 |
| --- | --- | --- | --- | --- | --- |
| Entrega | 1,0000 | 0,9167 | 5 de 8 | 0,0678 ms | 0,3490 ms |
| Revisión | 1,0000 | 1,0000 | 0 de 8 | 0,0222 ms | 0,0651 ms |

Medición del 1 de enero de 2027 en Apple Silicon, macOS 27, Node 26.13.0. Recall@5 promedia la fracción de fichas relevantes entre los primeros cinco resultados. MRR promedia el recíproco del puesto de la primera ficha relevante. Ambas métricas consideran solo las 20 preguntas con respuesta. Para cada pregunta sin respuesta cuenta como falso positivo devolver al menos una ficha. Los percentiles reúnen 50 pasadas de las 28 consultas tras diez de calentamiento. Solo se mide el buscador en memoria. Se excluyen interfaz, almacenamiento e inferencia. Las latencias varían entre ejecuciones.

Es un conjunto pequeño utilizado durante el desarrollo. Los resultados no estiman el rendimiento sobre notas privadas ni idiomas distintos. Los vectores sintéticos de las pruebas sirven para verificar la combinación, el rechazo de modelos incompatibles y la recuperación ante fallos. No se han medido aquí modelos reales.
