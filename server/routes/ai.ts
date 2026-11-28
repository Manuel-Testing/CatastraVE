import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Router } from 'express';
import { CANALES_DIFUSION } from '../../src/data/channels';
import { AI_TIMEOUT_MS } from '../config';
import {
  asyncHandler,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { createRateLimiter, sanitizeText } from '../security';
import {
  DEFAULT_TENANT_ID,
  findPropertyById,
  getAllProperties,
  getBrandConfig,
} from '../store';

export const aiRouter = Router();

const aiLimiter = createRateLimiter(10 * 60 * 1000, 30);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Tiempo de espera agotado al contactar con Gemini AI.'));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function formatPropertyFactsForAi(
  prop: NonNullable<ReturnType<typeof findPropertyById>>,
  exchangeRate = 46.5
): string {
  const activeServices: string[] = [];
  if (prop.servicios.plantaElectrica) activeServices.push('Planta Eléctrica 100%');
  if (prop.servicios.pozoAgua) activeServices.push('Pozo de Agua / Tanque');
  if (prop.servicios.fibraOptica) activeServices.push('Fibra Óptica Activa');
  if (prop.servicios.vigilancia247) activeServices.push('Vigilancia 24/7');

  const missingServices: string[] = [];
  if (!prop.servicios.plantaElectrica) missingServices.push('Sin planta eléctrica 100%');
  if (!prop.servicios.pozoAgua) missingServices.push('Sin pozo de agua verificado');
  if (!prop.servicios.fibraOptica) missingServices.push('Sin fibra óptica verificada');
  if (!prop.servicios.vigilancia247) missingServices.push('Sin vigilancia 24/7 verificada');

  const bsRef = (prop.precioUsd * exchangeRate).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return [
    `Código: ${prop.codigo}`,
    `Título: ${prop.titulo}`,
    `Operación: ${prop.operacion} (${prop.tipoInmueble})`,
    `Ubicación: ${prop.urbanizacion}, ${prop.ciudad}, Venezuela`,
    `Precio: $${prop.precioUsd.toLocaleString('en-US')} USD${prop.operacion === 'Alquiler' ? '/mes' : ''} (Ref. Bs. ${bsRef} a tasa ${exchangeRate.toFixed(2)} Bs/USD)`,
    `Distribución: ${prop.habitaciones} hab, ${prop.banos} baños, ${prop.metrosCuadrados} m², ${prop.puestosEstacionamiento} puestos`,
    `Servicios garantizados activos: ${activeServices.join(', ') || 'Ninguno marcado'}`,
    `Servicios NO activos: ${missingServices.join(', ') || 'Todos activos'}`,
    `Documentos verificados: ${prop.documentosVerificados ? 'Sí' : 'Pendiente verificación Broker'}`,
    `Ficha Catastral: ${prop.estadoLegal.fichaCatastral}`,
    `Solvencia Municipal: ${prop.estadoLegal.solvenciaMunicipal}`,
    `Registro Público: ${prop.estadoLegal.registroPublico}`,
    `Descripción actual: ${prop.descripcion}`,
  ].join('\n');
}

