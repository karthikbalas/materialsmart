import type { Metadata } from 'next';
import { AssistantPage } from '@/components/assistant/assistant-page';

export const metadata: Metadata = { title: 'AI construction assistant' };

export default function AssistantPageRoute() {
  return <AssistantPage />;
}
