const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]
const START_B = 104
const STOP = 106

function encodeCode128B(value: string): number[] {
  const codes = [START_B]
  let checksum = START_B
  Array.from(value).forEach((ch, i) => {
    const code = ch.charCodeAt(0) - 32
    const safe = code >= 0 && code <= 94 ? code : 0
    codes.push(safe)
    checksum += safe * (i + 1)
  })
  codes.push(checksum % 103, STOP)
  return codes.flatMap((c) => CODE128_PATTERNS[c].split('').map(Number))
}

export function Barcode({ value, height = 48, moduleWidth = 1.6, showText = true }: {
  value: string
  height?: number
  moduleWidth?: number
  showText?: boolean
}) {
  const widths = encodeCode128B(value)
  const quiet = 10
  const totalModules = widths.reduce((a, b) => a + b, 0) + quiet * 2
  const textHeight = showText ? 14 : 0
  let x = quiet
  const bars: Array<{ x: number; w: number }> = []
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push({ x, w })
    x += w
  })
  return (
    <svg
      className="barcode-svg"
      viewBox={`0 0 ${totalModules} ${height + textHeight}`}
      width={totalModules * moduleWidth}
      height={height + textHeight}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode ${value}`}
    >
      <rect x={0} y={0} width={totalModules} height={height + textHeight} fill="#fff" />
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={height} fill="#000" />
      ))}
      {showText && (
        <text x={totalModules / 2} y={height + 11} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#000">
          {value}
        </text>
      )}
    </svg>
  )
}
