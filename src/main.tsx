import {createRoot} from 'react-dom/client';
import {useEffect, useRef, useState} from 'react';
import {TrackPicker} from './ui/navigation/TrackPicker';
import {loadCircuit} from './tracks/CircuitLoader';
import type {CircuitData} from './tracks/CircuitData';
import {startModelRequests} from './scene/vehicle/ModelRequests';
import './style.css';

const loadSimulator = () => import('./app/App');

function Start() {
  const selecting = useRef(false);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [session, setSession] = useState<{App: typeof import('./app/App').App, circuitData: {current: CircuitData}}>();
  useEffect(() => {
    // Let the picker paint first. Never preload the 24 circuit payloads.
    const net = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
    if (net?.saveData || !window.requestIdleCallback) return;
    const handle = requestIdleCallback(() => {
      if (!selecting.current && !document.hidden) void loadSimulator().catch(() => {});
    });
    return () => cancelIdleCallback(handle);
  }, []);
  if (session) return <session.App circuitData={session.circuitData}/>;

  async function choose(id: string) {
    if (selecting.current) return;
    selecting.current = true;
    setPending(id);
    setError('');
    try {
      const circuit = loadCircuit(id);
      startModelRequests();
      const [{App}, initial] = await Promise.all([loadSimulator(), circuit]);
      setSession({App, circuitData:{current:initial}});
    } catch {
      selecting.current = false;
      setPending('');
      setError('赛道暂时无法加载，请重试。');
    }
  }
  return <main className="circuit-start"><TrackPicker active={null} pending={pending} onChoose={choose} error={error}/></main>;
}

createRoot(document.getElementById('root')!).render(<Start/>);
