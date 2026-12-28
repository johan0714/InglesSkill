// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createCuadernoInglesMcpServer } from './index';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuaderno-mcp-e2e-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('MCP Server — protocolo cliente/servidor end-to-end', () => {
  it('expone las 5 herramientas y el prompt CEFR, organiza vocabulario por niveles y guarda JSON válido', async () => {
    const server = createCuadernoInglesMcpServer();
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const toolsList = await client.listTools();
      const toolNames = toolsList.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        'align_json_with_subtitles',
        'inspect_study_json',
        'organize_vocabulary_by_level',
        'parse_subtitles_for_study',
        'save_study_json',
      ]);

      const promptsList = await client.listPrompts();
      expect(promptsList.prompts.map((p) => p.name)).toContain('organizar_vocabulario_por_niveles');

      const promptRes = await client.getPrompt({
        name: 'organizar_vocabulario_por_niveles',
        arguments: { archivo: 'demo.srt', youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' },
      });
      expect(promptRes.messages[0]?.content.type).toBe('text');

      const dir = createTempDir();
      const baseJson = path.join(dir, 'base.json');
      const enrichedJson = path.join(dir, 'enriched.json');

      // 1. save_study_json crea un JSON base sin verbos
      const saveRes = await client.callTool({
        name: 'save_study_json',
        arguments: {
          titulo: 'MCP Study Test',
          oraciones: [
            {
              en: 'It took me months to get over the setback.',
              es: 'Me llevó meses superar el contratiempo.',
              parrafo: 1,
              inicio: 2,
              fin: 5.5,
            },
            {
              en: 'Now I have a good grasp of English.',
              es: 'Ahora tengo un buen dominio del inglés.',
              parrafo: 1,
              inicio: 6,
              fin: 9,
            },
          ],
          verbos: [],
          outputPath: baseJson,
        },
      });
      expect(saveRes.isError).not.toBe(true);

      // 2. organize_vocabulary_by_level clasifica y ordena por niveles CEFR (B1 -> B2)
      const orgRes = await client.callTool({
        name: 'organize_vocabulary_by_level',
        arguments: {
          jsonPath: baseJson,
          verbs: [
            {
              verbo: 'a good grasp of',
              es: 'un buen dominio de',
              nivel: 'B2',
              tipo: 'expresion',
              explicacion: 'Expresa dominio sólido de un tema o habilidad.',
            },
            {
              verbo: 'get over',
              es: 'superar',
              nivel: 'B1',
              tipo: 'phrasal',
            },
          ],
          outputPath: enrichedJson,
        },
      });
      expect(orgRes.isError).not.toBe(true);

      const savedData = JSON.parse(fs.readFileSync(enrichedJson, 'utf8')) as {
        verbos: { verbo: string; nivel: string }[];
      };
      expect(savedData.verbos.map((v) => `${v.nivel}:${v.verbo}`)).toEqual([
        'B1:get over',
        'B2:a good grasp of',
      ]);

      // 3. inspect_study_json verifica 0 verbos sin coincidencia y 2 oraciones con tiempos
      const inspectRes = await client.callTool({
        name: 'inspect_study_json',
        arguments: { jsonPath: enrichedJson },
      });
      const textBlock = (inspectRes.content as { type: string; text: string }[])[0]!;
      const report = JSON.parse(textBlock.text) as {
        ok: boolean;
        timedSentencesCount: number;
        countsByLevel: Record<string, number>;
        unmatchedVerbs: unknown[];
      };
      expect(report.ok).toBe(true);
      expect(report.timedSentencesCount).toBe(2);
      expect(report.countsByLevel.B1).toBe(1);
      expect(report.countsByLevel.B2).toBe(1);
      expect(report.unmatchedVerbs).toHaveLength(0);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
