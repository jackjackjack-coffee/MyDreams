import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import './styles.css';

// Anonymous sign-in so every visitor has a stable UUID without a login screen.
// If a session already exists in localStorage, signInAnonymously is a no-op.
async function ensureAnonAuth() {
  if (!isSupabaseConfigured) return;
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    // eslint-disable-next-line no-console
    console.warn('[supabase] anonymous sign-in failed:', error.message);
  }
}

void ensureAnonAuth();

function FatalScreen({ title, body }: { title: string; body: string }) {
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '2rem',
        background: 'radial-gradient(120% 90% at 50% 110%, #4a3d5e 0%, #2a2547 60%, #1a1530 100%)',
      }}
    >
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '1.8rem' }}>
          {title}
        </h1>
        <p style={{ marginTop: '0.75rem', fontSize: '0.9rem', color: 'rgba(255,255,255,0.65)', lineHeight: 1.6 }}>
          {body}
        </p>
      </div>
    </div>
  );
}

// A crashed 3D scene otherwise unmounts to a black screen — catch it and say
// something humane instead.
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    // eslint-disable-next-line no-console
    console.error('[mydreams] fatal render error:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <FatalScreen
          title="The dream flickered out"
          body="Something went wrong while rendering the garden. Refresh the page to wander back in."
        />
      );
    }
    return this.props.children;
  }
}

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ?? canvas.getContext('webgl'),
    );
  } catch {
    return false;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {supportsWebGL() ? (
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    ) : (
      <FatalScreen
        title="This garden needs WebGL"
        body="Your browser or device doesn't support 3D rendering. Try a recent version of Chrome, Firefox, Edge, or Safari."
      />
    )}
  </React.StrictMode>,
);
