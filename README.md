# Cuaderno de Inglés — Aplicación personal de lectura y vocabulario en contexto

Aplicación web progresiva (PWA) personal y 100 % local diseñada para hispanohablantes de nivel **A2–B1** con objetivo **B2**. Todo el aprendizaje se organiza alrededor del flujo:

**LEER → SELECCIONAR → COMPRENDER → ESCUCHAR → GUARDAR → REPASAR**

---

## 1. Descripción

**Cuaderno de Inglés** permite importar textos propios en formato JSON con oraciones en inglés, traducción al español y vocabulario contextual (verbos, *phrasal verbs* y expresiones multipalabra). Desde la interfaz en español puedes:

- Leer textos separados por párrafos y alternar entre mostrar u ocultar traducciones.
- **Importar directamente archivos `.srt`, `.vtt` o transcripciones de Glasp** desde el modal de importación (*Desde subtítulos (.srt / Glasp)*): agrupa automáticamente los bloques en oraciones y párrafos con marcas `inicio`/`fin` exactas para karaoke, aísla pausas largas y aplausos (`[Applause]` / `[Music]`), traduce al español en línea (MyMemory) y extrae vocabulario verificado A2–C1 desde un glosario curado local. Opcionalmente puedes guardar tu clave personal de **Gemini API** en **Configuración** (solo en tu dispositivo, nunca incluida en respaldos) para mejorar las traducciones y clasificar vocabulario específico del video por niveles `A1`–`C2`.
- Vincular un video de **YouTube** a cada texto (desde la interfaz de Lectura o en el JSON) para estudiar en **vista lado a lado** (video fijo a la izquierda y texto a la derecha en escritorio, alternable con vista vertical sin recargar el reproductor), con **resaltado tipo karaoke palabra a palabra**, desplazamiento automático (*Seguir texto*), ajuste fino de desfase (`-1 s` / `-0.5 s` / `+0.5 s` / `+1 s`), aprendizaje automático del ritmo real del hablante con 2+ marcas (*Sincronizar → Aquí* o tecla `M`), alineación instantánea pegando la transcripción con tiempos de YouTube / SRT / VTT, pausa automática al consultar palabras y soporte opcional de `inicio`/`fin` en el JSON.
- Escuchar oraciones completas y palabras con la API nativa `SpeechSynthesis`.
- Consultar cualquier palabra o expresión dentro de su contexto real (con prioridad automática a expresiones multipalabra frente a palabras aisladas). Para palabras que no estén anotadas en el JSON importado, cuando hay conexión se consulta automáticamente un diccionario público en línea (*Free Dictionary API* + traducción orientativa vía *MyMemory*) mostrando significado, IPA y oraciones de ejemplo reales, y puedes pulsar **Añadir a Vocabulario** directamente desde el panel para incorporarla al texto eligiendo su tipo y nivel CEFR (`A1`–`C2`).
- Consultar transcripciones fonéticas IPA cuando existan en el archivo importado (sin inventar datos faltantes).
- Escuchar ejemplos reales de pronunciación mediante la integración oficial bajo demanda de **YouGlish**.
- Explorar, filtrar y ordenar todo tu vocabulario por texto, nivel CEFR (`A1`–`C2`) y tipo.
- Guardar palabras y expresiones difíciles de forma independiente (sobreviven al reemplazo o eliminación del texto original) con notas personales editables.
- Trabajar sin conexión una vez completada la primera carga y realizar respaldos manuales en JSON.

No utiliza backend, cuentas de usuario, pagos ni bases de datos externas: todos los datos permanecen en tu dispositivo.

---

## 2. Tecnologías

- **React 19** + **TypeScript 5** (modo estricto)
- **Vite 6** (compilación + plugin propio de manifiesto de precaché para el Service Worker)
- **Tailwind CSS 4** (estética editorial clara: `#FAFAF7`, `#1A1A1A`, `#2F6F4E`, `#B4452E`, escala tipográfica `1.25`, radio máximo `6 px`)
- **Tipografías locales offline:** `@fontsource/fraunces` (títulos) y `@fontsource/inter` (cuerpo)
- **Lucide Icons** (`lucide-react`)
- **IndexedDB** (esquema versionado nativo, sin backend)
- **SpeechSynthesis API** (pronunciación local)
- **YouGlish JavaScript API oficial** (`YG.Widget` vía `https://youglish.com/public/emb/widget.js`)
- **PWA + Service Worker** (`manifest.webmanifest`, iconos PNG y caché local de activos estáticos)
- **Vitest + Testing Library + jsdom + fake-indexeddb** (pruebas automatizadas)

