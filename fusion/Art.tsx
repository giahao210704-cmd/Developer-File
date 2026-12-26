// Layered paper shapes for the runtime and generator corners.
export function Corner() {
  return (
    <svg className="corner" aria-hidden="true" viewBox="0 0 460 264" fill="none">
      <defs>
        <filter id="paper">
          <feTurbulence type="fractalNoise" baseFrequency=".48" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <clipPath id="edgeClip">
          <path d="M18 0C-9 80 35 135 103 139C95 196 141 227 212 202L266 182Q352 240 412 173L460 206V0Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#edgeClip)">
        <path fill="#a6c6c9" d="M0 0h460v264H0z" />
        <path fill="#79a3a6" d="M460 70C281 9 127 28 97 144L83 276H460Z" />
        <path fill="#da9f5e" d="M210 0Q274 129 460 132V0Z" />
        <path fill="#a9502b" d="M444 201C190 253 170 119 254 102C355 77 398 134 460 157V228Z" />
        <path fill="#efbe7e" d="M460 184C267 177 269 30 334 40Q393 36 460 145Z" />
        <path fill="#c0838f" d="M362 0Q362 84 460 140V0Z" />
        <path fill="#6c3344" d="M414 0Q432 64 460 80V0Z" />
        <path filter="url(#paper)" opacity=".28" d="M0 0h460v264H0z" />
      </g>
      <path
        d="M101 216L45 253M119 215L78 258M84 211L74 217"
        stroke="#83b6b8"
        opacity=".7"
        strokeWidth="3"
        strokeDasharray="7 10"
      />
    </svg>
  )
}
