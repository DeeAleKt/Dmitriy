// Вебверсія «Норми». Вхід — за бажанням: без нього калькулятор працює з даними лише на телефоні,
// а в акаунті дані зберігаються на сервері, доступні з будь-якого телефона, і їх бачить адміністратор.
// Без налаштованого Firebase (docs/config.js) входу немає зовсім.
import './styles.css';
import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { App } from './App.jsx';
import { AuthScreen, BlockedScreen, NameScreen, Splash } from './Auth.jsx';
import { createCloud } from './cloud.js';
import * as fb from './fb.js';
import { authReady, cachedProfile, configured, lastSession, logOut, setName, userCollection, watchProfile, watchUser } from './fb.js';
import { setScope } from './store.js';

function Root() {
  const [user, setUser] = useState(undefined); // undefined — сервер входу ще не відповів, null — не ввійшов
  const [last] = useState(lastSession); // хто був тут минулого разу: його калькулятор показуємо, не чекаючи сервера
  const [profile, setProfile] = useState(null);
  const [login, setLogin] = useState(false); // показати екран входу поверх калькулятора

  useEffect(
    () =>
      watchUser((u) => {
        setUser(u || null);
        if (u) setLogin(false);
      }),
    [],
  );
  useEffect(() => {
    setProfile(null);
    if (!user) return;
    return watchProfile(user, setProfile);
  }, [user?.uid]);

  // Чий калькулятор на екрані: підтвердженого користувача, а поки сервер мовчить — того, хто був тут минулого разу
  // (undefined — ще не знаємо, null — без акаунта). Ключ <App> той самий, тож коли вхід підтвердиться,
  // екран не перемальовується і введене не губиться.
  const who = user === undefined ? last : user;
  const uid = who?.uid || null;
  const cached = useMemo(() => (uid ? cachedProfile(uid) : null), [uid]);

  const backend = useMemo(() => {
    if (!uid) return null;
    setScope(uid); // памʼять телефона — окрема для кожного акаунта
    return {
      provider: 'norma',
      // на сервер ідемо, коли вхід підтверджено; калькулятор тим часом уже працює з копією на телефоні
      connect: () => authReady().then((u) => (u?.uid === uid ? { mode: 'cloud', cloud: createCloud(userCollection(uid)) } : { mode: 'local' })),
      signOut: logOut,
      team: {
        loadTeam: fb.loadTeam,
        loadWorker: fb.loadWorker,
        setBlocked: fb.setBlocked,
        listAdmins: fb.listAdmins,
        addAdmin: fb.addAdmin,
        removeAdmin: fb.removeAdmin,
      },
    };
  }, [uid]);

  if (who === undefined) return <Splash />;
  if (who === null) {
    setScope(null); // без акаунта — спільна памʼять телефона
    return (
      <>
        <App key="guest" backend={{ provider: 'local', connect: null, signIn: () => setLogin(true) }} />
        {login && <AuthScreen onClose={() => setLogin(false)} />}
      </>
    );
  }
  // Вхід ще не підтверджено: показуємо калькулятор лише знайомому акаунту без блокування, решта чекає на сервер
  if (!user && !(cached && !cached.blocked)) return <Splash />;
  const p = profile || cached;
  if (!p) return <Splash />;
  if (p.blocked) return <BlockedScreen email={user?.email || p.email} onSignOut={logOut} />;
  if (p.loaded && !p.name) return <NameScreen onSave={(n) => setName(user, n)} onSignOut={logOut} />;
  const account = {
    uid,
    name: p.name,
    email: p.email || user?.email || last?.email || '',
    isAdmin: p.isAdmin,
    rename: (n) => authReady().then((u) => setName(u, n)),
  };
  return <App key={uid} backend={{ ...backend, account }} />;
}

if (configured) render(<Root />, document.getElementById('app'));
else render(<App backend={{ provider: 'local', connect: null }} />, document.getElementById('app'));
