import { Toaster } from './components/Toaster';
import { usePath } from './lib/router';
import { Home } from './pages/Home';
import { RoomPage } from './pages/Room';

export default function App() {
  const path = usePath();
  const match = path.match(/^\/r\/([a-z0-9-]{3,48})\/?$/i);

  return (
    <>
      {match ? <RoomPage key={match[1]} roomId={match[1].toLowerCase()} /> : <Home />}
      <Toaster />
    </>
  );
}
