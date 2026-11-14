import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheck, Lock, ShieldAlert } from 'lucide-react';

const MIN_LOGIN_TIME_MS = 3000;
const MAX_LOGIN_SAFETY_MS = 6000;
const MIN_LOGOUT_TIME_MS = 1800;

export const GlobalLoginSplash: React.FC = () => {
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<'login' | 'logout'>('login');
  const [minTimeReached, setMinTimeReached] = useState(false);
  const [pageReady, setPageReady] = useState(false);
  const [isSliding, setIsSliding] = useState(false);
  const [phase, setPhase] = useState<'working' | 'loading_page' | 'success' | 'error'>('working');
  const [errorMessage, setErrorMessage] = useState('');

  const minTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleStartLogin = () => {
      setMode('login');
      setIsActive(true);
      setMinTimeReached(false);
      setPageReady(false);
      setIsSliding(false);
      setPhase('working');
      setErrorMessage('');

      if (minTimerRef.current) clearTimeout(minTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);

      minTimerRef.current = setTimeout(() => {
        setMinTimeReached(true);
      }, MIN_LOGIN_TIME_MS);

      // Failsafe: never block user longer than 5.5s even if network is slow
      safetyTimerRef.current = setTimeout(() => {
        setMinTimeReached(true);
        setPageReady(true);
      }, MAX_LOGIN_SAFETY_MS);
    };

    const handleStartLogout = () => {
      setMode('logout');
      setIsActive(true);
      setMinTimeReached(false);
      setPageReady(true);
      setIsSliding(false);
      setPhase('working');
      setErrorMessage('');

      if (minTimerRef.current) clearTimeout(minTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);

      minTimerRef.current = setTimeout(() => {
        setMinTimeReached(true);
      }, MIN_LOGOUT_TIME_MS);
    };

    const handleCancel = () => {
      if (minTimerRef.current) clearTimeout(minTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
      setIsActive(false);
      setIsSliding(false);
      setPhase('working');
      setErrorMessage('');
    };

    const handleError = (e: Event) => {
      const customEvent = e as CustomEvent<{ message?: string }>;
      const msg = customEvent.detail?.message || 'Invalid email or password. Please verify your credentials.';

      if (minTimerRef.current) clearTimeout(minTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);

      setErrorMessage(msg);
      setPhase('error');
      setIsSliding(false);

      // Show warning screen for 2.0s so user clearly sees what happened, then smoothly dissolve back to form
      setTimeout(() => {
        setIsSliding(true);
        setTimeout(() => {
          setIsActive(false);
          setIsSliding(false);
          setPhase('working');
          setErrorMessage('');
        }, 400);
      }, 2000);
    };

    const handlePageReady = () => {
      setPageReady(true);
    };

    window.addEventListener('start-login-splash', handleStartLogin);
    window.addEventListener('start-logout-splash', handleStartLogout);
    window.addEventListener('cancel-login-splash', handleCancel);
    window.addEventListener('error-login-splash', handleError);
    window.addEventListener('app-page-ready', handlePageReady);

    return () => {
      window.removeEventListener('start-login-splash', handleStartLogin);
      window.removeEventListener('start-logout-splash', handleStartLogout);
      window.removeEventListener('cancel-login-splash', handleCancel);
      window.removeEventListener('error-login-splash', handleError);
      window.removeEventListener('app-page-ready', handlePageReady);
      if (minTimerRef.current) clearTimeout(minTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, []);

  // Update subtitle message when minTime passes but dashboard is still loading
  useEffect(() => {
    if (mode === 'login' && minTimeReached && !pageReady && isActive && phase === 'working') {
      setPhase('loading_page');
    }
  }, [mode, minTimeReached, pageReady, isActive, phase]);

  // When both minTimeReached and pageReady are satisfied, mark success
  useEffect(() => {
    if (minTimeReached && pageReady && isActive && phase !== 'success' && phase !== 'error') {
      setPhase('success');
    }
  }, [minTimeReached, pageReady, isActive, phase]);

  // Once in 'success' phase, trigger the slide-to-the-left animation and unmount
  useEffect(() => {
    if (phase === 'success' && isActive) {
      const holdTimeMs = mode === 'logout' ? 900 : 1200;
      const totalTimeMs = holdTimeMs + 650;

      // 1. Hold so the user clearly sees the Authenticated badge and completed animation
      const slideTimer = setTimeout(() => {
        setIsSliding(true);
      }, holdTimeMs);

      // 2. Allow 650ms for the slide-to-the-left animation to complete before unmounting
      const unmountTimer = setTimeout(() => {
        setIsActive(false);
        setIsSliding(false);
        setPhase('working');
      }, totalTimeMs);

      return () => {
        clearTimeout(slideTimer);
        clearTimeout(unmountTimer);
      };
    }
  }, [phase, isActive, mode]);

  if (!isActive) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        backgroundColor: '#0f172a',
        backgroundImage: phase === 'error'
          ? 'radial-gradient(circle at 50% 35%, rgba(239, 68, 68, 0.22), transparent 45%), radial-gradient(circle at 75% 70%, rgba(245, 158, 11, 0.15), transparent 35%)'
          : 'radial-gradient(circle at 50% 35%, rgba(59, 130, 246, 0.22), transparent 45%), radial-gradient(circle at 75% 70%, rgba(16, 185, 129, 0.15), transparent 35%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        transform: isSliding
          ? phase === 'error'
            ? 'scale(0.96) translateY(-20px)'
            : 'translateX(-100%)'
          : 'scale(1) translate(0, 0)',
        opacity: isSliding ? 0 : 1,
        transition: 'transform 0.5s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.4s ease-out',
        pointerEvents: isSliding ? 'none' : 'all',
        overflow: 'hidden'
      }}
    >
      {/* Glowing Animated Icon Container */}
      <div
        className={phase === 'error' ? 'splash-shake' : phase === 'success' ? 'splash-success-pop' : ''}
        style={{
          position: 'relative',
          width: '96px',
          height: '96px',
          borderRadius: '28px',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.9), rgba(15, 23, 42, 0.95))',
          border: phase === 'error'
            ? '1px solid rgba(239, 68, 68, 0.6)'
            : phase === 'success'
            ? '1px solid rgba(16, 185, 129, 0.6)'
            : '1px solid rgba(59, 130, 246, 0.4)',
          boxShadow: phase === 'error'
            ? '0 0 40px rgba(239, 68, 68, 0.35)'
            : phase === 'success'
            ? '0 0 45px rgba(16, 185, 129, 0.4)'
            : undefined,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '28px',
          animation: phase === 'error' || phase === 'success' ? undefined : 'splash-pulse 2s infinite ease-in-out'
        }}
      >
        {/* Spinning Neon Ring */}
        <div
          style={{
            position: 'absolute',
            inset: '-6px',
            borderRadius: '34px',
            border: '2px solid transparent',
            borderTopColor: phase === 'error' ? '#ef4444' : phase === 'success' ? '#10b981' : '#3b82f6',
            borderRightColor: phase === 'error' ? '#f59e0b' : phase === 'success' ? '#34d399' : '#10b981',
            animation: phase === 'success' ? undefined : 'splash-spin 1.8s linear infinite',
            pointerEvents: 'none'
          }}
        />
        {phase === 'success' ? (
          mode === 'logout' ? (
            <Lock size={46} color="#3b82f6" />
          ) : (
            <ShieldCheck size={48} color="#10b981" />
          )
        ) : phase === 'error' ? (
          <ShieldAlert size={48} color="#ef4444" />
        ) : (
          <img
            src="/JoshiAO.jpg"
            alt="Project Logo"
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '18px',
              objectFit: 'cover'
            }}
          />
        )}
      </div>

      {/* Status Text */}
      <h2
        style={{
          fontSize: '22px',
          fontWeight: 700,
          color: phase === 'error' ? '#f87171' : phase === 'success' ? '#34d399' : 'var(--text-main)',
          margin: '0 0 8px',
          letterSpacing: '-0.02em',
          textAlign: 'center'
        }}
      >
        {phase === 'success'
          ? mode === 'logout'
            ? 'Session Closed'
            : 'Authenticated'
          : phase === 'error'
          ? 'Authentication Failed'
          : phase === 'loading_page'
          ? 'Preparing Dashboard'
          : mode === 'logout'
          ? 'Signing Out'
          : 'Authenticating Session'}
      </h2>
      <p
        style={{
          color: phase === 'error' ? '#fca5a5' : 'var(--text-muted)',
          fontSize: '13px',
          margin: '0 0 24px',
          textAlign: 'center',
          maxWidth: '340px',
          lineHeight: 1.5
        }}
      >
        {phase === 'success'
          ? mode === 'logout'
            ? 'You have been securely signed out.'
            : 'Welcome back! Dashboard ready.'
          : phase === 'error'
          ? errorMessage || 'Invalid email or password. Please verify your credentials.'
          : phase === 'loading_page'
          ? 'Syncing live sales and inventory metrics...'
          : mode === 'logout'
          ? 'Clearing active session & secure workspace...'
          : 'Verifying credentials & session security...'}
      </p>

      {/* Progress Bar Container */}
      <div style={{ width: '220px', maxWidth: '80vw' }}>
        <div className={`splash-loader-bar ${phase === 'error' ? 'error' : phase === 'success' ? 'success' : ''}`} />
      </div>
    </div>
  );
};
