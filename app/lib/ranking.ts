// app/lib/ranking.ts
// Calcula el ranking de participantes del lado servidor.
// Replica la misma lógica que app/ranking/page.tsx para mantener consistencia.

import { SupabaseClient } from '@supabase/supabase-js'

export interface FilaRanking {
  usuario_id: string
  apodo: string
  nombre: string
  puntos_partidos: number
  puntos_grupos: number
  puntos_total: number
  partidos_acertados: number
  partidos_calificados: number
  posicion: number // 1 = primero, 2 = segundo, etc.
}

/**
 * Calcula el ranking completo de participantes, ordenado.
 * Mismo criterio que la web: puntos_total desc, luego aciertos, luego apodo.
 */
export async function calcularRanking(
  supabaseAdmin: SupabaseClient
): Promise<FilaRanking[]> {
  // 1. Todos los usuarios
  const { data: usuarios } = await supabaseAdmin
    .from('usuarios')
    .select('id, nombre, apodo')

  // 2. Todos los puntajes de partidos
  const { data: puntajesPartidos } = await supabaseAdmin
    .from('puntajes_partidos')
    .select('usuario_id, puntos_total, puntos_resultado')

  // 3. Todos los puntajes de grupos
  const { data: puntajesGrupos } = await supabaseAdmin
    .from('puntajes_grupos')
    .select('usuario_id, puntos_total')

  if (!usuarios) return []

  // 4. Agregar puntos por usuario
  const filas = usuarios.map((u) => {
    const ptsPartidos = (puntajesPartidos || [])
      .filter((p) => p.usuario_id === u.id)
      .reduce((acc, p) => acc + (p.puntos_total || 0), 0)

    const ptsGrupos = (puntajesGrupos || [])
      .filter((p) => p.usuario_id === u.id)
      .reduce((acc, p) => acc + (p.puntos_total || 0), 0)

    const partidosUsuario = (puntajesPartidos || []).filter(
      (p) => p.usuario_id === u.id
    )
    const partidosAcertados = partidosUsuario.filter(
      (p) => p.puntos_resultado > 0
    ).length

    return {
      usuario_id: u.id,
      apodo: u.apodo || u.nombre || 'Sin apodo',
      nombre: u.nombre || '',
      puntos_partidos: ptsPartidos,
      puntos_grupos: ptsGrupos,
      puntos_total: ptsPartidos + ptsGrupos,
      partidos_acertados: partidosAcertados,
      partidos_calificados: partidosUsuario.length,
      posicion: 0, // se asigna después de ordenar
    }
  })

  // 5. Ordenar (mismo criterio que la web)
  filas.sort((a, b) => {
    if (b.puntos_total !== a.puntos_total) return b.puntos_total - a.puntos_total
    if (b.partidos_acertados !== a.partidos_acertados)
      return b.partidos_acertados - a.partidos_acertados
    return a.apodo.localeCompare(b.apodo)
  })

  // 6. Asignar posición (1, 2, 3...)
  filas.forEach((fila, idx) => {
    fila.posicion = idx + 1
  })

  return filas
}