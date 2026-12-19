import React, { Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { afterFirstFrame } from '../utils/afterFirstFrame';
import { recordCrash } from '../utils/crashLog';

/**
 * A component whose module is only loaded when it first renders. The root layout uses it for hosts the first
 * screen does not need, so their code (and what it pulls in) is evaluated after the first frame, not before it.
 * If a module fails to load, the failure is logged and that host renders nothing, so the others carry on. Errors
 * thrown while a host renders or runs its effects are not caught here: they reach the root ErrorBoundary.
 */
export function lazyHost<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): ComponentType {
  const Lazy = React.lazy(() =>
    load().then(
      (m) => ({ default: m[name] as ComponentType }),
      (e) => {
        recordCrash(e, { source: 'lazy-host-import' });
        return { default: () => null };
      },
    ),
  );
  return function LazyHost() {
    return <Lazy />;
  };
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
