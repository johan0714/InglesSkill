import type { CEFRLevel, VocabType } from '../types/domain';
import type { ImportedSentenceInput, ImportedVerbInput } from '../types/import';
import { sentenceContainsVerb } from '../utils/expression-matcher';
import { normalizeTextKey } from '../utils/normalize';

interface CuratedLexiconEntry {
  forms: string[];
  es: string;
  nivel: CEFRLevel;
  tipo: VocabType;
  explicacion: string;
}

const CEFR_ORDER: Record<CEFRLevel, number> = {
  A1: 0,
  A2: 1,
  B1: 2,
  B2: 3,
  C1: 4,
  C2: 5,
};

/**
 * Hand-curated, verified CEFR lexicon (A2–C1) of high-frequency phrasal verbs,
 * conversational expressions, and key verbs commonly heard in TED talks, interviews,
 * and natural spoken English. Entries are only included when a literal surface form
 * matches the imported text (never inventing IPA or unmatched records).
 */
export const CURATED_CEFR_LEXICON: readonly CuratedLexiconEntry[] = [
  // A2 — Core expressions & frequent phrasal verbs
  {
    forms: ['used to'],
    es: 'solía',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Expresa hábitos o estados pasados que ya no ocurren en el presente.',
  },
  {
    forms: ['a little bit', 'little bit'],
    es: 'un poco',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Se usa para suavizar una cantidad, petición o grado en inglés hablado.',
  },
  {
    forms: ['right now'],
    es: 'ahora mismo',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Señala el momento exacto presente.',
  },
  {
    forms: ['all right', 'alright'],
    es: 'bien / de acuerdo',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Expresión muy común para confirmar bienestar o mostrar acuerdo.',
  },
  {
    forms: ['at the time'],
    es: 'en ese momento / en aquel entonces',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Sitúa una acción o preferencia en una etapa pasada concreta.',
  },
  {
    forms: ['for a long time'],
    es: 'durante mucho tiempo',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Indica una duración extensa en el tiempo.',
  },
  {
    forms: ['kind of', 'sort of'],
    es: 'algo así como / un poco',
    nivel: 'A2',
    tipo: 'expresion',
    explicacion: 'Atenúa una afirmación o describe algo de forma aproximada al hablar.',
  },
  {
    forms: ['come on'],
    es: 'vamos / anda',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Se usa para animar, insistir o mostrar incredulidad amistosa.',
  },
  {
    forms: ['stand up', 'stood up', 'standing up'],
    es: 'ponerse de pie / levantarse',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Pasar de estar sentado a estar de pie.',
  },
  {
    forms: ['sit back', 'sat back', 'sitting back'],
    es: 'recostarse / volver a sentarse',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Relajarse apoyando la espalda o regresar al asiento.',
  },
  {
    forms: ['grow up', 'grew up', 'growing up'],
    es: 'crecer / criarse',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Pasar de la infancia a la edad adulta.',
  },
  {
    forms: ['wake up', 'woke up', 'waking up'],
    es: 'despertarse',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Dejar de dormir.',
  },
  {
    forms: ['find out', 'found out', 'finding out'],
    es: 'descubrir / averiguar',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Llegar a conocer un dato o verdad que antes no se sabía.',
  },
  {
    forms: ['give up', 'gave up', 'giving up'],
    es: 'rendirse / dejar de hacer algo',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Abandonar un intento o un hábito.',
  },
  {
    forms: ['pick up', 'picked up', 'picking up'],
    es: 'recoger / aprender sobre la marcha',
    nivel: 'A2',
    tipo: 'phrasal',
    explicacion: 'Levantar algo, pasar a buscar a alguien o adquirir una habilidad.',
  },
  {
    forms: ['improve', 'improved', 'improving'],
    es: 'mejorar',
    nivel: 'A2',
    tipo: 'verb',
    explicacion: 'Hacer que algo sea mejor o progresar en una habilidad.',
  },
  {
    forms: ['share', 'shared', 'sharing'],
    es: 'compartir',
    nivel: 'A2',
    tipo: 'verb',
    explicacion: 'Comunicar una idea o dividir algo con otras personas.',
  },
  {
    forms: ['remember', 'remembered', 'remembering'],
    es: 'recordar',
    nivel: 'A2',
    tipo: 'verb',
    explicacion: 'Traer a la memoria un hecho o información del pasado.',
  },
  {
    forms: ['understand', 'understood', 'understanding'],
    es: 'entender / comprender',
    nivel: 'A2',
    tipo: 'verb',
    explicacion: 'Captar el significado o funcionamiento de algo.',
  },
  {
    forms: ['explain', 'explained', 'explaining'],
    es: 'explicar',
    nivel: 'A2',
    tipo: 'verb',
    explicacion: 'Hacer comprensible una idea dando detalles o motivos.',
  },

  // B1 — Everyday phrasal verbs, connectors & mid-level verbs
  {
    forms: ['get back to', 'got back to'],
    es: 'volver a / retomar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Regresar a un tema anterior en una conversación o responder más tarde.',
  },
  {
    forms: ['get into', 'got into', 'getting into'],
    es: 'entrar en / meterse en',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Comenzar a participar en un sector, afición o situación.',
  },
  {
    forms: ['get over', 'got over', 'getting over'],
    es: 'superar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Recuperarse de una dificultad emocional, problema o enfermedad.',
  },
  {
    forms: ['get along', 'got along', 'getting along'],
    es: 'llevarse bien',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Mantener una buena relación con otra persona.',
  },
  {
    forms: ['keep away from', 'kept away from'],
    es: 'mantener alejado de',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Evitar acercarse a algo o impedir que alguien se acerque.',
  },
  {
    forms: ['based on'],
    es: 'basado en',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Indica la fuente, libro o principio que da origen a una obra o idea.',
  },
  {
    forms: ['as soon as'],
    es: 'en cuanto / tan pronto como',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Conecta dos acciones indicando que la segunda ocurre inmediatamente después.',
  },
  {
    forms: ['a bunch of'],
    es: 'un montón de / varios',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Expresión coloquial para referirse a un grupo numeroso de cosas o personas.',
  },
  {
    forms: ['there you go'],
    es: 'ahí lo tienes / eso es',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Se dice al confirmar algo, dar la razón o señalar que algo encaja.',
  },
  {
    forms: ['stuff like that', 'things like that'],
    es: 'cosas por el estilo',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Cierre conversacional para resumir ejemplos similares.',
  },
  {
    forms: ['make sense', 'makes sense', 'made sense'],
    es: 'tener sentido',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Indica que una idea o explicación resulta lógica y comprensible.',
  },
  {
    forms: ['look forward to', 'looking forward to'],
    es: 'esperar con ilusión',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Anticipar con entusiasmo un evento futuro.',
  },
  {
    forms: ['end up', 'ended up', 'ending up'],
    es: 'acabar / terminar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Llegar a un resultado o situación final, a menudo imprevista.',
  },
  {
    forms: ['turn out', 'turned out', 'turning out'],
    es: 'resultar / salir',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Desembocar en un resultado concreto que se descubre al final.',
  },
  {
    forms: ['point out', 'pointed out', 'pointing out'],
    es: 'señalar / hacer notar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Llamar la atención sobre un dato o detalle importante.',
  },
  {
    forms: ['work out', 'worked out', 'working out'],
    es: 'salir bien / resolver / entrenar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Tener un buen desenlace, calcular una solución o hacer ejercicio.',
  },
  {
    forms: ['carry on', 'carried on', 'carrying on'],
    es: 'continuar / seguir adelante',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Seguir haciendo una actividad a pesar de interrupciones.',
  },
  {
    forms: ['bring up', 'brought up', 'bringing up'],
    es: 'sacar un tema / criar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Mencionar un asunto en una conversación o educar a un niño.',
  },
  {
    forms: ['show up', 'showed up', 'showing up'],
    es: 'aparecer / presentarse',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Llegar a un lugar o evento, especialmente cuando se esperaba.',
  },
  {
    forms: ['take out', 'took me out', 'took out'],
    es: 'invitar a salir / sacar',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Invitar a alguien a comer o a un evento, o extraer algo.',
  },
  {
    forms: ['deal with', 'dealt with', 'dealing with'],
    es: 'lidiar con / encargarse de',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Afrontar un problema o gestionar una situación.',
  },
  {
    forms: ['depend on', 'depends on', 'depended on'],
    es: 'depender de',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Estar condicionado por otro factor o persona.',
  },
  {
    forms: ['focus on', 'focused on', 'focusing on'],
    es: 'centrarse en / enfocarse en',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Dirigir la atención principal hacia un punto concreto.',
  },
  {
    forms: ['realize', 'realized', 'realizing'],
    es: 'darse cuenta',
    nivel: 'B1',
    tipo: 'verb',
    explicacion: 'Comprender súbitamente una realidad o situación (falso amigo de "realizar").',
  },
  {
    forms: ['succeed', 'succeeded', 'succeeding'],
    es: 'tener éxito / lograrlo',
    nivel: 'B1',
    tipo: 'verb',
    explicacion: 'Alcanzar el objetivo que se perseguía.',
  },
  {
    forms: ['impress', 'impressed', 'impressing'],
    es: 'impresionar',
    nivel: 'B1',
    tipo: 'verb',
    explicacion: 'Causar admiración o una fuerte impresión positiva.',
  },
  {
    forms: ['disappointed', 'disappointing'],
    es: 'decepcionado / decepcionante',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Sentimiento cuando algo no cumple las expectativas esperadas.',
  },
  {
    forms: ['shocked', 'shocking'],
    es: 'impactado / impactante',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Sorpresa intensa o asombro ante algo inesperado.',
  },
  {
    forms: ['forgive', 'forgave', 'forgiven'],
    es: 'perdonar',
    nivel: 'B1',
    tipo: 'verb',
    explicacion: 'Dejar de guardar rencor por un error o falta.',
  },
  {
    forms: ['reliable'],
    es: 'confiable / de confianza',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Persona o sistema en el que se puede confiar de forma constante.',
  },
  {
    forms: ['entertaining'],
    es: 'entretenido',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Algo que mantiene el interés y resulta agradable de ver o escuchar.',
  },
  {
    forms: ['supposed to'],
    es: 'se supone que',
    nivel: 'B1',
    tipo: 'expresion',
    explicacion: 'Expresa una obligación, expectativa o regla acordada.',
  },
  {
    forms: ['run up', 'running up'],
    es: 'acercarse corriendo',
    nivel: 'B1',
    tipo: 'phrasal',
    explicacion: 'Ir corriendo hacia alguien o hacia un objeto.',
  },

  // B2 — Nuanced phrasal verbs, idioms & upper-intermediate vocabulary
  {
    forms: ['figure out', 'figured out', 'figuring out'],
    es: 'descifrar / llegar a entender',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Resolver o comprender algo tras pensar o observarlo.',
  },
  {
    forms: ['mess up', 'messed up', 'messing up'],
    es: 'meter la pata / arruinar',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Cometer un error importante o estropear una situación.',
  },
  {
    forms: ['kicked me off', 'kicked off', 'kick off'],
    es: 'echar / expulsar',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Expulsar a alguien de un programa, lugar o grupo (también iniciar un evento).',
  },
  {
    forms: ['bounced off', 'bounce off'],
    es: 'echar / despedir / rebotar',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'En contextos coloquiales, ser expulsado de un sitio o proyecto.',
  },
  {
    forms: ['tossed off', 'toss off'],
    es: 'echar / sacar a la fuerza',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Expresión informal para indicar que alguien fue expulsado.',
  },
  {
    forms: ['tape over', 'taped over'],
    es: 'cubrir con cinta adhesiva',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Tapar u ocultar una superficie pegando cinta encima.',
  },
  {
    forms: ['takes me aside', 'took me aside', 'take aside'],
    es: 'llevar aparte (para hablar en privado)',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Apartar brevemente a alguien del grupo para darle un consejo o advertencia.',
  },
  {
    forms: ['pops it open', 'pop open', 'popped open'],
    es: 'abrir de golpe',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Abrir algo rápidamente produciendo un chasquido.',
  },
  {
    forms: ['come up with', 'came up with', 'coming up with'],
    es: 'idear / ocurrirse',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Proponer una idea, solución o plan.',
  },
  {
    forms: ['run out of', 'ran out of', 'running out of'],
    es: 'quedarse sin',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Agotar por completo un recurso o tiempo disponible.',
  },
  {
    forms: ['put off', 'putting off'],
    es: 'posponer / aplazar',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Retrasar una tarea para un momento posterior.',
  },
  {
    forms: ['break down', 'broke down', 'breaking down'],
    es: 'desglosar / averiarse',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Dividir algo complejo en partes más simples, o dejar de funcionar.',
  },
  {
    forms: ['stand out', 'stood out', 'standing out'],
    es: 'destacar / sobresalir',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Resultar claramente visible o superior respecto al resto.',
  },
  {
    forms: ['rely on', 'relied on', 'relying on'],
    es: 'depender de / confiar en',
    nivel: 'B2',
    tipo: 'phrasal',
    explicacion: 'Necesitar el apoyo o funcionamiento fiable de algo o alguien.',
  },
  {
    forms: ['a good grasp of', 'good grasp of', 'grasp'],
    es: 'un buen dominio de / comprender',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Indica comprensión sólida y manejo fluido de una habilidad o idioma.',
  },
  {
    forms: ['learned my lesson', 'learn my lesson', 'learn a lesson'],
    es: 'aprender la lección',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Sacar una enseñanza práctica tras cometer un error.',
  },
  {
    forms: ['cross that line', 'cross the line', 'crossed the line'],
    es: 'cruzar el límite / pasarse de la raya',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Superar lo socialmente aceptable o respetuoso.',
  },
  {
    forms: ['too much to handle'],
    es: 'demasiado difícil de controlar',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Describe a alguien o una situación que supera la capacidad de gestión.',
  },
  {
    forms: ['convey', 'conveyed', 'conveying'],
    es: 'transmitir / comunicar',
    nivel: 'B2',
    tipo: 'verb',
    explicacion: 'Expresar con precisión ideas, matices o emociones.',
  },
  {
    forms: ['enforce', 'enforced', 'enforcing'],
    es: 'imponer / hacer cumplir',
    nivel: 'B2',
    tipo: 'verb',
    explicacion: 'Obligar a seguir una norma, estructura o regla.',
  },
  {
    forms: ['hilarious'],
    es: 'divertidísimo / desternillante',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Algo extremadamente gracioso.',
  },
  {
    forms: ['legitimate'],
    es: 'legítimo / de verdad',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Auténtico, serio o reconocido formalmente.',
  },
  {
    forms: ['permanent'],
    es: 'permanente',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Que dura indefinidamente sin borrarse.',
  },
  {
    forms: ['supposedly'],
    es: 'supuestamente',
    nivel: 'B2',
    tipo: 'expresion',
    explicacion: 'Indica que algo se afirma pero el hablante no lo da por seguro.',
  },
  {
    forms: ['possess', 'possessed'],
    es: 'poseer / tener',
    nivel: 'B2',
    tipo: 'verb',
    explicacion: 'Contar con una cualidad, habilidad o propiedad (registro más formal).',
  },
  {
    forms: ['nailed', 'nail'],
    es: 'clavar / hacer a la perfección',
    nivel: 'B2',
    tipo: 'verb',
    explicacion: 'En inglés hablado, ejecutar una actuación, prueba o escena de forma impecable.',
  },
  {
    forms: ['filed', 'file'],
    es: 'presentar (un documento o trámite)',
    nivel: 'B2',
    tipo: 'verb',
    explicacion: 'Entregar formalmente una declaración, solicitud o impuesto.',
  },

  // C1 — Idiomatic, expressive & advanced vocabulary
  {
    forms: ['cracking up', 'cracked up', 'crack up'],
    es: 'morirse de risa',
    nivel: 'C1',
    tipo: 'phrasal',
    explicacion: 'Estallar en carcajadas incontrolables.',
  },
  {
    forms: ['in hysterics'],
    es: 'muerto de risa / atacado de risa',
    nivel: 'C1',
    tipo: 'expresion',
    explicacion: 'Estado de risa incontrolable compartido por una o varias personas.',
  },
  {
    forms: ['blank slates', 'blank slate'],
    es: 'pizarras en blanco / empezar desde cero',
    nivel: 'C1',
    tipo: 'expresion',
    explicacion: 'Metáfora para una mente o sistema sin conocimiento previo incorporado.',
  },
  {
    forms: ['crestfallen'],
    es: 'abatido / cabizbajo',
    nivel: 'C1',
    tipo: 'expresion',
    explicacion: 'Profundamente desanimado o decepcionado tras un revés.',
  },
  {
    forms: ['dissected', 'dissect'],
    es: 'diseccionar / analizar parte por parte',
    nivel: 'C1',
    tipo: 'verb',
    explicacion: 'Dividir o examinar minuciosamente cada componente de algo.',
  },
  {
    forms: ['agitated'],
    es: 'irritado / nervioso',
    nivel: 'C1',
    tipo: 'expresion',
    explicacion: 'Alterado emocionalmente por frustración o impaciencia.',
  },
  {
    forms: ['smart-ass'],
    es: 'sabelotodo / insolente',
    nivel: 'C1',
    tipo: 'expresion',
    explicacion: 'Término coloquial para alguien que responde con arrogancia o burla.',
  },
];

