'use client'

import { useState } from 'react'

interface BanderaProps {
  codigoIso: string | null | undefined
  nombre: string
  tamano?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
}

const ANCHO_FLAGCDN = {
  xs: 'w20',
  sm: 'w40',
  md: 'w80',
  lg: 'w160',
}

const CLASES_TAILWIND = {
  xs: 'w-5 h-[15px]',
  sm: 'w-7 h-[21px]',
  md: 'w-10 h-[30px]',
  lg: 'w-14 h-[42px]',
}

export default function Bandera({
  codigoIso,
  nombre,
  tamano = 'sm',
  className = '',
}: BanderaProps) {
  const [error, setError] = useState(false)

  if (!codigoIso || error) {
    return (
      <span
        className={`inline-block bg-zinc-700 border border-zinc-600 rounded-sm ${CLASES_TAILWIND[tamano]} ${className}`}
        title={nombre}
        aria-label={`Bandera de ${nombre} no disponible`}
      />
    )
  }

  const codigo = codigoIso.toLowerCase()
  const ancho = ANCHO_FLAGCDN[tamano]

  return (
    <img
      src={`https://flagcdn.com/${ancho}/${codigo}.png`}
      alt={`Bandera de ${nombre}`}
      title={nombre}
      loading="lazy"
      onError={() => setError(true)}
      className={`inline-block object-cover rounded-sm shadow-sm ${CLASES_TAILWIND[tamano]} ${className}`}
    />
  )
}