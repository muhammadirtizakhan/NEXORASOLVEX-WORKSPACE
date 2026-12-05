import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { BrowserRouter } from 'react-router-dom';
import { ClerkProvider } from '@clerk/react';
import { store } from './app/store.js';
import { loadTheme } from './features/themeSlice.js';
import { Provider } from 'react-redux';
import { MissingKey } from './pages/Access.jsx';
import { captureInvitation } from './app/invitation.js';

captureInvitation();
store.dispatch(loadTheme());
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
createRoot(document.getElementById('root')).render(publishableKey ?
  <ClerkProvider publishableKey={publishableKey} signInUrl="/login" signUpUrl="/accept-invitation">
    <BrowserRouter><Provider store={store}><App /></Provider></BrowserRouter>
  </ClerkProvider> : <MissingKey />
);
