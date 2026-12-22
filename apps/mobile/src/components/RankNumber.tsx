import Svg, { Text as SvgText } from 'react-native-svg';
import { C, F } from '../theme';

/** Big outlined number for Top 10 rows. SVG text is used because plain Text cannot be outlined on phones. */
export function RankNumber({ n, height }: { n: number; height: number }) {
  const size = height * 0.95;
  const w = Math.round(size * 0.62 * String(n).length) + 8;
  return (
    <Svg width={w} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgText x={w / 2} y={height * 0.86} fontSize={size} fontFamily={F.bold} fontWeight="700" textAnchor="middle" fill={C.bg} stroke={C.ink} strokeWidth={2.5}>{String(n)}</SvgText>
    </Svg>
  );
}
