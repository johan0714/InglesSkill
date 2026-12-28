import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { CEFR_LEVELS, VOCAB_TYPES } from '../../src/types/domain';
import type { ImportedContentPayload, ImportedVerbInput } from '../../src/types/import';
import { normalizeYouTubeUrl } from '../../src/services/youtube';
import { parseAndValidateContentJson } from '../../src/utils/json-validator';
import {
  alignStudyJsonWithSubtitles,
  auditAndOrganizeVocabulary,
  groupSubtitleCuesIntoSentences,
  inspectStudyJsonFile,
  saveValidatedStudyJson,
} from './core';

const cefrLevelSchema = z.enum(CEFR_LEVELS);
const vocabTypeSchema = z.enum(VOCAB_TYPES);

const sentenceInputSchema = z.object({
  en: z.string().min(1).describe('Oración en inglés'),
  es: z.string().min(1).describe('Traducción natural al español'),
  parrafo: z.number().int().min(1).describe('Número de párrafo (entero >= 1)'),
  inicio: z.number().min(0).optional().describe('Segundo exacto de inicio en el video'),
  fin: z.number().min(0).optional().describe('Segundo exacto de fin en el video'),
});

const verbInputSchema = z.object({
  verbo: z
    .string()
    .min(1)
    .describe('Forma exacta de la palabra, phrasal verb o expresión tal como aparece en las oraciones'),
  es: z.string().min(1).describe('Traducción contextual al español (no literal)'),
  nivel: cefrLevelSchema.describe('Nivel CEFR: A1, A2, B1, B2, C1 o C2'),
  tipo: vocabTypeSchema.describe('Tipo: verb, phrasal o expresion'),
  ipa: z.string().optional().describe('Transcripción IPA fiable (omitir si no se tiene certeza)'),
  explicacion: z.string().optional().describe('Explicación breve del uso contextual en español'),
  ejemplos: z
    .array(z.string().min(1))
    .optional()
    .describe('Oraciones de ejemplo reales en inglés'),
});

