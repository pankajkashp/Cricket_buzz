import { Component, type ReactNode } from 'react';
import { ErrorState } from './states';

/** A bug in one part shows a message there; the rest of the page keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorState message="This part of the page stopped working." onRetry={() => this.setState({ failed: false })} />;
  }
}
