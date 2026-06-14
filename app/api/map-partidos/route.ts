import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

// Cliente admin (service role) - solo del lado del servidor
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const FOOTBALL_DATA_API = 'https://api.football-data.org/v4/competitions/2000/matches'

export async function GET() {
  try {
    // 1. Traer todos los partidos de fase de grupos desde Football-Data.org
    const respApi = await fetch(FOOTBALL_DATA_API, {
      headers: { 'X-Auth-Token': process.env.FOOTBALL_DATA_API_KEY! },
    })

    if (!respApi.ok) {
      return NextResponse.json(
        { error: `Football-Data respondió ${respApi.status}` },
        { status: 502 }
      )
    }

    const dataApi = await respApi.json()
    const matchesApi = dataApi.matches || []

    // 2. Traer todos los equipos de tu base (id + codigo)
    const { data: equipos, error: errEquipos } = await supabaseAdmin
      .from('equipos')
      .select('id, codigo')

    if (errEquipos || !equipos) {
      return NextResponse.json({ error: 'No se pudieron leer equipos' }, { status: 500 })
    }

    // Mapa: codigo (tla) -> id de tu base
    const codigoToId = new Map<string, number>()
    equipos.forEach((e) => codigoToId.set(e.codigo, e.id))

    // 3. Traer todos los partidos de tu base
    const { data: partidos, error: errPartidos } = await supabaseAdmin
      .from('partidos')
      .select('id, equipo_local_id, equipo_visitante_id, fase')

    if (errPartidos || !partidos) {
      return NextResponse.json({ error: 'No se pudieron leer partidos' }, { status: 500 })
    }

    // Mapa: "localId-visitanteId" -> id de partido en tu base
    const parToPartidoId = new Map<string, number>()
    partidos.forEach((p) => {
      parToPartidoId.set(`${p.equipo_local_id}-${p.equipo_visitante_id}`, p.id)
    })

    // 4. Recorrer los partidos de la API y mapear
    const resultado = {
      mapeados: 0,
      sin_match: [] as string[],
      detalle: [] as { partido_id: number; fd_id: number; equipos: string }[],
    }

    for (const m of matchesApi) {
      // Solo fase de grupos (los de eliminatorias tienen equipos null)
      if (m.stage !== 'GROUP_STAGE') continue
      if (!m.homeTeam?.tla || !m.awayTeam?.tla) continue

      const localId = codigoToId.get(m.homeTeam.tla)
      const visitanteId = codigoToId.get(m.awayTeam.tla)

      if (!localId || !visitanteId) {
        resultado.sin_match.push(`${m.homeTeam.tla} vs ${m.awayTeam.tla} (equipo no encontrado)`)
        continue
      }

      const partidoId = parToPartidoId.get(`${localId}-${visitanteId}`)

      if (!partidoId) {
        resultado.sin_match.push(`${m.homeTeam.tla} vs ${m.awayTeam.tla} (partido no encontrado)`)
        continue
      }

      // Guardar el football_data_id en ese partido
      const { error: errUpdate } = await supabaseAdmin
        .from('partidos')
        .update({ football_data_id: m.id })
        .eq('id', partidoId)

      if (errUpdate) {
        resultado.sin_match.push(`${m.homeTeam.tla} vs ${m.awayTeam.tla} (error al guardar)`)
        continue
      }

      resultado.mapeados++
      resultado.detalle.push({
        partido_id: partidoId,
        fd_id: m.id,
        equipos: `${m.homeTeam.tla} vs ${m.awayTeam.tla}`,
      })
    }

    return NextResponse.json({
      ok: true,
      total_api: matchesApi.length,
      mapeados: resultado.mapeados,
      sin_match: resultado.sin_match,
      detalle: resultado.detalle,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error desconocido' }, { status: 500 })
  }
}