export function createCuadernoInglesMcpServer(): McpServer {
  const server = new McpServer({
    name: 'cuaderno-de-ingles',
    version: '1.0.0',
  });

  // 1. Inspect and audit an existing study JSON or full backup
  server.registerTool(
    'inspect_study_json',
    {
      title: 'Inspeccionar JSON de estudio',
      description:
        'Valida e inspecciona un archivo JSON de lectura o respaldo de Cuaderno de Inglés. Muestra cuántas oraciones tienen tiempos sincronizados, el conteo de vocabulario por nivel CEFR (A1–C2) y qué entradas de vocabulario no coinciden exactamente en el texto.',
      inputSchema: {
        jsonPath: z.string().min(1).describe('Ruta absoluta o relativa al archivo .json'),
      },
    },
    async ({ jsonPath }) => {
      try {
        const report = inspectStudyJsonFile(jsonPath);
        return {
          isError: !report.ok,
          content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error al leer el archivo: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        };
      }
    }
  );

  // 2. Parse subtitles (.srt / .vtt / Glasp .txt) into timed sentences & paragraphs
  server.registerTool(
    'parse_subtitles_for_study',
    {
      title: 'Preparar subtítulos (.srt / Glasp) para estudio',
      description:
        'Lee un archivo .srt, .vtt o .txt de Glasp/YouTube (o texto pegado), limpia ruido como [Applause]/[Music] conservando los huecos de pausa reales, y devuelve oraciones agrupadas en párrafos con tiempos exactos inicio/fin listas para traducir al español y extraer vocabulario por niveles CEFR.',
      inputSchema: {
        subtitlePath: z
          .string()
          .optional()
          .describe('Ruta al archivo .srt, .vtt o .txt descargado de Glasp/YouTube'),
        subtitleText: z
          .string()
          .optional()
          .describe('Contenido de subtítulos con marcas de tiempo (si no se usa subtitlePath)'),
        maxWordsPerSentence: z
          .number()
          .int()
          .min(6)
          .max(40)
          .optional()
          .describe('Máximo de palabras por oración agrupada (por defecto 18)'),
        sentencesPerParagraph: z
          .number()
          .int()
          .min(2)
          .max(15)
          .optional()
          .describe('Oraciones por párrafo (por defecto 5)'),
      },
    },
    async ({ subtitlePath, subtitleText, maxWordsPerSentence, sentencesPerParagraph }) => {
      try {
        const raw = subtitlePath
          ? fs.readFileSync(path.resolve(subtitlePath), 'utf8')
          : (subtitleText ?? '');
        if (!raw.trim()) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: 'Debes indicar subtitlePath o subtitleText con marcas de tiempo.',
              },
            ],
          };
        }
        const parsed = groupSubtitleCuesIntoSentences(raw, {
          sourceFilePath: subtitlePath,
          maxWordsPerSentence,
          sentencesPerParagraph,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(parsed, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error al procesar subtítulos: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        };
      }
    }
  );

  // 3. Align an existing study JSON with its SRT/VTT/Glasp subtitle file
  server.registerTool(
    'align_json_with_subtitles',
    {
      title: 'Sincronizar JSON con subtítulos (.srt / Glasp)',
      description:
        'Alinea automáticamente las oraciones de un archivo JSON existente con su archivo .srt/.vtt/.txt de Glasp o YouTube, guardando tiempos exactos inicio/fin que respetan pausas y aplausos para karaoke sin desfase.',
      inputSchema: {
        jsonPath: z.string().min(1).describe('Ruta al archivo JSON de lectura existente'),
        subtitlePath: z.string().optional().describe('Ruta al archivo .srt, .vtt o .txt'),
        subtitleText: z.string().optional().describe('Texto con marcas de tiempo (alternativa a subtitlePath)'),
        youtubeUrl: z.string().optional().describe('URL de YouTube opcional para incrustar en el JSON'),
        outputPath: z
          .string()
          .optional()
          .describe('Ruta donde guardar el JSON sincronizado (si se omite, solo devuelve el diagnóstico)'),
      },
    },
    async (args) => {
      try {
        const res = alignStudyJsonWithSubtitles(args);
        return {
          isError: !res.ok,
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error al sincronizar: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        };
      }
    }
  );

  // 4. Organize, validate and audit curated vocabulary by CEFR level (A1-C2) on an existing JSON
  server.registerTool(
    'organize_vocabulary_by_level',
    {
      title: 'Organizar vocabulario por niveles CEFR (A1–C2)',
      description:
        'Toma un archivo JSON de lectura existente y una lista de verbos, phrasal verbs y expresiones clasificados por nivel CEFR (A1–C2). Valida el formato, ordena por nivel CEFR y alfabéticamente, verifica con el motor exacto de Cuaderno de Inglés qué expresiones coinciden textualmente en las oraciones (sugiriendo la forma exacta si alguna no coincide) y guarda el JSON enriquecido.',
      inputSchema: {
        jsonPath: z.string().min(1).describe('Ruta al archivo JSON de lectura a enriquecer'),
        verbs: z
          .array(verbInputSchema)
          .min(1)
          .describe('Lista de vocabulario clasificado por nivel CEFR (A1–C2)'),
        mergeExisting: z
          .boolean()
          .optional()
          .default(true)
          .describe('Si true, combina con los verbos ya presentes en el JSON sin duplicados'),
        youtubeUrl: z.string().optional().describe('URL opcional de YouTube para guardar en el JSON'),
        outputPath: z
          .string()
          .optional()
          .describe('Ruta de salida (si se omite, actualiza solo en reporte sin escribir archivo)'),
      },
    },
    async ({ jsonPath, verbs, mergeExisting = true, youtubeUrl, outputPath }) => {
      try {
        const resolved = path.resolve(jsonPath);
        const raw = fs.readFileSync(resolved, 'utf8');
        const parsed = parseAndValidateContentJson(raw);
        if (!parsed.ok || !parsed.data) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  { ok: false, error: 'El JSON base no es válido.', errors: parsed.errors },
                  null,
                  2
                ),
              },
            ],
          };
        }

        let normalizedYt = parsed.data.youtubeUrl;
        if (youtubeUrl) {
          const clean = normalizeYouTubeUrl(youtubeUrl);
          if (!clean) {
            return {
              isError: true,
              content: [{ type: 'text', text: 'La URL de YouTube proporcionada no es válida.' }],
            };
          }
          normalizedYt = clean;
        }

        const combinedVerbs: ImportedVerbInput[] = mergeExisting
          ? [...parsed.data.verbos, ...verbs]
          : [...verbs];

        const payload: ImportedContentPayload = {
          titulo: parsed.data.titulo,
          ...(normalizedYt ? { youtubeUrl: normalizedYt } : {}),
          oraciones: parsed.data.oraciones,
          verbos: combinedVerbs,
        };

        if (outputPath) {
          const saved = saveValidatedStudyJson(payload, outputPath);
          return {
            isError: !saved.ok,
            content: [{ type: 'text', text: JSON.stringify(saved, null, 2) }],
          };
        }

        const audit = auditAndOrganizeVocabulary(payload.oraciones, payload.verbos);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ok: true,
                  titulo: payload.titulo,
                  saved: false,
                  totalVerbs: audit.sortedVerbs.length,
                  countsByLevel: audit.countsByLevel,
                  countsByType: audit.countsByType,
                  matchedCount: audit.matchedVerbs.length,
                  unmatchedVerbs: audit.unmatchedVerbs,
                  byLevel: audit.byLevel,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error al organizar vocabulario: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        };
      }
    }
  );

  // 5. Save a brand-new complete study JSON ready for import into Cuaderno de Inglés
  server.registerTool(
    'save_study_json',
    {
      title: 'Validar y guardar JSON completo para Cuaderno de Inglés',
      description:
        'Valida un JSON completo (titulo, youtubeUrl opcional, oraciones con inicio/fin opcionales y verbos por nivel CEFR A1–C2), ordena el vocabulario por niveles, audita qué expresiones coinciden en el texto y guarda el archivo listo para importar en la aplicación.',
      inputSchema: {
        titulo: z.string().min(1).describe('Título de la lectura'),
        youtubeUrl: z.string().optional().describe('Enlace de YouTube válido (opcional)'),
        oraciones: z.array(sentenceInputSchema).min(1).describe('Lista de oraciones en inglés y español'),
        verbos: z.array(verbInputSchema).describe('Lista de vocabulario organizado por nivel CEFR'),
        outputPath: z.string().min(1).describe('Ruta donde guardar el archivo .json final'),
      },
    },
    async ({ titulo, youtubeUrl, oraciones, verbos, outputPath }) => {
      try {
        const saved = saveValidatedStudyJson(
          { titulo, ...(youtubeUrl ? { youtubeUrl } : {}), oraciones, verbos },
          outputPath
        );
        return {
          isError: !saved.ok,
          content: [{ type: 'text', text: JSON.stringify(saved, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Error al guardar JSON: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        };
      }
    }
  );

  // Guided MCP Prompt for curating CEFR vocabulary cleanly
  server.registerPrompt(
    'organizar_vocabulario_por_niveles',
    {
      title: 'Organizar vocabulario por niveles CEFR (A1–C2)',
      description:
        'Flujo guiado para extraer y organizar verbos, phrasal verbs y expresiones de un JSON o archivo .srt por niveles CEFR (A1–C2) listo para importar en Cuaderno de Inglés.',
      argsSchema: {
        archivo: z.string().describe('Ruta al archivo .json o .srt a procesar'),
        youtubeUrl: z.string().optional().describe('URL opcional del video de YouTube'),
        objetivoNivel: z
          .string()
          .optional()
          .describe('Enfoque de nivel (por defecto: A2–B1 avanzando hacia B2)'),
      },
    },
    async ({ archivo, youtubeUrl, objetivoNivel }) => {
      const target = objetivoNivel?.trim() || 'hispanohablante A2–B1 con objetivo B2';
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Procesa el archivo "${archivo}"${youtubeUrl ? ` (video: ${youtubeUrl})` : ''} para Cuaderno de Inglés (${target}):`,
                '1. Si es un .srt/.vtt/.txt, llama a `parse_subtitles_for_study` para obtener oraciones y tiempos exactos inicio/fin; si ya es .json, llama a `inspect_study_json` (y `align_json_with_subtitles` si también hay subtítulos).',
                '2. Extrae entre 20 y 35 elementos útiles y reales que aparezcan LITERALMENTE en las oraciones: prioriza phrasal verbs, expresiones idiomáticas y verbos clave de niveles A2, B1, B2 y C1.',
                '3. Reglas estrictas:',
                '   - Usa la forma EXACTA tal como aparece en la oración (por ejemplo "kicked me off" o "cracking up" si aparece así) para que se subraye automáticamente en Lectura.',
                '   - Traducción contextual al español (nunca literal; p. ej. "get over" -> "superar").',
                '   - Clasifica rigurosamente nivel CEFR (A1, A2, B1, B2, C1 o C2) y tipo (verb, phrasal o expresion).',
                '   - Incluye `explicacion` breve en español y 1–2 `ejemplos` naturales en inglés; omite `ipa` si no tienes certeza absoluta (nunca inventar IPA).',
                '4. Llama a `organize_vocabulary_by_level` o `save_study_json` y revisa `unmatchedVerbs`: si alguna expresión no coincidió, ajústala a la forma literal del texto y vuelve a guardar hasta lograr 0 sin coincidencia.',
              ].join('\n'),
            },
          },
        ],
      };
    }
  );

  return server;
}

async function main(): Promise<void> {
  const server = createCuadernoInglesMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// Only start stdio listener when executed directly as CLI entry point (not when imported in tests)
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(path.join('dist', 'index.mjs'));

if (isDirectRun) {
  main().catch((err) => {
    process.stderr.write(
      `[cuaderno-de-ingles-mcp] Error fatal: ${err instanceof Error ? err.message : String(err)}\n`
    );
    process.exit(1);
  });
}