---

## 3. Arquitectura

La aplicación sigue una arquitectura modular frontend con separación estricta de responsabilidades y sin usar nunca `dangerouslySetInnerHTML`:

```text
├── public/
│   ├── manifest.webmanifest          # Metadatos PWA
│   ├── sw.js                         # Service Worker (offline local + exclusión de YouGlish/YouTube)
│   └── icons/                        # Iconos PWA (192x192, 512x512, maskable)
└── src/
    ├── modules/
    │   ├── reading/                  # Vista de lectura, párrafos y oraciones interactivas
    │   ├── vocabulary/               # Vocabulario global con filtros, búsqueda y paginación
    │   ├── difficult/                # Palabras difíciles, notas editables y exportar/importar JSON
    │   ├── import/                   # Modal de importación (JSON y directo desde .srt/.vtt/Glasp), validación y duplicados
    │   └── settings/                 # Preferencias de lectura, voz, YouGlish, clave local opcional de Gemini y respaldos
    ├── shared/
    │   ├── components/               # AppLayout, ContextPanel (con Añadir a Vocabulario), YouGlishEmbed, ConfirmDialog, EmptyState
    │   ├── context/                  # AppDataContext (estado sincronizado con IndexedDB)
    │   └── hooks/                    # useSpeech, useOnlineStatus
    ├── database/
    │   ├── db.ts                     # Conexión IndexedDB versionada y helper transaccional
    │   ├── repositories.ts           # Operaciones atómicas (textos, oraciones, verbos, difíciles, ajustes)
    │   └── backup.ts                 # Generación y descarga de respaldos JSON
    ├── services/
    │   ├── speech.ts                 # SpeechSynthesis API (priorización US/UK/AU, voiceschanged, cola)
    │   ├── youglish.ts               # Carga bajo demanda de YG.Widget, alternativas y URL fallback
    │   ├── youtube.ts                # Carga bajo demanda de la IFrame API oficial de YouTube y utilidades de tiempo
    │   ├── karaoke-sync.ts           # Motor karaoke anti-deriva (exacto, ritmo aprendido y estimado) y peso por palabra
    │   ├── transcript-aligner.ts     # Alineador local de transcripciones con tiempos (YouTube, SRT y VTT)
    │   ├── subtitle-importer.ts      # Agrupador de subtítulos .srt/.vtt/Glasp con pausas exactas y traductor MyMemory
    │   ├── curated-cefr-lexicon.ts   # Glosario curado A2–C1 verificado con coincidencias literales en el texto
    │   ├── gemini-enrichment.ts      # Enriquecimiento opcional con clave personal de Gemini (localStorage, nunca en respaldos)
    │   ├── dictionary.ts             # Consulta en línea bajo demanda (Free Dictionary API + MyMemory) para palabras sin anotar
    │   └── pwa.ts                    # Registro del Service Worker y actualización controlada
    ├── types/                        # Tipos de dominio, importación y YouGlish
    └── utils/
        ├── json-validator.ts         # Validación estricta en español (textos, difíciles, respaldos)
        ├── expression-matcher.ts     # Algoritmo determinista de reconocimiento multipalabra
        └── normalize.ts              # Normalización de texto y claves de deduplicación
```

---

## 4. Instalación

Requisitos previos: **Node.js 20+** y **npm**.

```bash
npm install
```

> En Windows con PowerShell restringido (`PSSecurityException` al ejecutar `npm.ps1`), usa `npm.cmd install`.

---

## 5. Ejecución

### Entorno de desarrollo

```bash
npm run dev
```

### Compilación de producción y vista previa PWA (recomendado para probar Service Worker)

```bash
npm run build
npm run preview
```

### Verificación de tipos y pruebas automatizadas

```bash
npm run typecheck
npm test
```

---

### Servidor MCP local (organizar vocabulario por niveles CEFR y subtítulos)

El repositorio incluye un servidor **MCP (`stdio`)** en `mcp-server/` que permite a **Antigravity** o **Claude Desktop** procesar archivos `.srt`/`.txt` de Glasp, sincronizar tiempos exactos y organizar el vocabulario por niveles `A1`–`C2` verificando coincidencias literales con el motor de la app:

```bash
npm run build:mcp
```

