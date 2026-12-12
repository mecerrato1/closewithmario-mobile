// react-test-renderer ships without types. Only what the hook tests use.
declare module 'react-test-renderer' {
  import type { ReactElement } from 'react';

  export interface ReactTestRenderer {
    update(element: ReactElement): void;
    unmount(): void;
  }

  export function create(element: ReactElement): ReactTestRenderer;

  const TestRenderer: { create: typeof create };
  export default TestRenderer;
}
