'use client';
import { useEffect, useState } from 'react';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

// The Desk's size factor (--k in xt.css): 1.1 for Standard, 1.2 for Large, 1 on phones.
// Chart code that places things in pixels multiplies by it so it matches the CSS.
export function useInterfaceScale() {
  const density = useWorkspaceStore(s => s.density);
  const [k, setK] = useState(1);
  useEffect(() => {
    const read = () => {
      const root = document.querySelector('.xt');
      const value = root ? parseFloat(getComputedStyle(root).getPropertyValue('--k')) : NaN;
      setK(Number.isFinite(value) && value > 0 ? value : 1);
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [density]);
  return k;
}