/**
 * Extracts verified CEFR-classified vocabulary entries from the curated lexicon
 * ONLY when their exact surface form literally appears in the provided sentences.
 * Sorted cleanly by CEFR level (A1 -> C2), then alphabetically.
 */
export function extractCuratedVocabularyFromSentences(
  sentences: Pick<ImportedSentenceInput, 'en'>[]
): ImportedVerbInput[] {
  const results: ImportedVerbInput[] = [];
  const seenKeys = new Set<string>();

  for (let idx = 0; idx < CURATED_CEFR_LEXICON.length; idx += 1) {
    const entry = CURATED_CEFR_LEXICON[idx]!;

    // Prefer longer/more specific surface forms first
    const orderedForms = [...entry.forms].sort((a, b) => b.length - a.length);
    for (const form of orderedForms) {
      const normKey = normalizeTextKey(form);
      if (seenKeys.has(normKey)) continue;

      const matched = sentences.some((s) =>
        sentenceContainsVerb(s.en, {
          id: `lex-${idx}`,
          textoId: 'lex',
          verbo: form,
          verboNormalizado: normKey,
          es: entry.es,
          nivel: entry.nivel,
          tipo: entry.tipo,
        })
      );

      if (matched) {
        seenKeys.add(normKey);
        results.push({
          verbo: form,
          es: entry.es,
          nivel: entry.nivel,
          tipo: entry.tipo,
          explicacion: entry.explicacion,
        });
        break; // One matched surface form per curated lexicon concept
      }
    }
  }

  results.sort((a, b) => {
    const lvlDiff = CEFR_ORDER[a.nivel] - CEFR_ORDER[b.nivel];
    if (lvlDiff !== 0) return lvlDiff;
    return a.verbo.localeCompare(b.verbo, 'en', { sensitivity: 'base' });
  });

  return results;
}
