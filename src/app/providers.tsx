'use client';

import { ReactNode } from 'react';
import { I18nProvider } from '@/i18n';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <FeedbackProvider>{children}</FeedbackProvider>
    </I18nProvider>
  );
}
