'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import { obtenerFrasePorIdPublico } from '../lib/frases'
import Bandera from '../components/Bandera'

interface Equipo {
  id: number
  nombre: string
  codigo: string
  bandera_emoji: string | null
}

interface Partido {
  id: number
  numero: number
  grupo_letra: string
  equipo_local: Equipo | null
  equipo_visitante: Equipo | null
  goles_local: number | null
  goles_visitante: number | null
  prediccion_lev: 'local' | 'empate' | 'visitante' | null
}

interface FilaTabla {
  equipo_id: number
  posicion: number
  partidos_ganados: number
  partidos_empatados: number
  partidos_perdidos: number
  goles_favor: number
  goles_contra: number
  diferencia_goles: number
  puntos: number
}

interface DatosUsuario {
  nombre: string
  email: string
}

interface DatosRegistro {
  id_publico: string
  fecha_registro: string
  total_partidos_predichos: number
  total_tablas_predichas: number
}

const LETRAS_GRUPOS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L']

// Componente interno que usa useSearchParams (debe ir dentro de Suspense)
function BoletaContenido() {
  const router = useRouter()
  const searchParams = useSearchParams()
  // ?u=ID -> boleta de otro participante (solo admin). Sin parámetro -> la propia.
  const usuarioParam = searchParams.get('u')

  const [cargando, setCargando] = useState(true)
  const [usuario, setUsuario] = useState<DatosUsuario | null>(null)
  const [registro, setRegistro] = useState<DatosRegistro | null>(null)
  const [partidos, setPartidos] = useState<Partido[]>([])
  const [tablas, setTablas] = useState<{ [letra: string]: FilaTabla[] }>({})
  const [equiposPorGrupo, setEquiposPorGrupo] = useState<{ [letra: string]: Equipo[] }>({})
  const [fraseCabala, setFraseCabala] = useState('')
  const [esBoletaAjena, setEsBoletaAjena] = useState(false)

  useEffect(() => {
    const cargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      // Determinar de quién es la boleta a mostrar
      let usuarioObjetivo = session.user.id
      let ajena = false

      if (usuarioParam && usuarioParam !== session.user.id) {
        // Quieren ver la boleta de otro -> verificar que el actual sea admin
        const { data: yo } = await supabase
          .from('usuarios')
          .select('es_admin')
          .eq('id', session.user.id)
          .single()

        if (!yo?.es_admin) {
          // No es admin: lo mandamos a su propia boleta
          router.push('/boleta')
          return
        }
        usuarioObjetivo = usuarioParam
        ajena = true
      }
      setEsBoletaAjena(ajena)

      // Verificar registro del usuario objetivo
      const { data: registroData } = await supabase
        .from('registros_pronosticos')
        .select('id_publico, fecha_registro, total_partidos_predichos, total_tablas_predichas')
        .eq('usuario_id', usuarioObjetivo)
        .eq('fase', 1)
        .maybeSingle()

      if (!registroData) {
        // Si el objetivo no tiene registro:
        if (ajena) {
          // Admin viendo a alguien sin registro -> volver a participantes
          router.push('/admin/participantes')
        } else {
          // Soy yo y no registré -> volver a mis-pronosticos
          router.push('/mis-pronosticos')
        }
        return
      }
      setRegistro(registroData)
      setFraseCabala(obtenerFrasePorIdPublico(registroData.id_publico))

      // Datos del usuario objetivo
      const { data: usuarioData } = await supabase
        .from('usuarios')
        .select('nombre, email')
        .eq('id', usuarioObjetivo)
        .single()

      if (usuarioData) {
        setUsuario(usuarioData)
      }

      // Cargar grupos
      const { data: gruposData } = await supabase.from('grupos').select('id, letra')
      const idsGrupo: { [letra: string]: number } = {}
      if (gruposData) {
        gruposData.forEach((g: any) => {
          idsGrupo[g.letra] = g.id
        })
      }

      // Cargar equipos
      const { data: equiposData } = await supabase
        .from('equipos')
        .select(`id, nombre, codigo, bandera_emoji, grupo:grupo_id (letra)`)
        .order('id')

      const equiposGrupo: { [letra: string]: Equipo[] } = {}
      if (equiposData) {
        equiposData.forEach((e: any) => {
          const letra = e.grupo?.letra
          if (letra) {
            if (!equiposGrupo[letra]) equiposGrupo[letra] = []
            equiposGrupo[letra].push({ id: e.id, nombre: e.nombre, codigo: e.codigo, bandera_emoji: e.bandera_emoji })
          }
        })
        setEquiposPorGrupo(equiposGrupo)
      }

      // Cargar partidos con predicciones del usuario objetivo
      const { data: partidosData } = await supabase
        .from('partidos')
        .select(`
          id,
          numero,
          grupo:grupo_id (letra),
          equipo_local:equipo_local_id (id, nombre, codigo, bandera_emoji),
          equipo_visitante:equipo_visitante_id (id, nombre, codigo, bandera_emoji)
        `)
        .order('numero')

      const { data: prediccionesData } = await supabase
        .from('predicciones_partidos')
        .select('partido_id, goles_local, goles_visitante, prediccion_lev')
        .eq('usuario_id', usuarioObjetivo)

      const mapaPredicciones: { [pid: number]: { gl: number | null; gv: number | null; lev: 'local' | 'empate' | 'visitante' | null } } = {}
      if (prediccionesData) {
        prediccionesData.forEach((p: any) => {
          mapaPredicciones[p.partido_id] = {
            gl: p.goles_local,
            gv: p.goles_visitante,
            lev: p.prediccion_lev || null,
          }
        })
      }

      if (partidosData) {
        const partidosCompletos: Partido[] = partidosData.map((p: any) => ({
          id: p.id,
          numero: p.numero,
          grupo_letra: p.grupo?.letra || '',
          equipo_local: p.equipo_local,
          equipo_visitante: p.equipo_visitante,
          goles_local: mapaPredicciones[p.id]?.gl ?? null,
          goles_visitante: mapaPredicciones[p.id]?.gv ?? null,
          prediccion_lev: mapaPredicciones[p.id]?.lev ?? null,
        }))
        setPartidos(partidosCompletos)
      }

      // Cargar tablas predichas del usuario objetivo
      const { data: tablasData } = await supabase
        .from('predicciones_grupos')
        .select('grupo_id, equipo_id, posicion, partidos_ganados, partidos_empatados, partidos_perdidos, goles_favor, goles_contra, diferencia_goles, puntos')
        .eq('usuario_id', usuarioObjetivo)

      const tablasObj: { [letra: string]: FilaTabla[] } = {}
      if (tablasData) {
        const porGrupoId: { [gid: number]: any[] } = {}
        tablasData.forEach((t: any) => {
          if (!porGrupoId[t.grupo_id]) porGrupoId[t.grupo_id] = []
          porGrupoId[t.grupo_id].push(t)
        })

        Object.entries(idsGrupo).forEach(([letra, gid]) => {
          if (porGrupoId[gid]) {
            const ordenados = porGrupoId[gid].sort((a, b) => a.posicion - b.posicion)
            tablasObj[letra] = ordenados.map((t) => ({
              equipo_id: t.equipo_id,
              posicion: t.posicion,
              partidos_ganados: t.partidos_ganados ?? 0,
              partidos_empatados: t.partidos_empatados ?? 0,
              partidos_perdidos: t.partidos_perdidos ?? 0,
              goles_favor: t.goles_favor ?? 0,
              goles_contra: t.goles_contra ?? 0,
              diferencia_goles: t.diferencia_goles ?? 0,
              puntos: t.puntos ?? 0,
            }))
          }
        })
      }
      setTablas(tablasObj)

      setCargando(false)
    }

    cargar()
  }, [router, usuarioParam])

  const formatearFechaRegistro = (fechaISO: string) => {
    const fecha = new Date(fechaISO)
    const dd = String(fecha.getDate()).padStart(2, '0')
    const mm = String(fecha.getMonth() + 1).padStart(2, '0')
    const yyyy = fecha.getFullYear()
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${dd}/${mm}/${yyyy} · ${hh}:${min} hs`
  }

  const partidosDelGrupo = (letra: string) => {
    return partidos.filter((p) => p.grupo_letra === letra)
  }

  const nombreEquipo = (equipoId: number, letra: string) => {
    const equipos = equiposPorGrupo[letra] || []
    const eq = equipos.find((e) => e.id === equipoId)
    return eq ? eq.nombre : '?'
  }

  const codigoEquipo = (equipoId: number, letra: string) => {
    const equipos = equiposPorGrupo[letra] || []
    const eq = equipos.find((e) => e.id === equipoId)
    return eq ? eq.codigo : '?'
  }
  const banderaEquipo = (equipoId: number, letra: string) => {
    const equipos = equiposPorGrupo[letra] || []
    const eq = equipos.find((e) => e.id === equipoId)
    return eq ? eq.bandera_emoji : null
  }

  // Devuelve el iconito del L/E/V tildado (independiente de los goles)
  const iconoLEV = (lev: 'local' | 'empate' | 'visitante' | null): string => {
    if (lev === 'local') return '🏠'
    if (lev === 'empate') return '🤝'
    if (lev === 'visitante') return '✈'
    return ''
  }

  const imprimir = () => {
    window.print()
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Generando boleta...</p>
      </main>
    )
  }

  // Función para renderizar un cuadrito de grupo (partidos + tabla)
  const renderGrupo = (letra: string) => {
    const partidosG = partidosDelGrupo(letra)
    const tablaG = tablas[letra] || []

    return (
      <div className="boleta-grupo border border-yellow-600 rounded p-2 bg-white">
        <h3 className="text-sm font-bold text-yellow-700 mb-1 text-center border-b border-yellow-500 pb-1">
          GRUPO {letra}
        </h3>

        {/* Partidos */}
        <div className="mb-2">
          <p className="text-[8px] text-gray-500 font-bold uppercase mb-1">Partidos</p>
          <div className="space-y-0.5">
            {partidosG.map((p) => {
  const tieneResultado = p.goles_local !== null && p.goles_visitante !== null
  const icono = iconoLEV(p.prediccion_lev)
  return (
    <div key={p.id} className="flex justify-between items-center text-[9px] gap-1">
      <div className="flex items-center justify-end gap-1 flex-1 min-w-0">
        <span className="truncate text-black">{p.equipo_local?.codigo}</span>
        <Bandera
          codigoIso={p.equipo_local?.bandera_emoji}
          nombre={p.equipo_local?.nombre || ''}
          tamano="xs"
        />
      </div>
      <span className="font-bold text-black w-12 text-center shrink-0">
        {tieneResultado ? `${p.goles_local}-${p.goles_visitante}` : '-'}
        {icono && <span className="ml-0.5">{icono}</span>}
      </span>
      <div className="flex items-center justify-start gap-1 flex-1 min-w-0">
        <Bandera
          codigoIso={p.equipo_visitante?.bandera_emoji}
          nombre={p.equipo_visitante?.nombre || ''}
          tamano="xs"
        />
        <span className="truncate text-black">{p.equipo_visitante?.codigo}</span>
      </div>
    </div>
  )
})}
          </div>
        </div>

        {/* Tabla */}
        <div>
          <p className="text-[8px] text-gray-500 font-bold uppercase mb-1">Tabla predicha</p>
          <table className="w-full text-[8px]">
            <thead>
              <tr className="border-b border-gray-300 text-gray-600">
                <th className="text-left py-0.5">#</th>
                <th className="text-left py-0.5">EQ</th>
                <th className="text-center py-0.5">G</th>
                <th className="text-center py-0.5">E</th>
                <th className="text-center py-0.5">P</th>
                <th className="text-center py-0.5">GF</th>
                <th className="text-center py-0.5">GC</th>
                <th className="text-center py-0.5">DIF</th>
                <th className="text-center py-0.5 font-bold">PT</th>
              </tr>
            </thead>
            <tbody>
              {tablaG.map((eq, idx) => (
                <tr key={eq.equipo_id} className="border-b border-gray-100">
                  <td className="py-0.5 text-yellow-700 font-bold">{idx + 1}°</td>
                  <td className="py-0.5 text-black">
  <div className="flex items-center gap-1">
    <Bandera
      codigoIso={banderaEquipo(eq.equipo_id, letra)}
      nombre={nombreEquipo(eq.equipo_id, letra)}
      tamano="xs"
    />
    <span className="truncate">{codigoEquipo(eq.equipo_id, letra)}</span>
  </div>
</td>
                  <td className="text-center py-0.5 text-black">{eq.partidos_ganados}</td>
                  <td className="text-center py-0.5 text-black">{eq.partidos_empatados}</td>
                  <td className="text-center py-0.5 text-black">{eq.partidos_perdidos}</td>
                  <td className="text-center py-0.5 text-black">{eq.goles_favor}</td>
                  <td className="text-center py-0.5 text-black">{eq.goles_contra}</td>
                  <td className="text-center py-0.5 text-black">{eq.diferencia_goles > 0 ? `+${eq.diferencia_goles}` : eq.diferencia_goles}</td>
                  <td className="text-center py-0.5 font-bold text-yellow-700">{eq.puntos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Estilos específicos para impresión */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 8mm;
          }
          body {
            background: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
          .boleta-hoja {
            page-break-after: always;
            background: white !important;
            color: black !important;
          }
          .boleta-hoja:last-child {
            page-break-after: auto;
          }
        }
        .boleta-hoja {
          width: 297mm;
          min-height: 200mm;
          padding: 8mm;
          margin: 0 auto;
        }
        @media screen {
          .boleta-hoja {
            background: white;
            color: black;
            margin: 20px auto;
            box-shadow: 0 0 20px rgba(0,0,0,0.5);
          }
        }
      `}</style>

      <main className="min-h-screen bg-zinc-900 text-white">
        {/* Barra superior (NO se imprime) */}
        <div className="no-print bg-zinc-800 border-b border-yellow-500/20 sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 py-3 flex justify-between items-center">
            <div>
              <p className="text-xs tracking-[0.2em] text-yellow-500">★ BOLETA OFICIAL ★</p>
              <h1 className="text-lg font-medium tracking-wider">
                {registro?.id_publico}
                {esBoletaAjena && usuario && (
                  <span className="ml-2 text-sm text-zinc-400">· {usuario.nombre}</span>
                )}
              </h1>
            </div>
            <div className="flex gap-3">
              <Link
                href={esBoletaAjena ? '/admin/participantes' : '/mis-pronosticos'}
                className="text-sm text-zinc-400 hover:text-yellow-500 transition px-3 py-2"
              >
                {esBoletaAjena ? '← Participantes' : '← Mis Pronósticos'}
              </Link>
              <button
                onClick={imprimir}
                className="bg-yellow-500 text-zinc-900 font-bold px-5 py-2 rounded hover:bg-yellow-400 transition text-sm"
              >
                🖨️ Imprimir boleta
              </button>
            </div>
          </div>
        </div>

        {/* HOJA 1 — Grupos A a F */}
        <div className="boleta-hoja">
          {/* Header */}
          <div className="border-b-2 border-yellow-600 pb-2 mb-3 flex justify-between items-center">
            <div>
              <p className="text-[10px] tracking-[0.3em] text-yellow-700 font-bold">
                ★ PRODE WORLD CUP MULTICONTROL 2026 ★
              </p>
              <h2 className="text-lg font-bold text-black">BOLETA OFICIAL DE PRONÓSTICOS</h2>
            </div>
            <div className="text-right text-[10px] text-gray-700">
              <p>
                Participante: <span className="font-bold text-black">{usuario?.nombre || '?'}</span>
              </p>
              <p>
                ID Registro: <span className="font-bold text-yellow-700">{registro?.id_publico}</span>
              </p>
              <p>
                Fecha: <span className="font-bold text-black">{registro ? formatearFechaRegistro(registro.fecha_registro) : '?'}</span>
              </p>
            </div>
          </div>

          {/* Grilla 3x2 de grupos A-F */}
          <div className="grid grid-cols-3 gap-2">
            {['A', 'B', 'C', 'D', 'E', 'F'].map((letra) => (
              <div key={letra}>{renderGrupo(letra)}</div>
            ))}
          </div>

          {/* Footer */}
          <div className="mt-3 pt-2 border-t-2 border-yellow-600 flex justify-between items-center text-[9px] text-gray-600">
            <p>
              ✍️ <span className="italic">&quot;{fraseCabala}&quot;</span>
            </p>
            <p className="text-right">
              Hoja 1/2 · Grupos A a F · 🏠 Local · 🤝 Empate · ✈ Visitante
            </p>
          </div>
        </div>

        {/* HOJA 2 — Grupos G a L */}
        <div className="boleta-hoja">
          {/* Header */}
          <div className="border-b-2 border-yellow-600 pb-2 mb-3 flex justify-between items-center">
            <div>
              <p className="text-[10px] tracking-[0.3em] text-yellow-700 font-bold">
                ★ PRODE WORLD CUP MULTICONTROL 2026 ★
              </p>
              <h2 className="text-lg font-bold text-black">BOLETA OFICIAL DE PRONÓSTICOS</h2>
            </div>
            <div className="text-right text-[10px] text-gray-700">
              <p>
                Participante: <span className="font-bold text-black">{usuario?.nombre || '?'}</span>
              </p>
              <p>
                ID Registro: <span className="font-bold text-yellow-700">{registro?.id_publico}</span>
              </p>
              <p>
                Fecha: <span className="font-bold text-black">{registro ? formatearFechaRegistro(registro.fecha_registro) : '?'}</span>
              </p>
            </div>
          </div>

          {/* Grilla 3x2 de grupos G-L */}
          <div className="grid grid-cols-3 gap-2">
            {['G', 'H', 'I', 'J', 'K', 'L'].map((letra) => (
              <div key={letra}>{renderGrupo(letra)}</div>
            ))}
          </div>

          {/* Footer */}
          <div className="mt-3 pt-2 border-t-2 border-yellow-600 flex justify-between items-center text-[9px] text-gray-600">
            <p>
              ✍️ <span className="italic">&quot;{fraseCabala}&quot;</span>
            </p>
            <p className="text-right">
              Hoja 2/2 · Grupos G a L · 🏠 Local · 🤝 Empate · ✈ Visitante
            </p>
          </div>
        </div>

        {/* Aviso al final (NO se imprime) */}
        <div className="no-print text-center py-8 text-zinc-500 text-sm">
          <p>💡 Click en &quot;🖨️ Imprimir boleta&quot; para descargar o imprimir las 2 hojas A4 horizontales.</p>
          <p className="mt-2 text-xs text-zinc-600">Al imprimir, asegurate de seleccionar &quot;Horizontal&quot; en orientación.</p>
        </div>
      </main>
    </>
  )
}

// Componente exportado: envuelve en Suspense (requerido por useSearchParams)
export default function BoletaPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
          <p className="text-yellow-500">Generando boleta...</p>
        </main>
      }
    >
      <BoletaContenido />
    </Suspense>
  )
}