// Protected Gemini AI Description Generator (Requires Authenticated Broker or Advisor)
aiRouter.post(
  '/generate-description',
  requireAuth,
  aiLimiter,
  asyncHandler(async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'La clave de Gemini AI no está configurada en el panel de secretos del servidor.',
      });
      return;
    }

    const body = req.body ?? {};
    const titulo = sanitizeText(body.titulo, 140);
    const operacion = sanitizeText(body.operacion, 20) || 'Venta';
    const tipoInmueble = sanitizeText(body.tipoInmueble, 30) || 'Apartamento';
    const ciudad = sanitizeText(body.ciudad, 40) || 'Caracas';
    const urbanizacion = sanitizeText(body.urbanizacion, 80);
    const rawPrice = Number(body.precioUsd);
    const precioUsd = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0;
    const habitaciones = sanitizeText(String(body.habitaciones ?? ''), 6);
    const banos = sanitizeText(String(body.banos ?? ''), 6);
    const metrosCuadrados = sanitizeText(String(body.metrosCuadrados ?? ''), 8);
    const puestosEstacionamiento = sanitizeText(
      String(body.puestosEstacionamiento ?? ''),
      6
    );
    const servicios = body.servicios ?? {};

    const activeServices: string[] = [];
    if (servicios.plantaElectrica) activeServices.push('Planta eléctrica 100%');
    if (servicios.pozoAgua)
      activeServices.push('Pozo de agua profundo / tanque de alta capacidad');
    if (servicios.fibraOptica)
      activeServices.push('Internet por fibra óptica de alta velocidad');
    if (servicios.vigilancia247)
      activeServices.push('Vigilancia privada y control de acceso 24/7');

    const prompt = `Redacta una descripción inmobiliaria profesional, persuasiva y lista para publicar en portales inmobiliarios y redes sociales en Venezuela usando estos datos reales del inmueble:

- Título base: ${titulo || `${tipoInmueble} en ${urbanizacion || ciudad}`}
- Operación: ${operacion}
- Tipo de inmueble: ${tipoInmueble}
- Ubicación: ${urbanizacion ? `${urbanizacion}, ` : ''}${ciudad}, Venezuela
- Precio en USD: ${precioUsd > 0 ? `$${precioUsd.toLocaleString('en-US')} USD` : 'A consultar'}
- Distribución: ${habitaciones || 'N/A'} habitaciones, ${banos || 'N/A'} baños, ${metrosCuadrados || 'N/A'} m², ${puestosEstacionamiento || '1'} puestos de estacionamiento
- Servicios garantizados activos: ${activeServices.length > 0 ? activeServices.join(', ') : 'Servicios básicos operativos'}

Instrucciones de redacción:
1. Escribe en español natural de Venezuela, con tono ejecutivo, confiable y atractivo (máximo 2 emojis sutiles).
2. Destaca con fuerza los servicios garantizados y menciona que cuenta con documentación auditada.
3. Estructura en 2 párrafos breves seguidos de una lista limpia de 3 a 4 puntos clave con viñetas simples ("•").
4. Extensión aproximada: entre 110 y 155 palabras. Sin corchetes ni campos vacíos.`;

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'Eres Solvens IA, el redactor inmobiliario senior especialista en el mercado residencial y corporativo de Venezuela.',
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        }),
        AI_TIMEOUT_MS
      );

      const generatedText = response.text?.trim();
      if (!generatedText) {
        res.status(502).json({
          error: 'El modelo no devolvió contenido. Intenta nuevamente.',
        });
        return;
      }

      res.json({ description: generatedText });
    } catch (err: unknown) {
      console.error('Error generating property description:', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Error al conectar con Gemini AI.';
      res.status(502).json({
        error: `No se pudo generar la descripción: ${message}`,
      });
    }
  })
);

type CopilotMode =
  | 'whatsapp_reply'
  | 'captacion_pitch'
  | 'broker_preaudit'
  | 'broker_briefing';

