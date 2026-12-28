# Servidor MCP local — Cuaderno de Inglés

Servidor local **Model Context Protocol (MCP)** por transporte `stdio` para usar **Cuaderno de Inglés** desde **Antigravity** o **Claude Desktop**. Permite procesar subtítulos `.srt` / `.vtt` / `.txt` de Glasp y YouTube, sincronizar tiempos exactos (`inicio` y `fin` respetando aplausos) y **organizar automáticamente el vocabulario por niveles CEFR (`A1`–`C2`)** verificando que cada expresión coincida literalmente en el texto.

> Reutiliza exactamente el mismo validador JSON, el algoritmo de expresiones multipalabra y el alineador de subtítulos que usa la aplicación web.

## 1. Compilar el servidor MCP

Desde la raíz del repositorio:

```bash
npm run build:mcp
```

En Windows con PowerShell restringido:

```powershell
npm.cmd run build:mcp
```

Esto genera el ejecutable `mcp-server/dist/index.mjs`.

## 2. Conectar en Antigravity o Claude Desktop

### En Antigravity
Añade la entrada `cuaderno-de-ingles` de [mcp_config.example.json](./mcp_config.example.json) en tu configuración global `~/.gemini/config/mcp_config.json` (ajustando la ruta si moviste la carpeta del proyecto):

```json
{
  "mcpServers": {
    "cuaderno-de-ingles": {
      "command": "node",
      "args": [
        "C:/Users/Yesly/Desktop/Pedro Ramon Albarracin/InglesSkill/mcp-server/dist/index.mjs"
      ]
    }
  }
}
```

### En Claude Desktop
Añade el mismo bloque `mcpServers` en `%APPDATA%\Claude\claude_desktop_config.json` y reinicia Claude Desktop.

## 3. Herramientas MCP disponibles

| Herramienta | Qué hace |
| :--- | :--- |
| `parse_subtitles_for_study` | Lee un `.srt`, `.vtt` o `.txt` (Glasp/YouTube), limpia `[Applause]`/`[Music]` conservando pausas reales y agrupa en oraciones y párrafos con `inicio`/`fin`. |
| `align_json_with_subtitles` | Alinea un JSON de lectura existente con su `.srt`/`.vtt`/`.txt` y guarda `inicio`/`fin` exactos para karaoke sin desfase. |
| `organize_vocabulary_by_level` | Valida, deduplica y ordena vocabulario por nivel CEFR (`A1` → `C2`), verifica coincidencia exacta en el texto (sugiriendo la forma literal si difiere) y guarda el JSON listo para importar. |
| `inspect_study_json` | Audita un JSON de lectura o respaldo: cobertura de tiempos, distribución por nivel `A1–C2`, tipo y posibles verbos sin coincidencia. |
| `save_study_json` | Valida estrictamente un JSON completo (`titulo`, `youtubeUrl?`, `oraciones`, `verbos`) y lo guarda formateado en UTF-8. |

También incluye el prompt guiado **`organizar_vocabulario_por_niveles`** para preparar cualquier `.srt` o `.json` en un paso.
