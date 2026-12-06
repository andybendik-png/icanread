import { Canvas } from '@react-three/fiber';
import { View } from '@react-three/drei';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { hasWebGL } from '../lib/webgl';

/** Pause rendering entirely while the tab is hidden (saves battery on tablets). */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const on = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}

/**
 * THE single WebGL canvas for the whole app. It sits fixed behind the UI and every 3D slot on
 * every screen renders into it through drei <View> (scissored viewports tracking DOM elements).
 * Mounted once at the root, it never re-creates a WebGL context during navigation.
 */
export function GLRoot() {
  const visible = usePageVisible();
  if (!hasWebGL()) return null;
  return (
    <Canvas
      className="gl-root"
      eventSource={document.getElementById('root')!}
      eventPrefix="client"
      dpr={[1, 1.5]}
      frameloop={visible ? 'always' : 'never'}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      camera={{ position: [0, 0, 5], fov: 40 }}
    >
      <View.Port />
    </Canvas>
  );
}

/** A DOM slot that shows 3D content from the shared canvas, or a CSS fallback without WebGL. */
export function Stage3D({ children, fallback, className, style }: { children: ReactNode; fallback: ReactNode; className?: string; style?: CSSProperties }) {
  if (!hasWebGL()) return <div className={className} style={style}>{fallback}</div>;
  return (
    <View className={className} style={style}>
      {children}
    </View>
  );
}