// Solvens IA — Intelligent Copilot for Advisors & Broker
aiRouter.post(
  '/ai/copilot',
  requireAuth,
  aiLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'La clave de Gemini AI no está configurada en Settings > Secrets.',
      });
      return;
    }

    const user = req.authUser!;
    const body = req.body ?? {};
    const mode = body.mode as CopilotMode;
    const propertyId = sanitizeText(body.propertyId, 80);
    const userPrompt = sanitizeText(body.prompt, 1200);

    if (
      mode !== 'whatsapp_reply' &&
      mode !== 'captacion_pitch' &&
      mode !== 'broker_preaudit' &&
      mode !== 'broker_briefing'
    ) {
      res.status(400).json({ error: 'Modo de Solvens IA inválido.' });
      return;
    }

    if (
      (mode === 'broker_preaudit' || mode === 'broker_briefing') &&
      user.role !== 'broker'
    ) {
      res.status(403).json({
        error: 'Este modo de auditoría y dirección es exclusivo del Broker.',
      });
      return;
    }

    const brand = getBrandConfig(user.tenantId);
    const rawRate = Number(body.exchangeRate);
    const defaultAgencyRate =
      brand.exchangeRate && brand.exchangeRate > 0 ? brand.exchangeRate : 46.5;
    const exchangeRate =
      Number.isFinite(rawRate) && rawRate > 0 ? rawRate : defaultAgencyRate;

    // Modes tied to a specific property
    if (
      mode === 'whatsapp_reply' ||
      mode === 'captacion_pitch' ||
      mode === 'broker_preaudit'
    ) {
      const prop = findPropertyById(propertyId);
      if (!prop) {
        res.status(404).json({
          error: 'Selecciona un inmueble válido para analizar con Solvens IA.',
        });
        return;
      }

      if ((prop.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
        res.status(403).json({
          error: 'No tienes acceso a captaciones de otra oficina.',
        });
        return;
      }

      if (user.role !== 'broker' && prop.ownerId !== user.sub) {
        res.status(403).json({
          error: 'Solo puedes consultar con Solvens IA tus propias captaciones.',
        });
        return;
      }

      const propertyFacts = formatPropertyFactsForAi(prop, exchangeRate);

      if (mode === 'broker_preaudit') {
        const channelsSummary = (prop.captacionControl?.canales ?? [])
          .map((ch) => {
            const label =
              CANALES_DIFUSION.find((m) => m.id === ch.canal)?.label || ch.canal;
            return `- ${label}: ${ch.publicado ? 'Publicado' : 'No publicado'}${ch.urlPublicacion ? ` (${ch.urlPublicacion})` : ' (Sin enlace)'} · ${ch.consultasRecibidas} consultas`;
          })
          .join('\n');

        const auditPrompt = `Evalúa esta captación inmobiliaria como asistente de auditoría para el Broker de ${brand.brandName} en Venezuela.

DATOS DEL INMUEBLE:
${propertyFacts}

CONTROL DE CAPTACIÓN (PRIVADO):
Exclusividad: ${prop.captacionControl?.exclusividad ?? 'No definida'}
Comisión pactada: ${prop.captacionControl?.porcentajeComision ?? 'N/A'}
Propietario registrado: ${prop.captacionControl?.propietarioNombre || 'Sin nombre'} (${prop.captacionControl?.propietarioTelefono ? 'Con teléfono' : 'Sin teléfono'})
Canales de difusión:
${channelsSummary || 'Sin canales configurados'}

Instrucciones:
- Si falta enlace de Facebook Marketplace o los documentos siguen en trámite/revisión, recomienda "observaciones" o señala el faltante con precisión.
- Si está completo, bien descrito y con canales activos, recomienda "aprobada".
- Redacta observaciones prácticas en español venezolano ejecutivo listas para enviar al asesor.`;

        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: auditPrompt,
              config: {
                systemInstruction:
                  'Eres Solvens IA, auditor inmobiliario y director comercial experto en cumplimiento documental y difusión digital en Venezuela.',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    veredicto: {
                      type: Type.STRING,
                      description:
                        'Debe ser exactamente "aprobada" o "observaciones".',
                    },
                    puntajeCalidad: {
                      type: Type.INTEGER,
                      description:
                        'Puntaje de 0 a 100 según completitud legal, comercial y de canales.',
                    },
                    hallazgos: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description:
                        'Lista de 3 a 5 hallazgos concretos detectados en la captación.',
                    },
                    observacionesSugeridas: {
                      type: Type.STRING,
                      description:
                        'Texto corto y claro (máx. 280 caracteres) para copiar en el dictamen del Broker.',
                    },
                  },
                },
              },
            }),
            AI_TIMEOUT_MS
          );

          const parsed = JSON.parse((response.text ?? '{}').trim()) as {
            veredicto?: string;
            puntajeCalidad?: number;
            hallazgos?: string[];
            observacionesSugeridas?: string;
          };

          const safeVeredicto =
            parsed.veredicto === 'aprobada' ? 'aprobada' : 'observaciones';
          const safeScore =
            typeof parsed.puntajeCalidad === 'number'
              ? Math.min(100, Math.max(0, Math.round(parsed.puntajeCalidad)))
              : 75;

          res.json({
            mode,
            auditResult: {
              veredicto: safeVeredicto,
              puntajeCalidad: safeScore,
              hallazgos: Array.isArray(parsed.hallazgos)
                ? parsed.hallazgos.slice(0, 6)
                : [],
              observacionesSugeridas:
                typeof parsed.observacionesSugeridas === 'string'
                  ? parsed.observacionesSugeridas.slice(0, 500)
                  : '',
            },
          });
          return;
        } catch (err: unknown) {
          console.error('Solvens IA preaudit error:', err);
          res.status(502).json({
            error:
              err instanceof Error
                ? `Solvens IA no pudo completar la pre-auditoría: ${err.message}`
                : 'Error en Solvens IA.',
          });
          return;
        }
      }

      if (mode === 'whatsapp_reply') {
        if (!userPrompt) {
          res.status(400).json({
            error:
              'Pega la pregunta o mensaje del cliente para redactar la respuesta.',
          });
          return;
        }

        const replyPrompt = `Un cliente interesado envió el siguiente mensaje sobre este inmueble de ${brand.brandName}:
"${userPrompt}"

DATOS REALES VERIFICADOS DEL INMUEBLE (NO INVENTES CARACTERÍSTICAS QUE NO ESTÉN AQUÍ):
${propertyFacts}

Responde en dos bloques claros:
1) MENSAJE LISTO PARA WHATSAPP: Respuesta cordial, clara, segura y persuasiva en español venezolano (máximo 110 palabras) contestando la duda con datos exactos, mencionando los servicios activos y proponiendo concretar visita. Si un servicio no está activo, sé honesto y ofrece una alternativa o aclaratoria profesional. Nunca menciones teléfono ni datos del propietario.
2) CONSEJO TÁCTICO PARA EL ASESOR: 2 líneas breves sobre cómo manejar la negociación o qué documento tener a mano para cerrar la cita.`;

        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: replyPrompt,
              config: {
                systemInstruction:
                  'Eres Solvens IA, copiloto comercial de cierre inmobiliario en Venezuela. Jamás inventas servicios o datos legales que no aparezcan en la ficha.',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            }),
            AI_TIMEOUT_MS
          );
          res.json({
            mode,
            reply: response.text?.trim() || '',
          });
          return;
        } catch (err: unknown) {
          console.error('Solvens IA whatsapp_reply error:', err);
          res.status(502).json({
            error:
              err instanceof Error
                ? `No se pudo generar la respuesta: ${err.message}`
                : 'Error conectando con Solvens IA.',
          });
          return;
        }
      }

      // mode === 'captacion_pitch'
      const sameCityRefs = getAllProperties(user.tenantId)
        .filter((p) => p.id !== prop.id && p.ciudad === prop.ciudad)
        .slice(0, 5)
        .map(
          (p) =>
            `- ${p.codigo}: ${p.operacion} ${p.tipoInmueble} en ${p.urbanizacion}, $${p.precioUsd.toLocaleString('en-US')} USD, ${p.metrosCuadrados} m²`
        )
        .join('\n');

      const pitchPrompt = `Analiza esta captación y crea un Kit Comercial + Argumentario para el asesor de ${brand.brandName}:

INMUEBLE A EVALUAR:
${propertyFacts}

REFERENCIAS INTERNAS EN ${prop.ciudad.toUpperCase()}:
${sameCityRefs || 'Sin otras referencias en la ciudad todavía'}

NOTAS ADICIONALES DEL ASESOR:
${userPrompt || 'Ninguna nota adicional. Enfocarse en captación y difusión en Venezuela.'}

Entrega exactamente estas 3 secciones bien formateadas:
1. ANÁLISIS DE CAPTACIÓN Y OBJECIONES: Fortalezas reales (servicios/legal), posibles frenos de compra y cómo argumentar el precio o defender la exclusividad ante el propietario.
2. COPY CORTO PARA FACEBOOK MARKETPLACE: Título ganador + cuerpo directo con viñetas (sin teléfono del propietario).
3. GUION BREVE PARA REEL / ESTADO DE WHATSAPP (20 SEGUNDOS): Gancho inicial, 3 puntos clave y llamado a la acción.`;

      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: pitchPrompt,
            config: {
              systemInstruction:
                'Eres Solvens IA, estratega inmobiliario experto en captación, defensa de exclusividad y marketing inmobiliario en Venezuela.',
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
          AI_TIMEOUT_MS
        );
        res.json({
          mode,
          reply: response.text?.trim() || '',
        });
        return;
      } catch (err: unknown) {
        console.error('Solvens IA captacion_pitch error:', err);
        res.status(502).json({
          error:
            err instanceof Error
              ? `No se pudo generar el análisis: ${err.message}`
              : 'Error conectando con Solvens IA.',
        });
        return;
      }
    }

    // mode === 'broker_briefing' (portfolio-wide natural language consultation scoped to tenant)
    const allProps = getAllProperties(user.tenantId);
    const portfolioSummary = allProps
      .slice(0, 40)
      .map((p) => {
        const fb = p.captacionControl?.canales.find(
          (c) => c.canal === 'facebook_marketplace'
        );
        const consultas =
          p.captacionControl?.canales.reduce(
            (s, c) => s + (c.consultasRecibidas || 0),
            0
          ) ?? 0;
        return `- ${p.codigo} | ${p.operacion} $${p.precioUsd.toLocaleString('en-US')} | ${p.ciudad} (${p.urbanizacion}) | Asesor: ${p.asesorNombre} | Estado: ${p.estadoPublicacion ?? 'publicada'} | Docs Verificados: ${p.documentosVerificados ? 'Sí' : 'No'} | Auditoría: ${p.auditoriaBroker?.estadoAuditoria ?? 'sin_auditar'} | FB Marketplace: ${fb?.publicado ? 'Sí' : 'NO'} | Consultas totales: ${consultas}`;
      })
      .join('\n');

    const question =
      userPrompt ||
      'Dame un resumen ejecutivo del estado actual de la cartera, captaciones pendientes de auditoría, huecos en Facebook Marketplace y prioridades de esta semana.';

    const briefingPrompt = `Eres el Copiloto Gerencial del Broker de ${brand.brandName} (Esquema: Marca Blanca Llave en Mano).
Responde la siguiente consulta basándote EXCLUSIVAMENTE en los datos reales del inventario actual:

CONSULTA DEL BROKER:
"${question}"

INVENTARIO ACTUAL (${allProps.length} captaciones):
${portfolioSummary}

Instrucciones:
- Sé directo, gerencial y accionable (viñetas claras con códigos de propiedad y nombres de asesores).
- Detecta qué propiedades no están en Facebook Marketplace, cuáles tienen auditoría pendiente u observaciones, y cuáles generan más consultas.`;

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: briefingPrompt,
          config: {
            systemInstruction:
              'Eres Solvens IA, director de operaciones e inteligencia comercial para Brokers inmobiliarios en Venezuela.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        AI_TIMEOUT_MS
      );
      res.json({
        mode,
        reply: response.text?.trim() || '',
      });
    } catch (err: unknown) {
      console.error('Solvens IA broker_briefing error:', err);
      res.status(502).json({
        error:
          err instanceof Error
            ? `No se pudo generar el reporte: ${err.message}`
            : 'Error conectando con Solvens IA.',
      });
    }
  })
);