Consulta [mcp-server/README.md](./mcp-server/README.md) y [mcp-server/mcp_config.example.json](./mcp-server/mcp_config.example.json) para conectarlo en tu configuración MCP.

---

## 6. Formato JSON para importar textos

Cada archivo JSON de contenido debe cumplir la siguiente estructura:

```json
{
  "titulo": "My experience in Australia",
  "oraciones": [
    {
      "en": "I used to work as a painter.",
      "es": "Solía trabajar como pintor.",
      "parrafo": 1
    },
    {
      "en": "It took me months to get over my homesickness.",
      "es": "Me llevó meses superar mi nostalgia.",
      "parrafo": 1
    },
    {
      "en": "Now I have a good grasp of English.",
      "es": "Ahora tengo un buen dominio del inglés.",
      "parrafo": 2
    }
  ],
  "verbos": [
    {
      "verbo": "Used to",
      "es": "Solía",
      "nivel": "A2",
      "tipo": "expresion"
    },
    {
      "verbo": "Get over",
      "es": "Superar",
      "nivel": "B1",
      "tipo": "phrasal",
      "ipa": "/ɡet ˈoʊvər/",
      "explicacion": "Se utiliza para expresar que alguien supera una dificultad.",
      "ejemplos": [
        "It took me months to get over the breakup.",
        "She finally got over her fear."
      ]
    },
    {
      "verbo": "a good grasp of",
      "es": "un buen dominio de",
      "nivel": "B2",
      "tipo": "expresion"
    }
  ]
}
```

### Reglas de validación
- **Campos obligatorios:** `titulo`, `oraciones` (mínimo 1 elemento con `en`, `es` y `parrafo` entero >= 1) y `verbos` (lista de elementos con `verbo`, `es`, `nivel` y `tipo`).
- **Niveles válidos (`nivel`):** `A1`, `A2`, `B1`, `B2`, `C1`, `C2`.
- **Tipos válidos (`tipo`):** `verb`, `phrasal`, `expresion`.
- **Campos opcionales de video y sincronización (Opción B + C):**
  - `youtubeUrl` en la raíz del JSON: enlace válido de YouTube (`https://www.youtube.com/watch?v=...` o `https://youtu.be/...`). También puede añadirse, editarse o quitarse directamente desde la vista de **Lectura**.
  - `inicio` en cada elemento de `oraciones`: marca de tiempo opcional en segundos (`14` o `14.5`) o en formato `"MM:SS"` / `"HH:MM:SS"`. Cuando existe junto a un video vinculado, muestra un botón de tiempo en cada oración para saltar al instante exacto y resalta la oración activa durante la reproducción.
- **Campos opcionales en cada elemento de `verbos`:** `ipa` (texto), `explicacion` (texto), `ejemplos` (lista de textos).
  - Si no existe `ipa`, la interfaz muestra **"No disponible"** (nunca se inventa).
  - Si no existe `explicacion` o `ejemplos`, esas secciones se omiten.
- **Títulos repetidos:** si ya existe un texto con el mismo título, la aplicación pregunta antes de importar si deseas **reemplazarlo** (conservando todas tus palabras difíciles), **añadirlo como texto nuevo** o **cancelar**.

---

## 7. Funcionamiento de YouGlish

