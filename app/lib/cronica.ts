// app/lib/cronica.ts
// Genera una crónica con humor negro argentino sobre la tabla del prode,
// usando Groq. Compara la posición actual vs la anterior de cada participante.

import { FilaRanking } from './ranking'

export interface DatoCronica {
  apodo: string
  posicion: number
  posicion_anterior: number | null
  puntos_total: number
  partidos_acertados: number
}

/**
 * Genera la crónica humorística. Si Groq falla, devuelve null
 * (el endpoint decide qué hacer en ese caso).
 */
export async function generarCronica(datos: DatoCronica[]): Promise<string | null> {
  const apiKey = process.env.GROQ_API_KEY
  const modelo = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'

  if (!apiKey) {
    console.error('[cronica] Falta GROQ_API_KEY')
    return null
  }

  // Armar la descripción de la tabla para el prompt
  const lineasTabla = datos
    .map((d) => {
      let movimiento = ''
      if (d.posicion_anterior === null) {
        movimiento = '(debut en la tabla)'
      } else if (d.posicion < d.posicion_anterior) {
        movimiento = `(subió ${d.posicion_anterior - d.posicion} puesto/s)`
      } else if (d.posicion > d.posicion_anterior) {
        movimiento = `(bajó ${d.posicion - d.posicion_anterior} puesto/s)`
      } else {
        movimiento = '(se mantuvo)'
      }
      return `${d.posicion}° ${d.apodo} — ${d.puntos_total} pts, ${d.partidos_acertados} aciertos ${movimiento}`
    })
    .join('\n')

  const systemPrompt =
    'Sos un relator deportivo argentino con humor negro y mucha cargada de cancha. ' +
    'Escribís crónicas cortas y graciosas sobre una tabla de posiciones de un prode entre amigos. ' +
    'Usás jerga futbolera argentina, ironía y cargadas pesadas pero siempre en tono de joda entre amigos. ' +
    'Cargás parejo: al líder por agrandado, a los del medio por tibios, y a los últimos por desastre. ' +
    'NO insultás de verdad ni te metés con temas personales, familia, físico, ni nada sensible: solo cargada futbolera. ' +
    'Mencionás a los participantes por su apodo. Escribís en español rioplatense.'

  const userPrompt =
    `Esta es la tabla actual del prode (con el movimiento desde la última vez):\n\n` +
    `${lineasTabla}\n\n` +
    `Escribí una crónica de 4 a 6 oraciones, bien cargada y graciosa, ` +
    `comentando cómo quedó la tabla: destacá al puntero, cargá a los que bajaron ` +
    `y a los que están últimos. Que sea fluida, como un relato, no una lista. ` +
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
        temperature: 0.9, // creatividad alta para que sea gracioso
        max_tokens: 500,
      }),
    })

    if (!resp.ok) {
      const errorBody = await resp.text()
      console.error(`[cronica] Groq respondió ${resp.status}: ${errorBody}`)
      return null
    }

    const data = await resp.json()
    const texto = data?.choices?.[0]?.message?.content?.trim()

    if (!texto) {
      console.error('[cronica] Groq devolvió respuesta vacía')
      return null
    }

    return texto
  } catch (err) {
    console.error('[cronica] Excepción al llamar a Groq:', err)
    return null
  }
}