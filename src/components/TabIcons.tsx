import React from 'react';
import type { TabId } from '../types';

interface TabIconProps {
  tab: TabId;
  className?: string;
}

export const TabIcon: React.FC<TabIconProps> = ({ tab, className = 'w-4 h-4' }) => {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };

  switch (tab) {
    case 'painel':
      return (
        <svg {...props}>
          <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
          <circle cx="12" cy="9" r="1.3" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'racas':
      return (
        <svg {...props}>
          <circle cx="7" cy="7.5" r="1.6" />
          <circle cx="12" cy="5.5" r="1.6" />
          <circle cx="17" cy="7.5" r="1.6" />
          <circle cx="5.5" cy="12" r="1.4" />
          <path d="M12 11c-3.2 0-5.5 2.4-5.5 5 0 1.8 1.5 3 3.2 3 1 0 1.6-.4 2.3-.4s1.3.4 2.3.4c1.7 0 3.2-1.2 3.2-3 0-2.6-2.3-5-5.5-5z" />
        </svg>
      );
    case 'exercicio':
      return (
        <svg {...props}>
          <circle cx="16" cy="5" r="2" />
          <path d="M4 17l4-4 3 2 4-5 4 3" />
          <path d="M7 20l2.5-4.5" />
          <path d="M14 20l1-5" />
        </svg>
      );
    case 'nutricao':
      return (
        <svg {...props}>
          <path d="M4 14h16l-1.5 5.5a1.5 1.5 0 0 1-1.45 1.1H6.95A1.5 1.5 0 0 1 5.5 19.5z" />
          <path d="M7 14c0-2.5 2.2-4.5 5-4.5s5 2 5 4.5" />
          <path d="M12 5v2" />
          <path d="M9 6.5l1 1.5" />
          <path d="M15 6.5l-1 1.5" />
        </svg>
      );
    case 'receitas':
      return (
        <svg {...props}>
          <path d="M5.5 9.5a2 2 0 1 1 2.2-3.2 2 2 0 0 1 2.2 3.2l6.6 6.6a2 2 0 1 1-2.2 3.2 2 2 0 0 1-2.2-3.2z" />
          <path d="M8.5 12.5l3-3" />
        </svg>
      );
    case 'peso':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8 10a4 4 0 0 1 8 0" />
          <path d="M12 10l2-2" />
          <path d="M8 16h8" />
        </svg>
      );
    case 'coluna':
      return (
        <svg {...props}>
          <path d="M12 3v18" />
          <path d="M8 6h8" />
          <path d="M7 10h10" />
          <path d="M7.5 14h9" />
          <path d="M8.5 18h7" />
        </svg>
      );
    case 'forca':
      return (
        <svg {...props}>
          <path d="M6 8v8" />
          <path d="M18 8v8" />
          <path d="M3.5 10v4" />
          <path d="M20.5 10v4" />
          <path d="M6 12h12" />
        </svg>
      );
    case 'vacinas':
      return (
        <svg {...props}>
          <path d="M18 3l3 3" />
          <path d="M19.5 4.5L15 9" />
          <path d="M11 7l6 6-8.5 8.5H4.5v-4L13 9" />
          <path d="M9.5 12.5l2 2" />
          <path d="M7 15l2 2" />
        </svg>
      );
    case 'rotina':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8.5 12l2.5 2.5 4.5-5" />
        </svg>
      );
    case 'relatorio':
      return (
        <svg {...props}>
          <path d="M4 20h16" />
          <rect x="6" y="12" width="3" height="5" rx="0.5" />
          <rect x="10.5" y="8" width="3" height="9" rx="0.5" />
          <rect x="15" y="5" width="3" height="12" rx="0.5" />
        </svg>
      );
    case 'alertas':
      return (
        <svg {...props}>
          <path d="M6 15a6 6 0 1 1 12 0c0 2.5 1.5 3.5 1.5 3.5H4.5S6 17.5 6 15z" />
          <path d="M10 18.5a2 2 0 0 0 4 0" />
          <circle cx="12" cy="5" r="1" />
        </svg>
      );
    case 'ia':
      return (
        <svg {...props}>
          <rect x="5" y="7" width="14" height="11" rx="3" />
          <path d="M12 4v3" />
          <circle cx="9.5" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="12" r="1" fill="currentColor" stroke="none" />
          <path d="M9.5 15h5" />
        </svg>
      );
    case 'diario':
      return (
        <svg {...props}>
          <path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
          <path d="M8 4v16" />
          <path d="M11 9h5" />
          <path d="M11 13h4" />
        </svg>
      );
    case 'literatura':
      return (
        <svg {...props}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22z" />
          <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 22z" />
        </svg>
      );
    case 'configuracoes':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
};
