import React, { Component, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { afterFirstFrame } from '../utils/afterFirstFrame';
import { recordCrash } from '../utils/crashLog';

/** Renders nothing when its child throws (a dynamic import that failed, say) and logs it, so one host can't take down the app root. */
class HostBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    recordCrash(error, { source: 'boundary' });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * A component whose module is only loaded when it first renders. The root layout uses it for hosts the first
 * screen does not need, so their code (and what it pulls in) is evaluated after the first frame, not before it.
 * Each host has its own boundary: if its module fails to load it renders nothing and the others carry on.
 */
export function lazyHost<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): ComponentType {
  const Lazy = React.lazy(() => load().then((m) => ({ default: m[name] as ComponentType })));
  return function LazyHost() {
    return (
      <HostBoundary>
        <Lazy />
      </HostBoundary>
    );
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
