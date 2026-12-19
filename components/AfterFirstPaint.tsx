import React, { Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { afterFirstFrame } from '../utils/afterFirstFrame';

/**
 * A component whose module is only loaded when it first renders. The root layout uses it for hosts the first
 * screen does not need, so their code (and what it pulls in) is evaluated after the first frame, not before it.
 */
export function lazyHost<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): ComponentType {
  return React.lazy(() => load().then((m) => ({ default: m[name] as ComponentType })));
}

/**
 * Renders its children one frame after it mounts. Children made with lazyHost load their code at that point, all
 * under one boundary, so they mount together and in the order written (an effect that must be listening before
 * another one runs still comes first).
 */
export function AfterFirstPaint({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => afterFirstFrame(() => setReady(true)), []);
  return ready ? <Suspense fallback={null}>{children}</Suspense> : null;
}
