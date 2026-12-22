import React from 'react';

export function Logo() {
  return (
    <div className="brand">
      <svg viewBox="0 0 48 40" width="44" height="38" aria-hidden="true">
        <path fill="currentColor" d="M9 7h20v7H5zM6 17h25v6H1zM10 26h19v6H6z" />
        <circle cx="29" cy="20" r="18" fill="currentColor" />
        <path d="M15 10Q21 26 42 31M18 6Q25 23 45 27" stroke="white" strokeWidth="2" fill="none" />
      </svg>
      <span>Krikbuzz</span>
      <b>Live</b>
    </div>
  );
}

export function Crest({ index }) {
  return (
    <svg viewBox="0 0 100 106" className="crest" aria-hidden="true">
      <path
        d="M50 3L95 18 89 68Q83 87 50 103 18 87 11 68L5 18Z"
        fill="#19173b"
        stroke="#ffffff"
        strokeWidth="3.2"
      />
      <path
        d="M50 10L88 23 83 65Q76 82 50 95 23 82 17 65L12 23Z"
        fill={index ? '#147ab8' : '#e84f32'}
      />
      <path d="M50 10V95Q76 82 83 65L88 23Z" fill="#1b1240" opacity=".25" />
      {index === 0 ? (
        <g stroke="#221c3d" strokeLinejoin="round" strokeWidth="2.5">
          <path
            fill="#ffba3b"
            d="M9 21L42 33 24 14 65 30 82 41 68 58 40 83 43 63 19 51 32 51 13 35 30 39Z"
          />
          <path fill="white" d="M25 29L64 37 79 46 63 56 55 72 43 81 48 59 30 49 43 51Z" />
          <path fill="#ffb62d" d="M75 44Q94 46 86 62 82 54 68 56Z" />
          <path fill="#241e39" d="M45 39L70 45 63 50 55 48Z" />
        </g>
      ) : (
        <g>
          <path
            fill="#35e1eb"
            d="M11 62C33 58 43 1 83 36 70 32 63 42 65 49 72 58 83 53 91 43 86 66 69 78 49 70 27 64 21 72 11 62Z"
          />
          <path
            fill="#122157"
            d="M13 67C39 69 38 24 74 32 50 43 59 75 90 49 86 65 76 77 58 76 39 70 28 80 13 67Z"
          />
          <path
            fill="white"
            d="M8 65Q29 66 41 42C53 19 73 21 83 36 72 29 55 35 55 46 55 60 73 61 91 47 84 68 58 72 44 62 30 75 17 72 8 65Z"
          />
          <path fill="#1ad4e6" d="M28 76Q41 67 56 73L73 72Q54 86 28 76" />
        </g>
      )}
    </svg>
  );
}
