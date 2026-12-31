import React from 'react'

function Monogram ({ name }) {
  const letter = (String(name || '').trim()[0] || 'E').toUpperCase()
  return (
    <>
      <rect x='2.5' y='2.5' width='19' height='19' rx='5' />
      <text
        x='12'
        y='12'
        fill='currentColor'
        stroke='none'
        fontSize='11.5'
        fontWeight='600'
        textAnchor='middle'
        dominantBaseline='central'
      >
        {letter}
      </text>
    </>
  )
}

const Cube = () => (
  <>
    <path d='M12 2 L22 7 L22 17 L12 22 L2 17 L2 7 Z' />
    <path d='M12 12 L2 7 M12 12 L22 7 M12 12 L12 22' />
  </>
)

const Orbit = () => (
  <>
    <circle cx='12' cy='12' r='9' />
    <circle cx='12' cy='3' r='2.4' fill='currentColor' />
  </>
)

const Layers = () => (
  <>
    <path d='M12 2.5 L21 6 L12 9.5 L3 6 Z' />
    <path d='M12 8.5 L21 12 L12 15.5 L3 12 Z' />
    <path d='M12 14.5 L21 18 L12 21.5 L3 18 Z' />
  </>
)

const MARKS = { monogram: Monogram, cube: Cube, orbit: Orbit, layers: Layers }

export default function Logo ({ logo, name, size = 26 }) {
  const Mark = MARKS[logo] || MARKS.cube
  return (
    <svg
      className='erp-logo'
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinejoin='round'
      strokeLinecap='round'
      aria-hidden='true'
      focusable='false'
    >
      <Mark name={name} />
    </svg>
  )
}

export { MARKS }
