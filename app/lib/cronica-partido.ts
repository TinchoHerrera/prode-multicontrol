// app/lib/cronica-partido.ts
// Genera una crónica PREVIA a un partido, con humor negro argentino, usando Groq.
// Solo habla de lo que pronosticó cada participante. NUNCA compara con el resultado.

export interface PronosticoParticipante {
  apodo: string
  apodos_alternativos: string[]
  goles_local: number
  goles_visitante: number
}

export interface DatoCronicaPartido {
  equipo_local: string
  equipo_visitante: string
  bandera_local: string
  bandera_visitante: string
  pronosticos: PronosticoParticipante[]
}

function sentidoPronostico(
  golesLocal: number,
  golesVisitante: number,
  equipoLocal: string,
  equipoVisitante: string
): string {
  if (golesLocal > golesVisitante) return `gana ${equipoLocal}`
  if (golesLocal < golesVisitante) return `gana ${equipoVisitante}`
  return 'empate'
}

export async function generarCronicaPartido(
  datos: DatoCronicaPartido
): Promise<string | null> {
  const apiKey = process.env.GROQ_API_KEY
  const modelo = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'

  if (!apiKey) {
    console.error('[cronica-partido] Falta GROQ_API_KEY')
    return null
  }

  if (datos.pronosticos.length === 0) {
    console.error('[cronica-partido] No hay pronósticos para este partido')
    return null
  }

  const lineasPronosticos = datos.pronosticos
    .map((p) => {
      const sentido = sentidoPronostico(
        p.goles_local,
        p.goles_visitante,
        datos.equipo_local,
        datos.equipo_visitante
      )
      const apodosStr = p.apodos_alternativos.length > 0
        ? p.apodos_alternativos.join(' / ')
        : p.apodo
      return `- ${apodosStr}: ${p.goles_local}-${p.goles_visitante} (${sentido})`
    })
    .join('\n')

  const systemPrompt =
    'Sos un hincha argento de fútbol que narra con humor pesado, cargada de cancha y jerga rioplatense pura. ' +
    'Escribís crónicas previas a partidos de un prode entre amigos, cargando a cada uno por lo que pronosticó. ' +
    'EL PARTIDO NO SE JUGÓ TODAVÍA. No hables como si ya terminó. ' +
    'APODOS: usá ÚNICAMENTE los apodos de la lista. Si hay varios separados por " / ", elegí uno y variá. PROHIBIDO inventar apodos o descripciones. ' +
    'PRONÓSTICOS: mencioná el marcador exacto de cada uno. No los cambies ni los mezcles. ' +
    'ESTILO: hablás como en la cancha — "la puta madre", "qué boludo", "se cagó", "no da una", "lo mató", "es un cagón", "se mandó una macana", "qué crack", etc. ' +
    'Cargás parejo: al que puso goleada por ilusionado, al del 1-0 amarrete, al del empate cagón, al que fue contra la corriente. ' +
    'El texto tiene que sonar como un relato de radio argenta, no como un artículo de diario. ' +
    'NO te metés con familia, físico ni temas sensibles — solo cargada futbolera de amigos.'

  const userPrompt =
    `Está por jugarse este partido del Mundial: ${datos.equipo_local} vs ${datos.equipo_visitante}.\n\n` +
    `PRONÓSTICOS (usá EXACTAMENTE estos apodos y estos marcadores, no los cambies ni inventes otros):\n\n` +
    `${lineasPronosticos}\n\n` +
    `Escribí una crónica previa graciosa de 5 a 8 oraciones. ` +
    `Usá SOLO los apodos de la lista, sin inventar ninguno. ` +
    `Respetá el marcador exacto de cada uno. ` +
    `Cargá al optimista de la goleada, al amarrete, al del empate cagón, etc. ` +
    `Que sea fluida como un relato de radio argenta, no una lista. ` +
    `Arrancá con un título corto en mayúsculas entre signos de exclamación.`

  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.9,
        max_tokens: 900,
      }),
    })

    if (!resp.ok) {
      const errorBody = await resp.text()
      console.error(`[cronica-partido] Groq respondió ${resp.status}: ${errorBody}`)
      return null
    }

    const data = await resp.json()
    const texto = data?.choices?.[0]?.message?.content?.trim()

    if (!texto) {
      console.error('[cronica-partido] Groq devolvió respuesta vacía')
      return null
    }

    return texto
  } catch (err) {
    console.error('[cronica-partido] Excepción al llamar a Groq:', err)
    return null
  }
}