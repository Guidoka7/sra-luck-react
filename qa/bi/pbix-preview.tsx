import React from 'react';
import {createRoot} from 'react-dom/client';
import AdminBi from '../../src/features/bi/AdminBi';
import {ThemeProvider} from '../../src/components/ui/ThemeProvider';
createRoot(document.getElementById('root')!).render(<ThemeProvider><AdminBi/></ThemeProvider>);
