import { Component, type ReactNode } from 'react'

export class Scene3DBoundary extends Component<{ children: ReactNode; height?: number | string }, { hasError: boolean }> {
  state = { hasError: false }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            width: '100%',
            height: this.props.height ?? 380,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(11, 18, 14, 0.85)',
            borderRadius: 16,
            border: '1px solid rgba(110, 231, 183, 0.25)',
            color: '#6ee7b7',
            fontSize: '0.88rem',
          }}
        >
          3D WebGL scene paused — hardware acceleration unavailable.
        </div>
      )
    }
    return this.props.children
  }
}
