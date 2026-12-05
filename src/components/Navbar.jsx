import { UserButton } from '@clerk/react';
import { MoonIcon, PanelLeft, SunIcon } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { toggleTheme } from '../features/themeSlice';
import { input, secondary } from '../app/ui';

export default function Navbar({ setIsSidebarOpen }) {
  const dispatch = useDispatch();
  const { theme } = useSelector(state => state.theme);
  const navigate = useNavigate();
  return <div className="workspace-navbar w-full bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-4 sm:px-6 xl:px-8 py-3 shrink-0">
    <div className="flex items-center gap-3 justify-between w-full">
      <button aria-label="Open navigation" className="lg:hidden p-2 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={() => setIsSidebarOpen(open => !open)}><PanelLeft size={20} /></button>
      <form className="flex-1 max-w-sm" role="search" onSubmit={event => {
        event.preventDefault();
        const query = new FormData(event.currentTarget).get('q').trim();
        navigate('/search?q=' + encodeURIComponent(query));
      }}><input className={input} name="q" aria-label="Search projects and tasks" placeholder="Search projects and tasks" required /></form>
      <div className="flex items-center gap-3">
        <button aria-label="Toggle theme" className={secondary} onClick={() => dispatch(toggleTheme())}>
          {theme === 'light' ? <MoonIcon size={16} /> : <SunIcon size={16} />}
        </button>
        <UserButton />
      </div>
    </div>
  </div>;
}
