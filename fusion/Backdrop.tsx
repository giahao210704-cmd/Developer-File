import { memo } from 'react'
// Keep the decorative vectors outside prompt state updates.
function Flecks({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g data-flock="" transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}>
      {Array.from({ length: 69 }, (_, i) => {
        const r = (k: number) => Math.sin(i * k + 18.5) * 0.5 + 0.5
        const t = i / 69,
          px = t * 400,
          py = 57 * Math.cos(t * 3.8) + r(186) * 86
        return (
          <path
            key={i}
            d="M0 0l4 -2 3 .3 7 -1 -2 2 -5 3 -3 -.6 -3 1Z"
            transform={
              'translate(' +
              px +
              ' ' +
              py +
              ') rotate(' +
              (-42 + 21 * r(4) + t * 50) +
              ') scale(' +
              (0.16 + r(97) * 0.82) +
              ')'
            }
            fill={['#89b0b1', '#ebbc84', '#f4dcb3', '#dbada9', '#93c1c7'][i % 5]}
            opacity={0.28 + r(11) * 0.7}
          />
        )
      })}
    </g>
  )
}
export const Backdrop = memo(function Backdrop() {
  return (
    <div className="paperArt" aria-hidden="true">
      <svg className="paperNoise" width="100%" height="100%">
        <defs>
          <filter id="pulp">
            <feTurbulence type="fractalNoise" baseFrequency=".62" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <pattern
            id="dashes"
            width="20"
            height="24"
            patternTransform="rotate(35)"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M2 4l1 7M13 16v5"
              strokeWidth="3"
              strokeLinecap="round"
              stroke="#78492d"
              opacity=".28"
            />
          </pattern>
          <pattern id="stitches" width="8" height="7" patternUnits="userSpaceOnUse">
            <path d="M1 1h4M3 4h4" strokeWidth="1.5" stroke="#ffe3b0" />
          </pattern>
          <linearGradient id="silk" x2="1" y2=".8">
            <stop stopColor="#96613c" />
            <stop offset=".6" stopColor="#d39960" />
            <stop offset="1" stopColor="#f7deb4" />
          </linearGradient>
          <linearGradient id="sand" x2=".7" y2="1">
            <stop stopColor="#f5ddb9" />
            <stop offset=".55" stopColor="#e2b47b" />
            <stop offset="1" stopColor="#a56648" />
          </linearGradient>
          <linearGradient id="blueLeaf" y2="1" x2=".55">
            <stop stopColor="#61949a" />
            <stop offset="1" stopColor="#0a3547" />
          </linearGradient>
        </defs>
        <rect width="100%" height="100%" filter="url(#pulp)" />
      </svg>
      <svg className="paperTop" viewBox="0 0 700 430" fill="none">
        <path d="M404 -36C491 124 508 232 714 295V-39Z" fill="#9d6466" />
        <path d="M459 -8C498 210 662 184 719 253V-8Z" fill="#d6a2a7" />
        <path d="M294 -20C364 28 340 146 493 144C610 141 643 214 727 203L740 -32Z" fill="url(#silk)" />
        <path d="M318 -20C383 29 362 92 472 123C563 148 660 108 718 67V-23Z" fill="url(#sand)" />
        <path
          d="M318 -20C383 29 362 92 472 123C563 148 660 108 718 67V-23Z"
          fill="url(#dashes)"
          opacity=".6"
        />
        <path
          d="M177 -16C238 91 366 43 445 55C503 64 542 127 647 113C568 164 469 184 382 134C303 89 219 128 177 -16Z"
          fill="#f2d3a1"
        />
        <path data-petal="" d="M122 -20C167 61 248 85 345 65C375 59 420 44 452 11L434 -40Z" fill="url(#silk)" />
        <path
          d="M55 -6C143 121 220 84 295 42C355 11 409 41 480 -23"
          fill="url(#stitches)"
          opacity=".52"
        />
        <g stroke="#fff0c8" opacity=".43">
          {Array.from({ length: 16 }, (_, i) => (
            <path
              key={i}
              d={'M' + (495 + 9 * i) + ' -19 Q560 ' + (82 + i * 3) + ' 704 ' + (66 + i * 10)}
            />
          ))}
        </g>
        <g className="drift">
          <Flecks x={250} y={148} scale={0.68} />
        </g>
      </svg>
      <svg className="paperBottom" viewBox="0 0 900 490" fill="none">
        <path d="M-7 30C73 214 118 331 280 391C454 455 555 407 764 503H-50Z" fill="#0c3343" />
        <g stroke="#7aafb1" strokeWidth="1" opacity=".22">
          {Array.from({ length: 21 }, (_, i) => (
            <path
              key={i}
              d={
                'M-4 ' +
                (i * 11 + 15) +
                ' C100 ' +
                (328 + i * 11) +
                ' 261 ' +
                (420 - i * 6) +
                ' 396 ' +
                (422 + i * 5) +
                ' T840 ' +
                (422 + i * 7)
              }
            />
          ))}
        </g>
        <path
          className="paperMorph"
          d="M-12 164 C70 209 130 393 279 409 C413 419 495 367 613 498 L-12 498Z"
          fill="url(#blueLeaf)"
        />
        <path d="M-9 305C134 282 183 468 390 504H-10Z" fill="#bc8255" />
        <path d="M-9 305C134 282 183 468 390 504H-10Z" fill="url(#stitches)" opacity=".68" />
        <path d="M-6 224C80 215 57 369 178 395C236 408 329 400 383 495H-10Z" fill="#e8c28f" />
        <path data-petal="" d="M-10 262C74 290 63 410 169 446Q264 477 308 496H-10Z" fill="#d99576" />
        <path d="M-2 298C75 355 45 435 202 493H-10Z" fill="#a45347" />
        <path d="M-8 362Q29 425 134 494H-8Z" fill="#652f43" />
        <g className="drift">
          <Flecks x={247} y={286} scale={1.16} />
        </g>
      </svg>
    </div>
  )
})
