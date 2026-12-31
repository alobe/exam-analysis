import React from 'react'
export function Brand() {
  return (
    <svg width="39" height="40" viewBox="0 0 40 40" fill="none">
      <rect
        x="2"
        y="7"
        width="26"
        height="31"
        rx="7"
        transform="rotate(-10 2 7)"
        fill="#ffb77e"
      />
      <rect
        x="9"
        y="2"
        width="28"
        height="34"
        rx="7"
        transform="rotate(6 9 2)"
        fill="#ff672b"
      />
      <path
        d="M14 19l5 5 10-11"
        stroke="white"
        strokeWidth="3.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
export function Face() {
  return (
    <svg width="36" height="36" viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="20" fill="#ffe5ca" />
      <path d="M7 35Q20 20 33 35Q20 45 7 35" fill="#44506b" />
      <path d="M17 26v5q3 4 6 0v-5" fill="#eca573" />
      <rect x="10" y="8" width="20" height="21" rx="9" fill="#ffce9d" />
      <path
        d="M10 20q-5-11 3-12q3-7 15-2l4-1-2 5q4 3 0 10l-2-6q-7 2-13-2l-3 3Z"
        fill="#373334"
      />
      <g stroke="#423830" fill="none" strokeWidth="1.35">
        <circle cx="15.6" cy="19.8" r="3.6" />
        <circle cx="24.5" cy="19.8" r="3.6" />
        <path d="M19 19h2M18 25q2 2 4 0" />
      </g>
    </svg>
  )
}
export function Metric({ i }) {
  const [a, b, c] = [
    ['#ffb85c', '#ff7636', '#ffdfbf'],
    ['#91c4ff', '#498cff', '#d3e6ff'],
    ['#ffd55f', '#ffa123', '#ffedb4'],
    ['#71ddc5', '#1bbb99', '#c3f5e6'],
  ][i]
  return (
    <svg
      className="metricArt"
      viewBox="0 0 100 88"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={'g' + i} x1="0" y1="0" x2=".7" y2="1">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <ellipse cx="52" cy="76" rx="32" ry="5" fill={c} opacity=".52" />
      <path
        d="M12 31h8m-4-4v8M85 49h7m-3.5-3.5v7"
        stroke={a}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="81" cy="19" r="3.5" fill={c} />
      <g fill={'url(#g' + i + ')'}>
        {
          [
            <g transform="rotate(10 52 45)">
              <rect
                x="25"
                y="18"
                width="44"
                height="55"
                rx="6"
                fill={c}
                transform="rotate(-24 47 46)"
              />
              <rect
                x="29"
                y="14"
                width="44"
                height="57"
                rx="6"
                stroke="white"
                strokeWidth="2"
              />
              <path
                d="M40 28h20m-20 9h13"
                stroke="white"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <circle cx="67" cy="58" r="15" fill="#fff4e7" />
              <circle cx="67" cy="58" r="12" />
              <path
                d="M61 58l4 4 8-9"
                stroke="white"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>,
            <g>
              <rect
                x="22"
                y="48"
                width="15"
                height="23"
                rx="4"
                fill="#bddaff"
              />
              <rect x="42" y="37" width="15" height="34" rx="4" fill={a} />
              <rect x="62" y="25" width="15" height="46" rx="4" />
              <path
                d="M23 37l17-14 10 4 17-15m-10 0h10v10"
                fill="none"
                stroke={b}
                strokeLinejoin="round"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>,
            <g>
              <path
                d="M31 24H19q1 22 21 22m29-22h12Q80 46 61 46"
                fill="none"
                stroke={a}
                strokeWidth="6"
                strokeLinejoin="round"
              />
              <path d="M46 47h9v14l9 5H36l10-5Z" />
              <rect x="31" y="65" width="38" height="7" rx="3.5" />
              <path d="M28 17h44c0 22-4 37-22 37S28 39 28 17" />
              <rect x="25" y="14" width="50" height="6" rx="3" fill="#ffdc73" />
              <path
                d="M50 24l4 7 8 1-6 6 1 8-7-4-7 4 1-8-6-6 8-1Z"
                fill="#fff8dd"
              />
            </g>,
            <g>
              <circle cx="50" cy="44" r="30" fill={c} />
              <circle cx="50" cy="44" r="23" fill="white" />
              <circle
                cx="50"
                cy="44"
                r="20"
                fill="none"
                stroke={a}
                strokeWidth="7"
              />
              <circle cx="50" cy="44" r="11" />
              <path
                d="M50 44l24-24"
                stroke="#0ca987"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path d="M67 27V16l12-9v10l10 1-12 10Z" />
            </g>,
          ][i]
        }
      </g>
    </svg>
  )
}
export function UploadArt() {
  return (
    <svg width="106" height="73" viewBox="0 0 114 80" fill="none">
      <path
        d="M7 58Q27 47 18 41T19 60Q27 66 37 57M85 27q15-18 24-10"
        stroke="#f7ae7c"
        strokeDasharray="3 4"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
      <path
        d="M94 44h10m-5-5v10M20 20h7m-3.5-3.5v7"
        stroke="#ffae54"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <ellipse cx="58" cy="71" rx="34" ry="4" fill="#ffe4cf" />
      <rect
        x="26"
        y="19"
        width="40"
        height="49"
        rx="5"
        transform="rotate(-16 26 19)"
        fill="#ffca99"
      />
      <g transform="rotate(9 60 41)">
        <rect
          x="39"
          y="10"
          width="43"
          height="57"
          rx="5"
          fill="white"
          stroke="#ff9654"
          strokeWidth="2"
        />
        <path
          d="M48 23h14m-14 8h24m-24 8h19"
          stroke="#ffc292"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
      </g>
      <circle
        cx="73"
        cy="56"
        r="15"
        fill="#ff712e"
        stroke="#fff8f1"
        strokeWidth="2"
      />
      <path
        d="M73 63V50m-6 6 6-6 6 6"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
