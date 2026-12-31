import {createRoot} from 'react-dom/client';
import {useRef, useState} from 'react';
import {TrackPicker} from './ui/navigation/TrackPicker';
import {loadCircuit} from './tracks/CircuitLoader';
import type {CircuitData} from './tracks/CircuitData';
import './style.css';

function Start() {
  const selection = useRef(0);
  const [error, setError] = useState('');
  const [session, setSession] = useState<{App: typeof import('./app/App').App, circuitData: {current: CircuitData}}>();
  if (session) return <session.App circuitData={session.circuitData}/>;

  async function choose(id: string) {
    const request = ++selection.current;
    setError('');
    try {
      const [{App}, initial] = await Promise.all([import('./app/App'), loadCircuit(id)]);
      if (request === selection.current) setSession({App, circuitData:{current:initial}});
    } catch {
      if (request === selection.current) setError('赛道暂时无法加载，请重试。');
    }
  }
  return <main className="circuit-start"><TrackPicker active={null} onChoose={choose} error={error}/></main>;
}

createRoot(document.getElementById('root')!).render(<Start/>);