- **Integración oficial:** utiliza exclusivamente la **JavaScript API oficial de YouGlish (`YG.Widget`)** mediante `https://youglish.com/public/emb/widget.js`.
- **Carga bajo demanda:** el script de YouGlish **no se carga al abrir la aplicación**; solo se inyecta una única vez cuando el usuario pulsa *"Ver ejemplos en YouGlish"* y existe conexión a internet.
- **Acentos soportados:** Estados Unidos (`us`), Reino Unido (`uk`) y Australia (`aus`).
- **Controles:** reproducir, pausar, repetir, ejemplo anterior, siguiente ejemplo y solicitud de velocidad. Según la documentación oficial de YouGlish, `setSpeed()` no garantiza que el reproductor de YouTube aplique el cambio; la interfaz refleja exclusivamente la velocidad confirmada por el evento `onSpeedChange`.
- **Búsqueda alternativa transparente:** si una expresión completa devuelve 0 resultados, la aplicación informa al usuario y propone botones explícitos (expresión más corta o palabra principal) sin alterar nunca la consulta en silencio.
- **Fallback:** si YouGlish no responde, falla o está bloqueado en la red, se muestra un enlace directo para abrir la búsqueda codificada en `https://youglish.com/pronounce/<consulta>/english/<acento>`.
- **Cumplimiento legal y términos:** la JS API de YouGlish es gratuita para **uso educativo no comercial**. No se descargan, extraen ni almacenan videos ni subtítulos, y el Service Worker excluye estrictamente los dominios de YouGlish y YouTube. La interfaz muestra la atribución a YouGlish, el aviso de derechos de autor y enlaces a los [Términos de Servicio de YouTube](https://www.youtube.com/t/terms) y la [Política de Privacidad de Google](https://policies.google.com/privacy). Si se quisiera publicar comercialmente o convertir esta app en un buscador público independiente de pronunciación, se requeriría autorización previa de YouGlish.

---

## 8. Funcionamiento offline y PWA

- **Primera carga:** requiere conexión a internet para descargar la aplicación, instalar el Service Worker y precachear los archivos estáticos (HTML, JS, CSS, iconos y fuentes locales `Fraunces` e `Inter`).
- **Disponible sin conexión tras la primera carga:**
  - Lectura completa y traducciones importadas.
  - Reconocimiento de expresiones multipalabra y panel contextual.
  - Vocabulario completo (filtros, búsqueda y ordenación).
  - Palabras difíciles, notas personales y exportación/importación JSON.
  - Configuración e IndexedDB.
  - Pronunciación local (`SpeechSynthesis`), si el dispositivo dispone de voces inglesas instaladas.
- **No disponible sin conexión:** **YouGlish** (requiere conexión; la aplicación detecta el estado sin conexión y no intenta inicializar el widget).
- **Actualización controlada:** al desplegar una nueva compilación, cuando el Service Worker detecta la nueva versión muestra un aviso superior con el botón *"Actualizar ahora"*.
- **Instalación PWA:** incluye `manifest.webmanifest` e iconos PNG (`192x192`, `512x512` y `maskable`) para instalarse desde navegadores compatibles (Chrome, Edge, Safari/iOS).

---

## 9. Copias de seguridad y recuperación

Todos los datos se almacenan localmente en **IndexedDB** (`ingles_estudio_db`, esquema versionado).

> **Importante:** IndexedDB **no realiza copias de seguridad automáticas** ni sincronización en la nube. Si borras los datos del navegador o cambias de dispositivo, tus datos locales se perderán salvo que hayas exportado un respaldo manual.

### Cómo respaldar y recuperar tus datos
1. **Respaldo completo:** entra en **Configuración → Exportar estado completo** para descargar un archivo `respaldo-ingles-AAAA-MM-DD.json` con todos tus textos, oraciones, vocabulario, palabras difíciles, notas y preferencias.
2. **Restauración completa:** en el mismo navegador o en otro dispositivo, ve a **Configuración → Importar respaldo completo**, selecciona tu archivo JSON, revisa el resumen validado de registros y confirma la restauración. La restauración se ejecuta en una transacción atómica: ante cualquier error, la base de datos permanece intacta.
3. **Respaldo independiente de palabras difíciles:** desde la sección **Palabras difíciles** puedes exportar únicamente tu lista de repaso (`palabras-dificiles-AAAA-MM-DD.json`) e importarla en otro navegador sin duplicar registros existentes.

---

## 10. Limitaciones conocidas

- **Dependencia de voces del sistema en `SpeechSynthesis`:** las voces inglesas disponibles (US, UK, AU) dependen del sistema operativo y del navegador. Si el dispositivo no tiene voces en inglés instaladas, la reproducción se deshabilita y se informa al usuario.
- **Pausa/reanudación de `SpeechSynthesis`:** en algunos navegadores móviles Android/iOS, `speechSynthesis.pause()` y `resume()` presentan comportamiento inconsistente a nivel del motor del sistema operativo; el botón *Detener* siempre cancela la reproducción de forma fiable.
- **YouGlish requiere conexión y está sujeto a Fair Use Policy:** no funciona sin internet, puede verse afectado por bloqueadores de rastreadores/anuncios o cuotas de uso de YouGlish, y el control de velocidad depende del soporte del video de YouTube incrustado.
- **Inflexiones verbales en reconocimiento contextual:** el algoritmo de expresiones multipalabra compara secuencias exactas de palabras normalizadas (sin lematización automática) para evitar falsos positivos; por ejemplo, para resaltar `"got over"` y `"get over"`, conviene incluir la forma que aparece en el texto dentro de `verbos`.
- **Sin modo oscuro ni sincronización en la nube** en esta versión (fuera del alcance definido).
