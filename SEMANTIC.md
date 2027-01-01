# Búsqueda semántica local

Puedes usar el cuaderno con Python 3.10 o posterior sin instalar dependencias de Python. La búsqueda por términos y conceptos sigue funcionando sin Ollama. El modo opcional añade similitud entre frases para las entradas guardadas con el mismo modelo.

## Probarlo

1. Ejecuta `python3 serve.py` y abre [el cuaderno local](http://127.0.0.1:8765/). Comprueba que funciona la búsqueda por conceptos. Cierra el servidor con Ctrl+C.
2. Para ensayar vectores instala previamente un modelo multilingüe de embeddings en Ollama, por ejemplo [EmbeddingGemma](https://ollama.com/library/embeddinggemma). Descargar el modelo necesita red y espacio en disco. La aplicación no descarga nada. Configura `OLLAMA_NO_CLOUD=1` **en el proceso de Ollama** y reinícialo según la [guía de Ollama](https://docs.ollama.com/faq). Usa una instancia local de confianza en `127.0.0.1:11434`.
3. Ejecuta `python3 serve.py --model embeddinggemma` y vuelve a abrir la misma dirección. El pie de la aplicación muestra el motor configurado. El nombre indica que está habilitado y la primera petición comprueba su disponibilidad.
4. Guarda una nota nueva, por ejemplo «Dejé la sombrilla junto a la tumbona», y prueba «¿Qué llevé para protegerme del sol?». Revisa la anotación original. La recuperación depende del idioma, el modelo y el umbral. Una coincidencia indica parecido, sin garantizar que la respuesta sea correcta.
5. Para desactivarlo, reinicia sin `--model`. Elige siempre la misma dirección y puerto. Cambiar de puerto con `--port` cambia el origen que el navegador usa para guardar el cuaderno.

Las entradas anteriores sin vector conservan la búsqueda por términos y conceptos. Para añadir un vector a un recuerdo, guárdalo de nuevo mediante **Actualizar**. Si cambias los pesos del modelo, usa una etiqueta nueva para evitar comparar vectores incompatibles. El archivo HTML autónomo no contacta con el servidor local de Python.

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
